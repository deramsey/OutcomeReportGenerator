import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AssignmentOption,
  ControllerSnapshot,
  ReportController,
} from '../../app/controller';
import type {
  AppWarning,
  CalcError,
  MergeChoices,
  MergedClass,
  Report,
  ReportOptions,
} from '../../shared/types';
import { OutcomeReportApp } from './OutcomeReportApp';

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function makeSampleMerged(overrides: Partial<MergedClass> = {}): MergedClass {
  return {
    files: [
      {
        fileName: 'gradebook.csv',
        sections: ['Sec 01'],
        studentCount: 6,
        excludedTestStudent: true,
      },
    ],
    students: [
      {
        canvasId: 's1',
        displayName: 'Adler, Ava',
        sortName: 'Adler, Ava',
        section: 'Sec 01',
        sourceFile: 'gradebook.csv',
      },
      {
        canvasId: 's2',
        displayName: 'Brooks, Ben',
        sortName: 'Brooks, Ben',
        section: 'Sec 01',
        sourceFile: 'gradebook.csv',
      },
    ],
    assignments: [
      {
        key: '3001',
        kind: 'assignment',
        canvasId: '3001',
        name: 'HW 1',
        pointsPossible: '10',
        sourceColumns: [{ file: 'gradebook.csv', header: 'HW 1 (3001)' }],
      },
      {
        key: '3002',
        kind: 'assignment',
        canvasId: '3002',
        name: 'HW 2',
        pointsPossible: '20',
        sourceColumns: [{ file: 'gradebook.csv', header: 'HW 2 (3002)' }],
      },
      {
        key: 'category:Labs',
        kind: 'category',
        canvasId: '',
        name: 'Labs',
        pointsPossible: '100',
        sourceColumns: [{ file: 'gradebook.csv', header: 'Labs Current Score' }],
      },
      {
        key: 'total',
        kind: 'total',
        canvasId: '',
        name: 'Course total grade',
        pointsPossible: '100',
        sourceColumns: [{ file: 'gradebook.csv', header: 'Current Score' }],
      },
    ],
    scores: [],
    warnings: [],
    proposals: [],
    conflicts: [],
    ...overrides,
  };
}

function makeReport(options: ReportOptions): Report {
  const isTotal = options.useTotal;
  const isAverage = !isTotal && options.assignmentKeys.length > 1;
  const targetOn = options.targetEnabled;
  return {
    title: isTotal
      ? 'Course total grade'
      : isAverage
        ? `Average of ${options.assignmentKeys.length} items`
        : options.assignmentKeys[0] === 'category:Labs'
          ? 'Labs'
          : 'HW 1',
    scoreSource: isTotal ? 'total' : isAverage ? 'average' : 'single',
    components: isTotal
      ? [{ name: 'Course total grade', kind: 'total', pointsPossible: '100' }]
      : options.assignmentKeys.map((key) => ({
          name: key === '3001' ? 'HW 1' : key === '3002' ? 'HW 2' : 'Labs',
          kind: key.startsWith('category:') ? 'category' : 'assignment',
          pointsPossible: key === '3001' ? '10' : key === '3002' ? '20' : '100',
        })),
    overridesUsed: isTotal ? 2 : 0,
    pointsBasis: isTotal || isAverage ? '100' : '10',
    targetEnabled: targetOn,
    classStats: { mean: '79.1', median: '72.5', high: '95', low: '68' },
    headerFields: options.headerFields,
    pointsPossible: isTotal || isAverage ? '100' : '10',
    targetScorePoints: targetOn ? '70' : '',
    targetScorePercent: targetOn ? '70' : '',
    targetScoreText: targetOn ? 'Target score: 70 of 100 points (70%)' : '',
    counted: 6,
    met: targetOn ? 4 : 0,
    excused: 0,
    blank: 0,
    nonNumeric: 0,
    successRateDisplay: targetOn ? '66.7' : '',
    successRateText: targetOn ? '66.7% (4 of 6 students)' : '',
    targetRate: targetOn ? options.targetRate : '',
    targetMet: targetOn ? false : null,
    resultText: targetOn
      ? 'Target not met: 66.7% vs target 70% (-3.3 points)'
      : 'Class average: 79.1% (6 students)',
    countingRulesText: 'Blank scores are not counted. Left out: 0 excused, 0 blank, 0 non-numeric.',
    showSection: false,
    anonymized: options.anonymize,
    rows: [
      {
        label: options.anonymize ? 'Student 1' : 'Adler, Ava',
        section: null,
        score: isTotal ? '95' : '10',
        percent: isTotal ? '95.0%' : '100.0%',
        met: targetOn ? true : null,
        usedOverride: isTotal ? true : undefined,
      },
      {
        label: options.anonymize ? 'Student 2' : 'Brooks, Ben',
        section: null,
        score: isTotal ? '72.5' : '6.5',
        percent: isTotal ? '72.5%' : '65.0%',
        met: targetOn ? false : null,
        usedOverride: isTotal ? false : undefined,
      },
    ],
    sourceFiles: ['gradebook.csv'],
    generatedDate: '2026-12-08',
    fileName: 'Report - 2026-12-08.pdf',
  };
}

