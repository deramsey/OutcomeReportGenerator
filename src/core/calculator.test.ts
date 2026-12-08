// @vitest-environment node

import { describe, expect, it } from 'vitest';
import type { CalcError, MergeChoices, MergedClass, Report, ReportOptions } from '../shared/types';
import { calculateReport } from './calculator';
import { parseFixture, readExpected } from './fixture-helpers';
import { mergeGradebooks } from './merger';

interface FixtureScenario {
  id: string;
  assignment: string;
  options: Omit<ReportOptions, 'assignmentKey' | 'headerFields'>;
  expect: Partial<Report> & {
    error?: CalcError['code'];
    anonymizedScoresInOrder?: string[];
    namedLastNamesInOrder?: string[];
  };
}

const today = '2026-12-07';
const noChoices: MergeChoices = { confirmedMatches: [], pointsPossible: {} };
const fixtureSets = {
  'single-section': ['gradebook.csv'],
  'three-sections-matching-ids': ['section-A.csv', 'section-B.csv', 'section-C.csv'],
  'two-shells-mismatched-ids': ['shell-1.csv', 'shell-2.csv'],
  'duplicate-student': ['file-1.csv', 'file-2.csv'],
  'small-section': ['gradebook.csv'],
};

function scenarioMerge(cls: MergedClass, scenario: FixtureScenario): MergeChoices {
  if (scenario.id === 'midterm-confirmed-match') {
    return { ...noChoices, confirmedMatches: cls.proposals.map(({ id }) => id) };
  }
  if (scenario.id === 'lab1-choose-20' || scenario.id === 'lab1-choose-25') {
    const conflict = cls.conflicts.find(({ name }) => name === scenario.assignment);
    if (!conflict) throw new Error('Synthetic fixture is missing the expected conflict');
    return { ...noChoices, pointsPossible: { [conflict.assignmentKey]: scenario.id.slice(-2) } };
  }
  return noChoices;
}

describe('calculateReport fixture scenarios', () => {
  for (const [directory, names] of Object.entries(fixtureSets)) {
    const files = names.map(name => parseFixture(directory, name));
    const { scenarios } = readExpected<{ scenarios: FixtureScenario[] }>(directory);
    const unconfigured = mergeGradebooks(files, noChoices);

    it.each(scenarios)(`${directory} / $id`, scenario => {
      const merged = mergeGradebooks(files, scenarioMerge(unconfigured, scenario));
      const assignment = merged.assignments.find(({ name }) => name === scenario.assignment);
      if (!assignment) throw new Error('Synthetic fixture is missing the assignment');
      const result = calculateReport(merged, {
        ...scenario.options, assignmentKey: assignment.key, headerFields: {},
      }, today);
      const { error, anonymizedScoresInOrder, namedLastNamesInOrder, ...expected } = scenario.expect;
      if (error) {
        expect(result).toMatchObject({ code: error, params: expected });
        return;
      }
      expect(result).toMatchObject(expected);
      if ('code' in result) throw new Error('Fixture did not produce a report');
      expect(result.rows).toHaveLength(result.counted);
      expect(result.sourceFiles).toEqual(names);
      if (anonymizedScoresInOrder) expect(result.rows.map(({ score }) => score)).toEqual(anonymizedScoresInOrder);
      if (namedLastNamesInOrder) {
        expect(result.rows.map(({ label }) => label.split(',')[0])).toEqual(namedLastNamesInOrder);
      }
      if (result.anonymized) {
        expect(result.rows.map(({ label }) => label)).toEqual(result.rows.map((_, index) => `Student ${index + 1}`));
        for (const student of merged.students) {
          expect(JSON.stringify(result)).not.toContain(student.displayName);
        }
      }
      if (!result.showSection) expect(result.rows.every(row => row.section === null)).toBe(true);
    });
  }
});

function singleSection() {
  const parsed = parseFixture('single-section', 'gradebook.csv');
  return mergeGradebooks([parsed], noChoices);
}

const essayOptions: ReportOptions = {
  assignmentKey: '1001',
  targetMode: 'points',
  targetValue: '21',
  targetRate: '70',
  blankPolicy: 'exclude',
  anonymize: true,
  headerFields: {},
};

