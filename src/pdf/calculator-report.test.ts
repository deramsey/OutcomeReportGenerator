// @vitest-environment node

import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import type { Report, ReportOptions } from '../shared/types';
import { calculateReport } from '../core/calculator';
import { parseFixture, readExpected } from '../core/fixture-helpers';
import { mergeGradebooks } from '../core/merger';
import { renderPdf } from './renderer';

interface CalculatorFixture {
  id: string;
  directory: string;
  files: string[];
  assignmentNames: string[];
  useTotal?: boolean;
  options: Omit<ReportOptions, 'useTotal' | 'assignmentKeys' | 'headerFields'>;
  headerFields?: ReportOptions['headerFields'];
  confirmMatches?: boolean;
}

const noChoices = { confirmedMatches: [], pointsPossible: {} };
const fixtures: CalculatorFixture[] = [
  {
    id: 'single-section anonymized',
    directory: 'single-section',
    files: ['gradebook.csv'],
    assignmentNames: ['Essay 1'],
    options: {
      targetEnabled: true,
      targetMode: 'points',
      targetValue: '21',
      targetRate: '70',
      blankPolicy: 'exclude',
      anonymize: true,
    },
  },
  {
    id: 'three-section anonymized with section column',
    directory: 'three-sections-matching-ids',
    files: ['section-A.csv', 'section-B.csv', 'section-C.csv'],
    assignmentNames: ['Project 1'],
    options: {
      targetEnabled: true,
      targetMode: 'points',
      targetValue: '35',
      targetRate: '70',
      blankPolicy: 'exclude',
      anonymize: true,
    },
  },
  {
    id: 'named small-section report',
    directory: 'small-section',
    files: ['gradebook.csv'],
    assignmentNames: ['Project 1'],
    options: {
      targetEnabled: true,
      targetMode: 'points',
      targetValue: '35',
      targetRate: '70',
      blankPolicy: 'exclude',
      anonymize: false,
    },
  },
  {
    id: 'symbol in assignment title',
    directory: 'single-section',
    files: ['gradebook.csv'],
    assignmentNames: ['"Design" Review 🖳'],
    options: {
      targetEnabled: true,
      targetMode: 'percent',
      targetValue: '60',
      targetRate: '50',
      blankPolicy: 'exclude',
      anonymize: true,
    },
  },
  {
    id: 'confirmed assignment match',
    directory: 'two-shells-mismatched-ids',
    files: ['shell-1.csv', 'shell-2.csv'],
    assignmentNames: ['Midterm Project'],
    options: {
      targetEnabled: true,
      targetMode: 'percent',
      targetValue: '70',
      targetRate: '70',
      blankPolicy: 'exclude',
      anonymize: true,
    },
    confirmMatches: true,
  },
  {
    id: 'duplicate student merge',
    directory: 'duplicate-student',
    files: ['file-1.csv', 'file-2.csv'],
    assignmentNames: ['Quiz 1'],
    options: {
      targetEnabled: true,
      targetMode: 'percent',
      targetValue: '70',
      targetRate: '70',
      blankPolicy: 'exclude',
      anonymize: true,
    },
  },
  {
    id: 'very long notes',
    directory: 'single-section',
    files: ['gradebook.csv'],
    assignmentNames: ['Essay 1'],
    options: {
      targetEnabled: true,
      targetMode: 'points',
      targetValue: '21',
      targetRate: '70',
      blankPolicy: 'exclude',
      anonymize: true,
    },
    headerFields: { notes: 'Synthetic pagination note. '.repeat(180) },
  },
];

function calculateFixtureReport(fixture: CalculatorFixture): Report {
  const parsed = fixture.files.map(file => parseFixture(fixture.directory, file));
  const unconfigured = mergeGradebooks(parsed, noChoices);
  const choices = {
    ...noChoices,
    confirmedMatches: fixture.confirmMatches ? unconfigured.proposals.map(({ id }) => id) : [],
  };
  const merged = mergeGradebooks(parsed, choices);
  const assignments = fixture.assignmentNames.map(name => {
    const assignment = merged.assignments.find(({ name: candidate }) => candidate === name);
    if (!assignment) throw new Error(`Missing synthetic assignment ${name}`);
    return assignment;
  });

  const result = calculateReport(merged, {
    ...fixture.options,
    useTotal: fixture.useTotal ?? false,
    assignmentKeys: assignments.map(({ key }) => key),
    headerFields: fixture.headerFields ?? {},
  }, '2026-12-07');
  if ('code' in result) throw new Error(`Calculator fixture failed: ${fixture.id} (${result.code})`);
  return result;
}

const reports = fixtures.map(({ id, ...fixture }) => [id, calculateFixtureReport({ id, ...fixture })] as const);

