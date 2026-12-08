import { readFileSync } from 'node:fs';
import { URL as FileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Report, ReportOptions } from '../shared/types';
import { createController, createDefaultReportOptions } from './controller';

const { renderPdf } = vi.hoisted(() => ({ renderPdf: vi.fn<(report: Report) => Promise<Blob>>() }));
vi.mock('../pdf/renderer', () => ({ renderPdf }));

const idleMs = 30 * 60 * 1000;
const defaultOptions: ReportOptions = {
  ...createDefaultReportOptions(),
  assignmentKeys: ['1001'],
  targetMode: 'points',
  targetValue: '21',
  targetRate: '70',
  blankPolicy: 'exclude',
  anonymize: true,
  headerFields: {},
};

function fixture(directory: string, name: string, edit?: (csv: string) => string): File {
  const source = new FileURL(`../../fixtures/${directory}/${name}`, import.meta.url);
  const bytes = edit
    ? new TextEncoder().encode(edit(readFileSync(source, 'utf8')))
    : Uint8Array.from(readFileSync(source));
  const file = new File([bytes], name, { type: 'text/csv' });
  // jsdom's File lacks arrayBuffer; use the exact bytes the browser would expose.
  Object.defineProperty(file, 'arrayBuffer', { value: async () => bytes.slice().buffer });
  return file;
}