function createMockController(initialMerged: MergedClass | null = null) {
  let state: ControllerSnapshot = {
    status: 'idle',
    sessionExpired: false,
    files: initialMerged?.files ?? [],
    merged: initialMerged,
    parseErrors: [],
  };
  let lastChoices: MergeChoices = { confirmedMatches: [], pointsPossible: {} };
  const listeners = new Set<(snapshot: ControllerSnapshot) => void>();

  const publish = (next: ControllerSnapshot) => {
    state = next;
    listeners.forEach((listener) => listener({ ...state }));
  };

  const controller: ReportController = {
    getState: () => ({ ...state }),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async addFiles() {
      const merged = makeSampleMerged();
      publish({
        status: 'idle',
        sessionExpired: false,
        files: merged.files,
        merged,
        parseErrors: [],
      });
    },
    removeFile() {
      publish({
        status: 'idle',
        sessionExpired: false,
        files: [],
        merged: null,
        parseErrors: [],
      });
    },
    confirmChoices(choices) {
      lastChoices = choices;
      if (!state.merged) return;
      const resolved = Boolean(choices.pointsPossible['essay-1']);
      publish({
        ...state,
        merged: {
          ...state.merged,
          conflicts: resolved ? [] : state.merged.conflicts,
          warnings: resolved ? [] : state.merged.warnings,
        },
      });
    },
    listAssignments(): AssignmentOption[] {
      if (!state.merged) return [];
      return state.merged.assignments.map((a) => ({
        key: a.key,
        kind: a.kind,
        name: a.name,
        pointsPossible: a.pointsPossible,
        scoredCount: a.kind === 'category' || a.kind === 'total' ? 5 : 6,
      }));
    },
    getTargetBasis(selection) {
      if (selection.useTotal) return { pointsPossible: '100', percentOnly: true };
      const selected = (state.merged?.assignments ?? []).filter((a) =>
        selection.assignmentKeys.includes(a.key),
      );
      if (selected.length === 0) return { pointsPossible: null, percentOnly: false };
      if (selected.some((a) => a.kind !== 'assignment')) {
        return { pointsPossible: '100', percentOnly: true };
      }
      const first = selected[0].pointsPossible;
      const allSame = selected.every((a) => a.pointsPossible === first);
      return allSame
        ? { pointsPossible: first, percentOnly: false }
        : { pointsPossible: '100', percentOnly: true };
    },
    targetEquivalent(_selection, mode, value) {
      return mode === 'points' ? '70' : value === '70' ? '7' : '7';
    },
    checkTarget(): AppWarning[] {
      return [];
    },
    preview(options): Report | CalcError {
      return makeReport(options);
    },
    downloadPdf: vi.fn(async () => undefined),
    startOver() {
      publish({
        status: 'idle',
        sessionExpired: false,
        files: [],
        merged: null,
        parseErrors: [],
      });
    },
  };

  return {
    controller,
    expire() {
      publish({
        status: 'idle',
        sessionExpired: true,
        files: [],
        merged: null,
        parseErrors: [],
      });
    },
    getChoices: () => lastChoices,
  };
}

