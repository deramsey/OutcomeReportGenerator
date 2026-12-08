// @vitest-environment node

import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { Report, ReportOptions } from '../shared/types';
import { calculateReport } from './calculator';
import { parseFixture, readExpected } from './fixture-helpers';
import { mergeGradebooks } from './merger';

const directory = 'categories-total';
const options: ReportOptions = {
  useTotal: false,
  assignmentKeys: ['3001', '3002'],
  targetEnabled: true,
  targetMode: 'percent',
  targetValue: '70',
  targetRate: '70',
  anonymize: false,
  blankPolicy: 'exclude',
  headerFields: {},
};
const today = '2026-12-08';

function classFromFixture() {
  return mergeGradebooks([parseFixture(directory, 'gradebook.csv')], {
    confirmedMatches: [], pointsPossible: {},
  });
}

interface Scenario {
  name: string;
  options: Partial<ReportOptions>;
  studentAverages?: Record<string, string>;
  studentUsed?: Record<string, string>;
  expected: Partial<Report> & Report['classStats'] & { successRate?: string; everyRowMetNull?: boolean };
}

describe('category and total report scenarios', () => {
  const { scenarios } = readExpected<{ scenarios: Scenario[] }>(directory);
  it.each(scenarios)('$name', scenario => {
    const configured = { ...options, ...scenario.options };
    const result = calculateReport(classFromFixture(), configured, today);
    const { mean, median, high, low, successRate, everyRowMetNull, ...expected } = scenario.expected;
    expect(result).toMatchObject({
      ...expected,
      classStats: Object.fromEntries(Object.entries({ mean, median, high, low })
        .map(([key, value]) => [key, new Decimal(value).toFixed(1)])),
    });
    if ('code' in result) throw new Error(result.code);
    if (successRate !== undefined) expect(result.successRateDisplay).toBe(successRate);
    if (scenario.studentAverages) {
      expect(Object.fromEntries(result.rows.map(row => [row.label.split(',')[0], row.score])))
        .toEqual(scenario.studentAverages);
    }
    if (scenario.studentUsed) {
      const used = Object.fromEntries(result.rows.map(row => [
        row.label.split(',')[0], row.score + (row.usedOverride ? ' (override)' : ''),
      ]));
      expect({ Ellis: 'blank', ...used }).toEqual(scenario.studentUsed);
    }
    if (everyRowMetNull) {
      expect(result.rows.every(row => row.met === null)).toBe(true);
      expect(result).toMatchObject({
        met: 0, targetScorePoints: '', targetScorePercent: '', targetScoreText: '', successRateText: '',
        successRateDisplay: '', targetRate: '', resultText: 'Class average: 79.1% (5 students)',
      });
    }
  });

  it('deduplicates selected keys and rejects an unknown key', () => {
    const cls = classFromFixture();
    expect(calculateReport(cls, { ...options, assignmentKeys: ['3001', '3001'] }, today))
      .toEqual(calculateReport(cls, { ...options, assignmentKeys: ['3001'] }, today));
    expect(calculateReport(cls, { ...options, assignmentKeys: ['3001', 'missing'] }, today))
      .toEqual({ code: 'unknown-assignment', params: { assignmentKey: 'missing' } });
  });

  it('skips an item that is excused for everyone and prioritizes an unusable blank', () => {
    const cls = classFromFixture();
    for (const score of cls.scores.filter(score => score.assignmentKey === '3001')) {
      score.status = 'excused';
      score.value = null;
    }
    expect(calculateReport(cls, options, today)).toMatchObject({
      counted: 5, blank: 1, excused: 0,
      rows: expect.arrayContaining([expect.objectContaining({ label: 'Ellis, Nia', score: '80' })]),
    });
    expect(calculateReport(cls, { ...options, assignmentKeys: ['3001'] }, today))
      .toEqual({ code: 'no-counted-students', params: { nonNumeric: 0 } });
  });

  it('compares a repeating mixed-basis average exactly at the boundary', () => {
    const cls = classFromFixture();
    cls.assignments[0].pointsPossible = '3';
    cls.assignments[1].pointsPossible = '6';
    cls.students = cls.students.slice(0, 2);
    cls.scores = cls.scores.filter(score => cls.students.some(student => student.canvasId === score.canvasId));
    for (const score of cls.scores) {
      if (score.assignmentKey === '3001') score.value = '1';
      if (score.assignmentKey === '3002') {
        score.value = score.canvasId === cls.students[0].canvasId ? '4' : '3.999999999999999999999999999999';
      }
    }
    expect(calculateReport(cls, { ...options, targetMode: 'points', targetValue: '50' }, today)).toMatchObject({
      counted: 2, met: 1, pointsBasis: '100', targetScorePercent: '50',
      rows: [{ score: '50', met: true }, { score: '50', met: false }],
    });
  });

  it('retains a common points basis and counts every applied override', () => {
    const cls = classFromFixture();
    cls.assignments[1].pointsPossible = '10.00';
    expect(calculateReport(cls, options, today)).toMatchObject({
      pointsBasis: '10', targetScorePoints: '7',
      components: [{ pointsPossible: '10' }, { pointsPossible: '10' }],
    });
    for (const score of cls.scores.filter(score => score.assignmentKey === 'total')) {
      Object.assign(score, { status: 'scored', value: '70', usedOverride: true });
    }
    expect(calculateReport(cls, { ...options, useTotal: true }, today)).toMatchObject({
      counted: 6, met: 6, overridesUsed: 6, successRateDisplay: '100.0',
    });
  });
});
