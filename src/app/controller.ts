import Decimal from 'decimal.js';
import { calculateReport } from '../core/calculator';
import { mergeGradebooks } from '../core/merger';
import { maxGradebookBytes } from '../core/parser-limits';
import { readDecimal, resolveReportSelection, type ReportSelection } from '../core/report-selection';
import { createSession, type SessionClock } from '../session/session';
import type {
  AppWarning,
  AssignmentKind,
  CalcError,
  FileSummary,
  MergeChoices,
  MergedClass,
  ParseError,
  ParsedGradebook,
  Report,
  ReportOptions,
  TargetMode,
} from '../shared/types';
import type { CalculateReport, MergeGradebooks, RenderPdf, Session } from '../shared/modules';
import { parseInWorker } from './worker-parser';

const MAX_FILES = 10;

export interface ControllerSnapshot {
  status: 'idle' | 'reading';
  sessionExpired: boolean;
  files: FileSummary[];
  merged: MergedClass | null;
  parseErrors: { fileName: string; error: ParseError }[];
}

export interface AssignmentOption {
  key: string;
  kind: AssignmentKind;
  name: string;
  pointsPossible: string | null;
  scoredCount: number;
}

export interface ReportController {
  getState(): ControllerSnapshot;
  subscribe(listener: (state: ControllerSnapshot) => void): () => void;
  addFiles(files: readonly File[]): Promise<void>;
  removeFile(fileName: string): void;
  confirmChoices(choices: MergeChoices): void;
  listAssignments(): AssignmentOption[];
  getTargetBasis(selection: ReportSelection): { pointsPossible: string | null; percentOnly: boolean };
  targetEquivalent(selection: ReportSelection, mode: TargetMode, value: string, precision?: 'display' | 'full'): string | null;
  checkTarget(options: ReportOptions): AppWarning[];
  preview(options: ReportOptions): Report | CalcError;
  downloadPdf(options: ReportOptions): Promise<void>;
  startOver(): void;
}

export interface ControllerServices {
  parseGradebook: (fileName: string, bytes: ArrayBuffer, signal?: AbortSignal) => Promise<ParsedGradebook>;
  mergeGradebooks: MergeGradebooks;
  calculateReport: CalculateReport;
  renderPdf: RenderPdf;
  session: Session;
}

export class ReportCalculationError extends Error {
  constructor(readonly calculationError: CalcError) {
    super(calculationError.code);
    this.name = 'ReportCalculationError';
  }
}

const emptyChoices = (): MergeChoices => ({ confirmedMatches: [], pointsPossible: {} });

export function createDefaultReportOptions(): ReportOptions {
  return {
    useTotal: false,
    assignmentKeys: [],
    targetEnabled: true,
    targetMode: 'percent',
    targetValue: '70',
    targetRate: '70',
    anonymize: false,
    blankPolicy: 'exclude',
    headerFields: {},
  };
}

function isParseError(value: unknown): value is ParseError {
  if (typeof value !== 'object' || value === null || !('code' in value) || !('params' in value)) {
    return false;
  }
  const { code, params } = value;
  return typeof code === 'string' && typeof params === 'object' && params !== null;
}

function isCalcError(value: Report | CalcError): value is CalcError {
  return 'code' in value;
}

function makeWarning(code: string, params: Record<string, string | number> = {}): AppWarning {
  return {
    code,
    params,
    severity: code === 'rate-out-of-range' ? 'blocking' : 'warning',
  };
}

function selectionKey(selection: ReportSelection): string {
  return selection.useTotal ? 'total' : JSON.stringify([...new Set(selection.assignmentKeys)].sort());
}

export function createController(clock?: SessionClock): ReportController {
  const session = createSession(clock);
  return createReportController({
    parseGradebook: parseInWorker,
    mergeGradebooks,
    calculateReport,
    renderPdf: async report => (await import('../pdf/renderer')).renderPdf(report),
    session,
  }, session.touch);
}