describe('OutcomeReportApp (Round 2)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  async function renderApp(controller: ReportController) {
    await act(async () => {
      root.render(<OutcomeReportApp controller={controller} />);
    });
  }

  it('supports multi-select assignments & categories, mixed-basis points disabling, named-by-default, target-off stats, and Start over focus', async () => {
    const { controller } = createMockController(makeSampleMerged());
    await renderApp(controller);

    // Advance from Step 1 to Step 2
    const nextToStep2 = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Next:'),
    );
    await act(async () => {
      nextToStep2?.click();
    });

    // Step 2 shows Assignments and Grading categories groups; Next disabled until an item is checked
    expect(container.textContent).toContain('Choose what to report on');
    expect(container.textContent).toContain('Assignments');
    expect(container.textContent).toContain('Grading categories');
    const nextToStep3 = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Next: Set targets'),
    );
    expect(nextToStep3?.disabled).toBe(true);

    // Check HW 1 (10 pts) and HW 2 (20 pts) -> live average note appears & Next unlocks
    const hw1 = container.querySelector<HTMLInputElement>('#select-item-3001');
    const hw2 = container.querySelector<HTMLInputElement>('#select-item-3002');
    await act(async () => {
      hw1?.click();
      hw2?.click();
    });

    expect(container.textContent).toContain('2 items selected');
    expect(container.textContent).toContain('Average of 2 items');
    expect(nextToStep3?.disabled).toBe(false);

    // Continue to Step 3 + 4
    await act(async () => {
      nextToStep3?.click();
    });

    // Mixed points basis (10 vs 20) disables Points mode with explanation
    const pointsBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === 'Points',
    );
    expect(pointsBtn?.disabled).toBe(true);
    expect(container.textContent).toContain('different points possible');

    // Round 2 defaults: Use a target score ON, Anonymize OFF (names shown + gentle notice)
    const switches = Array.from(container.querySelectorAll<HTMLButtonElement>('[role="switch"]'));
    expect(switches).toHaveLength(2);
    expect(switches[0].getAttribute('aria-checked')).toBe('true'); // targetEnabled ON
    expect(switches[1].getAttribute('aria-checked')).toBe('false'); // anonymize OFF
    expect(container.textContent).toContain('Student names will appear in the PDF');
    expect(container.textContent).toContain('Adler, Ava');
    expect(container.textContent).toContain('How this score was calculated');
    expect(container.textContent).toContain('Per-student average of HW 1, HW 2.');

    // Toggle Use a target score OFF -> hides target inputs & success bar, renders class stats, drops Result column
    await act(async () => {
      switches[0].click();
    });
    expect(container.textContent).toContain('Target score is off');
    expect(container.querySelector('.rate-bar')).toBeNull();
    expect(container.querySelector('.stats-grid')).toBeTruthy();
    expect(container.textContent).toContain('79.1');
    expect(container.textContent).toContain('72.5');
    expect(container.querySelector('th.report-table__result')).toBeNull();

    // Go back to Step 2 and switch to Course total grade -> Override badge rendered
    const stepButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('.stepper__button'));
    await act(async () => {
      stepButtons[1].click();
    });
    const totalModeBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Use the course total grade'),
    );
    await act(async () => {
      totalModeBtn?.click();
    });
    expect(container.querySelector('#select-item-3001')).toBeNull();

    const continueFromTotal = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button'),
    ).find((btn) => btn.textContent?.includes('Next: Set targets'));
    await act(async () => {
      continueFromTotal?.click();
    });
    expect(container.textContent).toContain('Course total grade (2 students use an Override Score).');
    expect(container.querySelector('.override-chip')?.textContent).toBe('Override');

    // Start over clears immediately, returns to Step 1, and focuses Step 1 heading
    const startOverBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === 'Start over',
    );
    await act(async () => {
      startOverBtn?.click();
    });
    expect(container.querySelector('#step-1-heading')).toBeTruthy();
    expect(document.activeElement?.id).toBe('step-1-heading');
    expect(controller.getState().files).toHaveLength(0);
  });

  it('blocks Step 2 until points-possible conflicts are resolved and supports proposal confirmation', async () => {
    const mergedWithConflict = makeSampleMerged({
      warnings: [
        {
          code: 'points-conflict',
          severity: 'blocking',
          params: { name: 'Essay 1', values: '30, 25' },
        },
      ],
      proposals: [
        {
          id: 'prop-1',
          name: 'Lab 1',
          pointsPossible: '10',
          members: [
            { file: 'shell-1.csv', header: 'Lab 1 (11)' },
            { file: 'shell-2.csv', header: 'Lab 1 (22)' },
          ],
        },
      ],
      conflicts: [
        {
          assignmentKey: 'essay-1',
          name: 'Essay 1',
          options: [
            { file: 'shell-1.csv', pointsPossible: '30' },
            { file: 'shell-2.csv', pointsPossible: '25' },
          ],
        },
      ],
    });
    const { controller } = createMockController(mergedWithConflict);
    await renderApp(controller);

    const stepButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('.stepper__button'));
    expect(stepButtons[1].disabled).toBe(true);

    const confirmMatchBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.trim() === 'Same assignment',
    );
    await act(async () => {
      confirmMatchBtn?.click();
    });
    expect(confirmMatchBtn?.getAttribute('aria-pressed')).toBe('true');

    const radio30 = container.querySelector<HTMLInputElement>('input[type="radio"][value="30"]');
    await act(async () => {
      radio30?.click();
    });
    expect(stepButtons[1].disabled).toBe(false);
  });

  it('preserves Step 3 entries when navigating back and resets on session expiry', async () => {
    const { controller, expire } = createMockController(makeSampleMerged());
    await renderApp(controller);

    const nextToStep2 = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Next:'),
    );
    await act(async () => {
      nextToStep2?.click();
    });

    const hw1 = container.querySelector<HTMLInputElement>('#select-item-3001');
    await act(async () => {
      hw1?.click();
    });
    const nextToStep3 = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (btn) => btn.textContent?.includes('Next: Set targets'),
    );
    await act(async () => {
      nextToStep3?.click();
    });

    const rateInput = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]'),
    )[1];
    await act(async () => {
      setInputValue(rateInput, '85');
    });

    // Navigate back to Step 1 then forward to Step 3 -> entry preserved
    const stepButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('.stepper__button'));
    await act(async () => {
      stepButtons[0].click();
    });
    await act(async () => {
      stepButtons[2].click();
    });
    const rateInputAfter = Array.from(
      container.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"]'),
    )[1];
    expect(rateInputAfter?.value).toBe('85');

    // Session idle expiry returns to Step 1 with notice
    await act(async () => {
      expire();
    });
    expect(container.querySelector('#step-1-heading')).toBeTruthy();
    expect(container.textContent).toContain('30 minutes');
  });
});