interface CategoriesTotalScenario {
  name: string;
  options: Partial<ReportOptions>;
  expected: {
    counted?: number;
    met?: number;
    excused?: number;
    blank?: number;
    successRate?: string;
    targetMet?: boolean | null;
    mean?: string;
    median?: string;
    high?: string;
    low?: string;
    pointsBasis?: string;
    title?: string;
    scoreSource?: Report['scoreSource'];
    overridesUsed?: number;
    everyRowMetNull?: boolean;
  };
  studentAverages?: Record<string, string>;
  studentUsed?: Record<string, string>;
}

const categoriesTotal = readExpected<{ scenarios: CategoriesTotalScenario[] }>('categories-total');
const categoryDefaults: ReportOptions = {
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
const categoryReports = categoriesTotal.scenarios.map((scenario) => {
  const parsed = [parseFixture('categories-total', 'gradebook.csv')];
  const merged = mergeGradebooks(parsed, noChoices);
  const result = calculateReport(merged, {
    ...categoryDefaults,
    ...scenario.options,
    headerFields: {},
  }, '2026-12-07');
  if ('code' in result) throw new Error(`Categories/total fixture failed: ${scenario.name} (${result.code})`);
  return [scenario.name, result, scenario] as const;
});

describe('PDF renderer with calculator fixture reports', () => {
  it.each([...reports, ...categoryReports.map(([name, report]) => [name, report] as const)])('renders %s', async (_id, report) => {
    const blob = await renderPdf(report);
    const bytes = new Uint8Array(await blob.arrayBuffer());

    expect(blob.type).toBe('application/pdf');
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it.each(categoryReports)('matches hand-computed category/total scenario: %s', (_name, report, scenario) => {
    const { expected } = scenario;
    if (expected.counted !== undefined) expect(report.counted).toBe(expected.counted);
    if (expected.met !== undefined) expect(report.met).toBe(expected.met);
    if (expected.excused !== undefined) expect(report.excused).toBe(expected.excused);
    if (expected.blank !== undefined) expect(report.blank).toBe(expected.blank);
    if (expected.successRate !== undefined) expect(report.successRateDisplay).toBe(expected.successRate);
    if (expected.targetMet !== undefined) expect(report.targetMet).toBe(expected.targetMet);
    if (expected.mean !== undefined) expect(report.classStats.mean).toBe(new Decimal(expected.mean).toFixed(1));
    if (expected.median !== undefined) expect(report.classStats.median).toBe(new Decimal(expected.median).toFixed(1));
    if (expected.high !== undefined) expect(report.classStats.high).toBe(new Decimal(expected.high).toFixed(1));
    if (expected.low !== undefined) expect(report.classStats.low).toBe(new Decimal(expected.low).toFixed(1));
    if (expected.pointsBasis !== undefined) expect(report.pointsBasis).toBe(expected.pointsBasis);
    if (expected.title !== undefined) expect(report.title).toBe(expected.title);
    if (expected.scoreSource !== undefined) expect(report.scoreSource).toBe(expected.scoreSource);
    if (expected.overridesUsed !== undefined) expect(report.overridesUsed).toBe(expected.overridesUsed);
    if (expected.everyRowMetNull) expect(report.rows.every(({ met }) => met === null)).toBe(true);

    for (const [lastName, score] of Object.entries(scenario.studentAverages ?? {})) {
      expect(report.rows.find(({ label }) => label.startsWith(`${lastName}, `))?.score).toBe(score);
    }
    for (const [lastName, raw] of Object.entries(scenario.studentUsed ?? {})) {
      const row = report.rows.find(({ label }) => label.startsWith(`${lastName}, `));
      if (raw === 'blank') {
        expect(row).toBeUndefined();
      } else {
        expect(row?.score).toBe(raw.split(' ')[0]);
        expect(row?.usedOverride ?? false).toBe(raw.includes('(override)'));
      }
    }

    if (!report.targetEnabled) {
      expect(report.successRateDisplay).toBe('');
      expect(report.targetScoreText).toBe('');
      expect(report.met).toBe(0);
    }
  });

  it('renders multilingual names and safely omits unsupported glyphs', async () => {
    const report = reports[1][1];
    const names = ['Nguyễn Ánh', 'García, Ö', 'Мария', 'Αλέξανδρος', '李'];
    const unicodeReport: Report = {
      ...report,
      title: 'Multilingual Review 🖳',
      anonymized: false,
      headerFields: {
        ...report.headerFields,
        course: 'Nguyễn / García / Ö / Мария / Αλέξανδρος',
        notes: 'Unsupported CJK name: 李',
      },
      sourceFiles: ['C:\\reports\\gradebook-課題.csv'],
      rows: report.rows.map((row, index) => ({
        ...row,
        label: names[index % names.length],
        section: 'Group 🖳',
      })),
    };
    const blob = await renderPdf(unicodeReport);
    const bytes = new Uint8Array(await blob.arrayBuffer());

    expect(blob.type).toBe('application/pdf');
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
