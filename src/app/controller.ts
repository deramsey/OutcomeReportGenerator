import Decimal from 'decimal.js';
import type {
  AppWarning,
  Assignment,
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
  targetEquivalent(assignmentKey: string, mode: TargetMode, value: string): string | null;
  checkTarget(options: ReportOptions): AppWarning[];
  preview(options: ReportOptions): Report | CalcError;
  downloadPdf(options: ReportOptions): Promise<void>;
  startOver(): void;
}

export interface ControllerServices {
  parseGradebook: (fileName: string, bytes: ArrayBuffer) => Promise<ParsedGradebook>;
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

function parseDecimal(value: string): Decimal | null {
  const trimmed = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) {
    return null;
  }

  const parsed = new Decimal(trimmed);
  return parsed.isFinite() ? parsed : null;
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

function getAssignment(merged: MergedClass | null, assignmentKey: string): Assignment | undefined {
  return merged?.assignments.find((assignment) => assignment.key === assignmentKey);
}

export function createReportController(services: ControllerServices): ReportController {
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
      publish({ ...state, files: [], merged: null });
      return;
    }

    const merged = services.mergeGradebooks(parsed, choices);
    publish({ ...state, files: merged.files, merged });
  };

  const buildPreview = (options: ReportOptions): Report | CalcError => {
    const current = services.session.get();
    if (!current || !state.merged) {
      return { code: 'unknown-assignment', params: { assignmentKey: options.assignmentKey } };
    }
    return services.calculateReport(state.merged, options, new Date().toISOString().slice(0, 10));
  };

  services.session.onExpire(() => {
    operationEpoch += 1;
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
      const requestedFiles = [...files];
      if (state.sessionExpired) {
        publish({ ...state, sessionExpired: false });
      }
      const epoch = operationEpoch;
      const task = addQueue.then(async () => {
        if (epoch !== operationEpoch || requestedFiles.length === 0) {
          return;
        }

        const current = services.session.get();
        const parsed = current ? [...current.parsed] : [];
        const choices = current?.choices ?? emptyChoices();
        const errors: ControllerSnapshot['parseErrors'] = [];
        let next: ControllerSnapshot = {
          ...state,
          status: 'reading',
          sessionExpired: false,
          parseErrors: [],
        };
        publish(next);

        if (parsed.length + requestedFiles.length > MAX_FILES) {
          errors.push({
            fileName: '',
            error: { code: 'too-many-files', params: { max: MAX_FILES } },
          });
          publish({ ...state, status: 'idle', parseErrors: errors });
          return;
        }

        const names = new Set(parsed.map((gradebook) => gradebook.fileName));
        for (const file of requestedFiles) {
          if (epoch !== operationEpoch) {
            return;
          }

          if (!/\.csv$/i.test(file.name)) {
            errors.push({
              fileName: file.name,
              error: { code: 'not-a-csv', params: { fileName: file.name } },
            });
            publish({ ...state, parseErrors: [...errors] });
            continue;
          }

          if (names.has(file.name)) {
            errors.push({
              fileName: file.name,
              error: { code: 'duplicate-file', params: { fileName: file.name } },
            });
            publish({ ...state, parseErrors: [...errors] });
            continue;
          }

          names.add(file.name);
          try {
            const gradebook = await services.parseGradebook(file.name, await file.arrayBuffer());
            if (epoch !== operationEpoch) {
              return;
            }
            parsed.push(gradebook);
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

        next = { ...state, status: 'idle', parseErrors: errors };
        publish(next);
      });

      addQueue = task.then(
        () => undefined,
        () => undefined,
      );
      return task;
    },

    removeFile(fileName) {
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

      return merged.assignments.map((assignment) => ({
        key: assignment.key,
        name: assignment.name,
        pointsPossible: assignment.pointsPossible,
        scoredCount: new Set(
          merged.scores
            .filter((score) => score.assignmentKey === assignment.key && score.status === 'scored')
            .map((score) => score.canvasId),
        ).size,
      }));
    },

    targetEquivalent(assignmentKey, mode, value) {
      const possibleValue = getAssignment(state.merged, assignmentKey)?.pointsPossible;
      const target = parseDecimal(value);
      const possible = possibleValue === null || possibleValue === undefined ? null : parseDecimal(possibleValue);
      if (!target || !possible) {
        return null;
      }

      if (mode === 'points') {
        return possible.isZero() ? null : target.div(possible).times(100).toString();
      }
      return possible.times(target).div(100).toString();
    },

    checkTarget(options) {
      const warnings: AppWarning[] = [];
      const assignment = getAssignment(state.merged, options.assignmentKey);
      const possible = assignment?.pointsPossible == null ? null : parseDecimal(assignment.pointsPossible);
      const target = parseDecimal(options.targetValue);
      const targetPoints = target
        ? options.targetMode === 'points' || !possible
          ? target
          : possible.times(target).div(100)
        : null;

      if (targetPoints?.isNegative()) {
        warnings.push(makeWarning('target-below-zero'));
      }
      if (targetPoints && possible && targetPoints.greaterThan(possible)) {
        warnings.push(makeWarning('target-above-possible', { pointsPossible: assignment?.pointsPossible ?? '' }));
      }

      const rate = parseDecimal(options.targetRate);
      if (!rate || rate.isNegative() || rate.greaterThan(100)) {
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

      const blob = await services.renderPdf(report);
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
      operationEpoch += 1;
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