export function createReportController(services: ControllerServices, touch: () => void = () => undefined): ReportController {
  let state: ControllerSnapshot = {
    status: 'idle',
    sessionExpired: false,
    files: [],
    merged: null,
    parseErrors: [],
  };
  const listeners = new Set<(snapshot: ControllerSnapshot) => void>();
  let operationEpoch = 0;
  let addQueue: Promise<void> = Promise.resolve();
  let readCancellation = new AbortController();
  // A repeating percent cannot encode its exact threshold as a decimal string.
  let repeatingConversion: {
    selectionKey: string;
    pointsPossible: string;
    percent: string;
    points: string;
  } | undefined;

  const cancelPending = (): void => {
    repeatingConversion = undefined;
    operationEpoch += 1;
    addQueue = Promise.resolve();
    readCancellation.abort();
    readCancellation = new AbortController();
  };

  const snapshot = (): ControllerSnapshot => ({
    ...state,
    files: state.files.map((file) => ({ ...file, sections: [...file.sections] })),
    parseErrors: state.parseErrors.map(({ fileName, error }) => ({
      fileName,
      error: { code: error.code, params: { ...error.params } },
    })),
  });

  const publish = (next: ControllerSnapshot): void => {
    state = next;
    const current = snapshot();
    listeners.forEach((listener) => listener(current));
  };

  const refreshMerged = (parsed: ParsedGradebook[], choices: MergeChoices): void => {
    if (parsed.length === 0) {
      repeatingConversion = undefined;
      publish({ ...state, files: [], merged: null });
      return;
    }

    const merged = services.mergeGradebooks(parsed, choices);
    publish({ ...state, files: merged.files, merged });
  };

  const originalPoints = (selection: ReportSelection, percent: string, basis?: Decimal): string | undefined => {
    const conversion = repeatingConversion;
    if (!conversion || conversion.percent !== percent.trim() ||
        conversion.selectionKey !== selectionKey(selection)) return undefined;
    const current = basis ?? getBasis(selection);
    return current?.eq(conversion.pointsPossible) ? conversion.points : undefined;
  };

  const getBasis = (selection: ReportSelection): Decimal | undefined => {
    const resolved = resolveReportSelection(state.merged, selection);
    return 'code' in resolved ? undefined : resolved.basis;
  };

  const buildPreview = (options: ReportOptions): Report | CalcError => {
    touch();
    const current = services.session.get();
    if (!current || !state.merged) {
      return { code: 'unknown-assignment', params: { assignmentKey: options.useTotal ? 'total' : options.assignmentKeys[0] ?? '' } };
    }
    const points = options.targetEnabled && options.targetMode === 'percent'
      ? originalPoints(options, options.targetValue)
      : undefined;
    const calculationOptions: ReportOptions = points === undefined
      ? options
      : { ...options, targetMode: 'points', targetValue: points };
    return services.calculateReport(state.merged, calculationOptions, new Date().toISOString().slice(0, 10));
  };

  services.session.onExpire(() => {
    cancelPending();
    publish({
      status: 'idle',
      sessionExpired: true,
      files: [],
      merged: null,
      parseErrors: [],
    });
  });

  const saved = services.session.get();
  if (saved) {
    refreshMerged(saved.parsed, saved.choices);
  }

  return {
    getState: snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    addFiles(files) {
      touch();
      const requestedFiles = [...files];
      if (state.sessionExpired) {
        publish({ ...state, sessionExpired: false });
      }
      const epoch = operationEpoch;
      const { signal } = readCancellation;
      const task = addQueue.then(async () => {
        if (epoch !== operationEpoch || requestedFiles.length === 0) {
          return;
        }

        const initialCount = services.session.get()?.parsed.length ?? 0;
        if (epoch !== operationEpoch) return;
        const errors: ControllerSnapshot['parseErrors'] = [];
        publish({
          ...state,
          status: 'reading',
          sessionExpired: false,
          parseErrors: [],
        });
        if (epoch !== operationEpoch) return;

        if (initialCount + requestedFiles.length > MAX_FILES) {
          errors.push({
            fileName: '',
            error: { code: 'too-many-files', params: { max: MAX_FILES } },
          });
          publish({ ...state, status: 'idle', parseErrors: errors });
          return;
        }

        for (const file of requestedFiles) {
          const duplicate = services.session.get()?.parsed.some(gradebook => gradebook.fileName === file.name);
          if (epoch !== operationEpoch) return;

          if (!/\.csv$/i.test(file.name)) {
            errors.push({
              fileName: file.name,
              error: { code: 'not-a-csv', params: { fileName: file.name } },
            });
            publish({ ...state, parseErrors: [...errors] });
            continue;
          }

          if (duplicate) {
            errors.push({
              fileName: file.name,
              error: { code: 'duplicate-file', params: { fileName: file.name } },
            });
            publish({ ...state, parseErrors: [...errors] });
            continue;
          }

          try {
            if (file.size > maxGradebookBytes) {
              throw { code: 'too-large', params: { fileName: file.name, maxBytes: maxGradebookBytes } } satisfies ParseError;
            }
            const bytes = await file.arrayBuffer();
            if (signal.aborted) return;
            const gradebook = await services.parseGradebook(file.name, bytes, signal);
            const latest = services.session.get();
            if (epoch !== operationEpoch) return;
            const parsed = [...(latest?.parsed ?? []), gradebook];
            const choices = latest?.choices ?? emptyChoices();
            services.session.set({ parsed, choices });
            refreshMerged(parsed, choices);
          } catch (error) {
            if (epoch !== operationEpoch) {
              return;
            }
            errors.push({
              fileName: file.name,
              error: isParseError(error)
                ? error
                : { code: 'unexpected', params: { fileName: file.name } },
            });
            publish({ ...state, parseErrors: [...errors] });
          }
        }

        if (epoch === operationEpoch) publish({ ...state, status: 'idle', parseErrors: errors });
      });

      addQueue = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },

    removeFile(fileName) {
      touch();
      const current = services.session.get();
      if (!current) {
        publish({
          ...state,
          files: [],
          merged: null,
          parseErrors: state.parseErrors.filter((entry) => entry.fileName !== fileName),
        });
        return;
      }

      const parsed = current.parsed.filter((gradebook) => gradebook.fileName !== fileName);
      const choices = parsed.length === 0 ? emptyChoices() : current.choices;
      if (parsed.length === 0) {
        services.session.clear();
      } else {
        services.session.set({ parsed, choices });
      }
      publish({
        ...state,
        parseErrors: state.parseErrors.filter((entry) => entry.fileName !== fileName),
      });
      refreshMerged(parsed, choices);
    },

    confirmChoices(choices) {
      touch();
      const current = services.session.get();
      if (!current) {
        return;
      }
      services.session.set({ parsed: current.parsed, choices });
      refreshMerged(current.parsed, choices);
    },

    listAssignments() {
      const merged = state.merged;
      if (!merged) {
        return [];
      }

      const scoredByAssignment = new Map<string, Set<string>>();
      for (const score of merged.scores) {
        if (score.status !== 'scored') continue;
        let students = scoredByAssignment.get(score.assignmentKey);
        if (!students) {
          students = new Set();
          scoredByAssignment.set(score.assignmentKey, students);
        }
        students.add(score.canvasId);
      }
      return merged.assignments.map((assignment) => ({
        key: assignment.key,
        kind: assignment.kind,
        name: assignment.name,
        pointsPossible: assignment.pointsPossible,
        scoredCount: scoredByAssignment.get(assignment.key)?.size ?? 0,
      }));
    },

    getTargetBasis(selection) {
      const resolved = resolveReportSelection(state.merged, selection);
      return 'code' in resolved
        ? { pointsPossible: null, percentOnly: false }
        : { pointsPossible: resolved.basis.toFixed(), percentOnly: resolved.percentOnly };
    },

    targetEquivalent(selection, mode, value, precision = 'display') {
      touch();
      const resolved = resolveReportSelection(state.merged, selection);
      const target = readDecimal(value);
      if ('code' in resolved || resolved.percentOnly || !target) return null;
      const possible = resolved.basis;

      if (mode === 'percent') {
        const points = originalPoints(selection, value, possible);
        if (points !== undefined) {
          return precision === 'full' ? points : new Decimal(points).toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed();
        }
      }
      const ExactDecimal = Decimal.clone({ precision: Math.max(40, possible.sd() + target.sd()) });
      const exactTarget = new ExactDecimal(target);
      const equivalent = mode === 'points'
        ? exactTarget.times(100).div(possible)
        : exactTarget.times(possible).div(100);
      if (precision === 'display') return equivalent.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed();

      const converted = equivalent.toFixed();
      if (mode === 'points') {
        const ProductDecimal = Decimal.clone({ precision: equivalent.sd() + possible.sd() });
        const exact = new ProductDecimal(equivalent).times(possible).eq(exactTarget.times(100));
        repeatingConversion = exact ? undefined : {
          selectionKey: selectionKey(selection),
          pointsPossible: possible.toFixed(),
          percent: converted,
          points: target.toFixed(),
        };
      }
      return converted;
    },

    checkTarget(options) {
      touch();
      if (!options.targetEnabled) return [];
      const warnings: AppWarning[] = [];
      const resolved = resolveReportSelection(state.merged, options);
      const target = readDecimal(options.targetValue);
      if (target?.lt(0)) {
        warnings.push(makeWarning('target-below-zero'));
      }
      if (target && !('code' in resolved) &&
          target.gt(options.targetMode === 'points' && !resolved.percentOnly ? resolved.basis : 100)) {
        warnings.push(makeWarning('target-above-possible', { pointsPossible: resolved.basis.toFixed() }));
      }

      const rate = readDecimal(options.targetRate);
      if (!rate || rate.lt(0) || rate.gt(100)) {
        warnings.push(makeWarning('rate-out-of-range'));
      }
      return warnings;
    },

    preview: buildPreview,

    async downloadPdf(options) {
      const report = buildPreview(options);
      if (isCalcError(report)) {
        throw new ReportCalculationError(report);
      }

      const epoch = operationEpoch;
      const blob = await services.renderPdf(report);
      services.session.get();
      if (epoch !== operationEpoch) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = report.fileName;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    },

    startOver() {
      cancelPending();
      services.session.clear();
      publish({
        status: 'idle',
        sessionExpired: false,
        files: [],
        merged: null,
        parseErrors: [],
      });
    },
  };
}