describe('calculateReport boundaries', () => {
  it('preserves exact percent targets beyond the default Decimal precision', () => {
    const cls = singleSection();
    cls.assignments[0].pointsPossible = '0.3000000000000000000000000003';
    cls.scores = cls.scores.filter(score => score.assignmentKey === essayOptions.assignmentKey).slice(0, 2);
    const [equal, below] = cls.scores;
    equal.value = '0.21000000000000000000000000021';
    below.value = '0.21000000000000000000000000020';

    const report = calculateReport(cls, {
      ...essayOptions, targetMode: 'percent', targetValue: '70', targetRate: '50.0000000000000000000000000001',
    }, today);
    expect(report).toMatchObject({
      counted: 2,
      met: 1,
      targetScorePoints: equal.value,
      successRateDisplay: '50.0',
      targetMet: false,
      rows: [{ percent: '70.0%', met: true }, { percent: '70.0%', met: false }],
    });
  });

  it('counts only actual blanks as zero and never counts excused or missing cells', () => {
    const cls = singleSection();
    cls.scores = cls.scores.filter(score => score.canvasId !== cls.students[0].canvasId);
    const report = calculateReport(cls, { ...essayOptions, targetValue: '0', blankPolicy: 'zero' }, today);
    expect(report).toMatchObject({
      counted: 9, met: 9, excused: 1, blank: 2, nonNumeric: 1,
      countingRulesText: 'Blank scores are counted as 0 (2 blank). Left out: 1 excused, 1 non-numeric.',
    });
  });

  it('keeps gradebook order for tied anonymized scores', () => {
    const cls = mergeGradebooks(
      ['section-A.csv', 'section-B.csv', 'section-C.csv'].map(file => parseFixture('three-sections-matching-ids', file)),
      noChoices,
    );
    const assignment = cls.assignments.find(({ name }) => name === 'Project 1');
    if (!assignment) throw new Error('Synthetic fixture is missing Project 1');
    for (const score of cls.scores) {
      if (score.assignmentKey === assignment.key) score.value = '35';
    }
    const report = calculateReport(cls, { ...essayOptions, assignmentKey: assignment.key, targetValue: '35' }, today);
    if ('code' in report) throw new Error('Fixture did not produce a report');
    expect(report.showSection).toBe(true);
    expect(report.rows.map(({ section }) => section)).toEqual(cls.students.map(({ section }) => section));
  });

  it('hides all section labels when a section has no counted scores', () => {
    const cls = mergeGradebooks(
      ['section-A.csv', 'section-B.csv', 'section-C.csv'].map(file => parseFixture('three-sections-matching-ids', file)),
      noChoices,
    );
    const [assignment] = cls.assignments;
    const zeroSection = cls.files[1].sections[0];
    const excluded = new Set(cls.students.filter(student => student.section === zeroSection).map(student => student.canvasId));
    cls.scores = cls.scores.filter(score => !excluded.has(score.canvasId));
    const report = calculateReport(cls, { ...essayOptions, assignmentKey: assignment.key }, today);
    if ('code' in report) throw new Error('Fixture did not produce a report');
    expect(report.showSection).toBe(false);
    expect(report.rows.every(row => row.section === null)).toBe(true);
  });

  it('keeps extra-credit targets valid and removes unsafe filename characters', () => {
    const cls = singleSection();
    cls.assignments[0].name = 'Portfolio: Web Site';
    const result = calculateReport(cls, { ...essayOptions, targetValue: '34' }, today);
    expect(result).toMatchObject({
      title: 'Portfolio: Web Site',
      fileName: `Portfolio - Web Site - ${today}.pdf`,
      targetScorePoints: '34',
      met: 0,
    });
    expect(calculateReport(cls, { ...essayOptions, targetValue: '-1' }, today)).toMatchObject({ met: 8 });
  });

  it.each(['-0.1', '100.1', 'NaN', '0x2a'])('rejects invalid success rate %s', targetRate => {
    expect(calculateReport(singleSection(), { ...essayOptions, targetRate }, today)).toMatchObject({
      code: 'bad-target', params: {},
    });
  });

  it.each([null, '0', '-5'])('reports when assignment points possible are %s in both modes', pointsPossible => {
    const cls = singleSection();
    cls.assignments[0].pointsPossible = pointsPossible;
    const expected = {
      code: 'no-points-possible', params: { assignment: 'Essay 1' },
    };
    expect(calculateReport(cls, essayOptions, today)).toEqual(expected);
    expect(calculateReport(cls, { ...essayOptions, targetMode: 'percent' }, today)).toEqual(expected);
  });
});