describe('real report controller', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
    vi.stubGlobal('Worker', undefined);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    renderPdf.mockReset();
  });

  it('reads the single-section fixture and sends the same report as preview to download', async () => {
    const controller = createController();
    await controller.addFiles([fixture('single-section', 'gradebook.csv')]);
    expect(controller.getState().files).toMatchObject([{ studentCount: 12, excludedTestStudent: true }]);
    expect(controller.listAssignments()).toContainEqual({
      key: '1001', kind: 'assignment', name: 'Essay 1', pointsPossible: '30', scoredCount: 8,
    });
    const report = controller.preview(defaultOptions);
    expect(report).toMatchObject({ counted: 8, met: 5, successRateDisplay: '62.5', anonymized: true });
    expect(renderPdf).not.toHaveBeenCalled();

    const blob = new Blob(['%PDF-test'], { type: 'application/pdf' });
    renderPdf.mockResolvedValue(blob);
    const createObjectURL = vi.fn(() => 'blob:synthetic-pdf');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('Essay 1 - 2026-12-08.pdf');
      expect(this.href).toBe('blob:synthetic-pdf');
    });
    await controller.downloadPdf(defaultOptions);
    expect(renderPdf).toHaveBeenCalledExactlyOnceWith(report);
    expect(createObjectURL).toHaveBeenCalledExactlyOnceWith(blob);
    expect(click).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download]')).toBeNull();
    vi.runOnlyPendingTimers();
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:synthetic-pdf');
  });

  it('merges the three section fixtures, touches on preview, then expires the whole snapshot', async () => {
    const controller = createController();
    await controller.addFiles(['section-A.csv', 'section-B.csv', 'section-C.csv']
      .map(name => fixture('three-sections-matching-ids', name)));
    const assignment = controller.listAssignments().find(({ name }) => name === 'Project 1');
    if (!assignment) throw new Error('Synthetic fixture is missing Project 1');
    vi.advanceTimersByTime(idleMs - 1);
    expect(controller.preview({ ...defaultOptions, assignmentKeys: [assignment.key], targetValue: '35' }))
      .toMatchObject({ counted: 18, met: 10, showSection: true, successRateDisplay: '55.6' });
    const removeFirstListener = controller.subscribe(vi.fn());
    vi.advanceTimersByTime(idleMs - 1);
    expect(controller.getState().files).toHaveLength(3);
    expect(controller.listAssignments()).not.toHaveLength(0);
    const updates = vi.fn();
    const unsubscribe = controller.subscribe(updates);
    removeFirstListener();
    expect(updates).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(updates).toHaveBeenCalledExactlyOnceWith({
      status: 'idle', sessionExpired: true, files: [], merged: null, parseErrors: [],
    });
    expect(controller.listAssignments()).toEqual([]);
    expect(controller.preview(defaultOptions)).toMatchObject({ code: 'unknown-assignment' });
    unsubscribe();
  });

  it('displays equivalents to one decimal at most in either target mode', async () => {
    const controller = createController();
    await controller.addFiles([fixture('single-section', 'gradebook.csv')]);
    expect(controller.targetEquivalent(defaultOptions, 'points', '20')).toBe('66.7');
    expect(controller.targetEquivalent(defaultOptions, 'points', '21')).toBe('70');
    expect(controller.targetEquivalent(defaultOptions, 'percent', '5.5')).toBe('1.7');
    expect(controller.targetEquivalent(defaultOptions, 'percent', '5.5', 'full')).toBe('1.65');
    expect(controller.targetEquivalent(defaultOptions, 'percent', '70')).toBe('21');
    expect(controller.targetEquivalent(defaultOptions, 'percent', '1e24')).toBe('300000000000000000000000');
  });

  it('keeps 20 of 30 points through a percent-mode round trip', async () => {
    const controller = createController();
    await controller.addFiles([fixture('single-section', 'gradebook.csv', csv => csv.replace(',20.5,', ',20,'))]);
    const percent = controller.targetEquivalent(defaultOptions, 'points', '20', 'full');
    if (percent === null) throw new Error('Could not convert fixture target');

    expect(percent).toMatch(/^66\.6{2,}/u);
    expect(controller.targetEquivalent(defaultOptions, 'percent', percent)).toBe('20');
    const switched = controller.preview({ ...defaultOptions, targetMode: 'percent', targetValue: percent });
    expect(switched).toMatchObject({
      targetScorePoints: '20',
      targetScorePercent: '66.7',
      rows: expect.arrayContaining([expect.objectContaining({ score: '20', met: true })]),
    });
    expect(controller.targetEquivalent(defaultOptions, 'percent', percent, 'full')).toBe('20');
    expect(controller.preview({ ...defaultOptions, targetMode: 'percent', targetValue: '66.7' }))
      .toMatchObject({
        targetScorePoints: '20.01',
        rows: expect.arrayContaining([expect.objectContaining({ score: '20', met: false })]),
      });
  });

  it('re-merges the two shells after a confirmed match, a points choice, and file removal', async () => {
    const controller = createController();
    await controller.addFiles(['shell-1.csv', 'shell-2.csv']
      .map(name => fixture('two-shells-mismatched-ids', name)));
    const merged = controller.getState().merged;
    const proposal = merged?.proposals[0];
    const conflict = merged?.conflicts[0];
    if (!proposal || !conflict) throw new Error('Synthetic fixture is missing a proposal or conflict');
    controller.confirmChoices({
      confirmedMatches: [proposal.id], pointsPossible: { [conflict.assignmentKey]: '25' },
    });
    expect(controller.getState().merged).toMatchObject({ proposals: [], conflicts: [] });
    expect(controller.preview({ ...defaultOptions, assignmentKeys: [proposal.id], targetMode: 'percent', targetValue: '70' }))
      .toMatchObject({ counted: 11, met: 6, successRateDisplay: '54.5' });
    expect(controller.listAssignments().find(({ key }) => key === conflict.assignmentKey)?.pointsPossible).toBe('25');
    controller.removeFile('shell-2.csv');
    expect(controller.getState().files).toMatchObject([{ fileName: 'shell-1.csv', studentCount: 6 }]);
    expect(controller.listAssignments().find(({ key }) => key === conflict.assignmentKey)?.pointsPossible).toBe('20');
    controller.startOver();
    expect(controller.getState()).toEqual({
      status: 'idle', sessionExpired: false, files: [], merged: null, parseErrors: [],
    });
  });

  it('ignores an old upload after Start over without blocking a new upload', async () => {
    const controller = createController();
    const obsolete = new File([''], 'obsolete.csv');
    let finishRead!: (bytes: ArrayBuffer) => void;
    const read = vi.fn(() => new Promise<ArrayBuffer>(resolve => { finishRead = resolve; }));
    Object.defineProperty(obsolete, 'arrayBuffer', { value: read });
    const oldUpload = controller.addFiles([obsolete]);
    await Promise.resolve();
    expect(read).toHaveBeenCalledTimes(1);
    controller.startOver();
    await controller.addFiles([fixture('single-section', 'gradebook.csv')]);
    finishRead(new ArrayBuffer(0));
    await oldUpload;
    expect(controller.getState()).toMatchObject({ files: [{ fileName: 'gradebook.csv' }], parseErrors: [] });
  });

  it('disables points mode for mixed items, a single category, and the total', async () => {
    const controller = createController();
    const defaults = createDefaultReportOptions();
    expect(defaults).toMatchObject({ anonymize: false, useTotal: false, targetEnabled: true, assignmentKeys: [] });
    await controller.addFiles([fixture('categories-total', 'gradebook.csv')]);
    expect(controller.listAssignments().map(({ key, kind, scoredCount }) => ({ key, kind, scoredCount }))).toEqual([
      { key: '3001', kind: 'assignment', scoredCount: 5 },
      { key: '3002', kind: 'assignment', scoredCount: 5 },
      { key: 'category:Labs', kind: 'category', scoredCount: 5 },
      { key: 'total', kind: 'total', scoredCount: 5 },
    ]);
    const mixed = { ...defaults, assignmentKeys: ['3001', '3002'] };
    expect(controller.getTargetBasis(mixed)).toEqual({ pointsPossible: '100', percentOnly: true });
    expect(controller.targetEquivalent(mixed, 'percent', '70')).toBeNull();
    expect(controller.preview(mixed)).toMatchObject({ counted: 6, met: 4, successRateDisplay: '66.7', anonymized: false });
    const same = { ...defaults, assignmentKeys: ['3001', '3001'] };
    expect(controller.getTargetBasis(same)).toEqual({ pointsPossible: '10', percentOnly: false });
    expect(controller.targetEquivalent(same, 'percent', '70')).toBe('7');
    const category = { ...defaults, assignmentKeys: ['category:Labs'] };
    expect(controller.getTargetBasis(category)).toEqual({ pointsPossible: '100', percentOnly: true });
    expect(controller.targetEquivalent(category, 'percent', '70')).toBeNull();
    const total = { ...mixed, useTotal: true, targetEnabled: false, targetValue: 'Invalid', targetRate: 'Invalid' };
    expect(controller.getTargetBasis(total)).toEqual({ pointsPossible: '100', percentOnly: true });
    expect(controller.targetEquivalent(total, 'percent', '70')).toBeNull();
    expect(controller.checkTarget(total)).toEqual([]);
    expect(controller.preview(total)).toMatchObject({
      scoreSource: 'total', overridesUsed: 2, targetMet: null, resultText: 'Class average: 79.1% (5 students)',
    });
  });
});
