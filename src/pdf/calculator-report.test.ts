// @vitest-environment node

import { describe, expect, it } from 'vitest';
import type { Report, ReportOptions } from '../shared/types';
import { calculateReport } from '../core/calculator';
import { parseFixture } from '../core/fixture-helpers';
import { mergeGradebooks } from '../core/merger';
import { renderPdf } from './renderer';

interface CalculatorFixture {
  id: string;
  directory: string;
  files: string[];
  assignment: string;
  options: Omit<ReportOptions, 'assignmentKey' | 'headerFields'>;
  headerFields?: ReportOptions['headerFields'];
  confirmMatches?: boolean;
}

const noChoices = { confirmedMatches: [], pointsPossible: {} };
const fixtures: CalculatorFixture[] = [
  {
    id: 'single-section anonymized',
    directory: 'single-section',
    files: ['gradebook.csv'],
    assignment: 'Essay 1',
    options: { targetMode: 'points', targetValue: '21', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
  },
  {
    id: 'three-section anonymized with section column',
    directory: 'three-sections-matching-ids',
    files: ['section-A.csv', 'section-B.csv', 'section-C.csv'],
    assignment: 'Project 1',
    options: { targetMode: 'points', targetValue: '35', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
  },
  {
    id: 'named small-section report',
    directory: 'small-section',
    files: ['gradebook.csv'],
    assignment: 'Project 1',
    options: { targetMode: 'points', targetValue: '35', targetRate: '70', blankPolicy: 'exclude', anonymize: false },
  },
  {
    id: 'symbol in assignment title',
    directory: 'single-section',
    files: ['gradebook.csv'],
    assignment: '"Design" Review 🖳',
    options: { targetMode: 'percent', targetValue: '60', targetRate: '50', blankPolicy: 'exclude', anonymize: true },
  },
  {
    id: 'confirmed assignment match',
    directory: 'two-shells-mismatched-ids',
    files: ['shell-1.csv', 'shell-2.csv'],
    assignment: 'Midterm Project',
    options: { targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
    confirmMatches: true,
  },
  {
    id: 'duplicate student merge',
    directory: 'duplicate-student',
    files: ['file-1.csv', 'file-2.csv'],
    assignment: 'Quiz 1',
    options: { targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
  },
  {
    id: 'very long notes',
    directory: 'single-section',
    files: ['gradebook.csv'],
    assignment: 'Essay 1',
    options: { targetMode: 'points', targetValue: '21', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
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
  const assignment = merged.assignments.find(({ name }) => name === fixture.assignment);
  if (!assignment) throw new Error(`Missing synthetic assignment ${fixture.assignment}`);

  const result = calculateReport(merged, {
    ...fixture.options,
    assignmentKey: assignment.key,
    headerFields: fixture.headerFields ?? {},
  }, '2026-12-07');
  if ('code' in result) throw new Error(`Calculator fixture failed: ${fixture.id} (${result.code})`);
  return result;
}

const reports = fixtures.map(({ id, ...fixture }) => [id, calculateFixtureReport({ id, ...fixture })] as const);

describe('PDF renderer with calculator fixture reports', () => {
  it.each(reports)('renders %s', async (_id, report) => {
    const blob = await renderPdf(report);
    const bytes = new Uint8Array(await blob.arrayBuffer());

    expect(blob.type).toBe('application/pdf');
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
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
