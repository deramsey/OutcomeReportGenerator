import { describe, expect, it, vi } from 'vitest';
import type { MergeChoices, MergedClass, ParsedGradebook } from '../shared/types';
import type { Session } from '../shared/modules';
import { createDefaultReportOptions, createReportController, type ControllerServices } from './controller';
import { createStubController } from './stubs';

function makeFile(name: string): File {
  const file = new File(['synthetic'], name, { type: 'text/csv' });
  Object.defineProperty(file, 'arrayBuffer', {
    value: vi.fn().mockResolvedValue(new ArrayBuffer(0)),
  });
  return file;
}

function createHarness() {
  let stored: { parsed: ParsedGradebook[]; choices: MergeChoices } | null = null;
  let expire: (() => void) | undefined;
  const assignment = {
    key: 'essay',
    kind: 'assignment' as const,
    canvasId: '1001',
    name: 'Essay',
    pointsPossible: '20',
    sourceColumns: [],
  };
  const parsedGradebook = (fileName: string): ParsedGradebook => ({
    fileName,
    sections: ['Section A'],
    students: [
      {
        canvasId: 'student-1',
        displayName: 'Sample Student',
        sortName: 'Sample Student',
        section: 'Section A',
        sourceFile: fileName,
      },
    ],
    assignments: [assignment],
    scores: [
      {
        canvasId: 'student-1',
        assignmentKey: 'essay',
        rawText: '15',
        status: 'scored',
        value: '15',
      },
    ],
    warnings: [],
  });
  const session: Session = {
    get: () => stored,
    set: (value) => {
      stored = value;
    },
    clear: () => {
      stored = null;
    },
    onExpire: (callback) => {
      expire = callback;
    },
  };
  const merge = (parsed: ParsedGradebook[]): MergedClass => ({
    files: parsed.map((file) => ({
      fileName: file.fileName,
      sections: file.sections,
      studentCount: file.students.length,
      excludedTestStudent: false,
    })),
    students: parsed.flatMap((file) => file.students),
    assignments: parsed[0]?.assignments ?? [],
    scores: parsed.flatMap((file) => file.scores),
    warnings: [],
    proposals: [],
    conflicts: [],
  });
  const parseGradebook = vi.fn(async (fileName: string) => parsedGradebook(fileName));
  const services: ControllerServices = {
    parseGradebook,
    mergeGradebooks: merge,
    calculateReport: () => ({ code: 'unknown-assignment', params: {} }),
    renderPdf: async () => new Blob(),
    session,
  };
  return {
    controller: createReportController(services),
    parseGradebook,
    expire: () => expire?.(),
  };
}

describe('report controller', () => {
  it('rejects duplicate and over-limit files into parseErrors', async () => {
    const { controller, parseGradebook } = createHarness();
    const file = makeFile('grades.csv');

    await controller.addFiles([file]);
    await controller.addFiles([file]);

    expect(controller.getState().parseErrors.map(({ error }) => error.code)).toEqual(['duplicate-file']);
    expect(parseGradebook).toHaveBeenCalledTimes(1);

    await controller.addFiles([makeFile('readme.txt')]);
    expect(controller.getState().parseErrors.map(({ error }) => error.code)).toEqual(['not-a-csv']);

    await controller.addFiles(Array.from({ length: 10 }, (_, index) => makeFile(`file-${index}.csv`)));
    expect(controller.getState().parseErrors).toEqual([
      { fileName: '', error: { code: 'too-many-files', params: { max: 10 } } },
    ]);
  });

  it('provides decimal target equivalents and target warnings', async () => {
    const { controller } = createHarness();
    await controller.addFiles([makeFile('grades.csv')]);

    const options = { ...createDefaultReportOptions(), assignmentKeys: ['essay'] };
    expect(controller.targetEquivalent(options, 'points', '5')).toBe('25');
    expect(controller.targetEquivalent(options, 'percent', '5')).toBe('1');
    expect(
      controller
        .checkTarget({
          ...options,
          targetMode: 'points',
          targetValue: '21',
          targetRate: '101',
          anonymize: true,
          blankPolicy: 'exclude',
          headerFields: {},
        })
        .map(({ code }) => code),
    ).toEqual(['target-above-possible', 'rate-out-of-range']);
  });

  it('clears session data when idle expiry fires and resets its flag on new input', async () => {
    const { controller, expire } = createHarness();
    await controller.addFiles([makeFile('grades.csv')]);

    expire();
    expect(controller.getState()).toMatchObject({
      status: 'idle',
      sessionExpired: true,
      files: [],
      merged: null,
    });

    await controller.addFiles([makeFile('new-grades.csv')]);
    expect(controller.getState().sessionExpired).toBe(false);
  });

  it('uses the synthetic report fixtures through the same controller API', async () => {
    const controller = createStubController('not-met');
    await controller.addFiles([makeFile('synthetic.csv')]);

    const [assignment] = controller.listAssignments();
    expect(assignment.scoredCount).toBe(37);
    expect(controller.preview({
      ...createDefaultReportOptions(),
      assignmentKeys: [assignment.key],
      targetMode: 'points',
      targetValue: '25',
      targetRate: '80',
      anonymize: true,
      blankPolicy: 'exclude',
      headerFields: {},
    })).toMatchObject({ title: 'Quiz 3: Selectors, Specificity, and the Cascade (a deliberately long assignment title to test wrapping in the PDF header)', targetMet: false });
  });
});
