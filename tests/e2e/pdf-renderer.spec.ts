import { expect, test } from '@playwright/test';
import type { Report, ReportOptions } from '../../src/shared/types';
import { calculateReport } from '../../src/core/calculator';
import { parseFixture, readExpected } from '../../src/core/fixture-helpers';
import { mergeGradebooks } from '../../src/core/merger';

function calculateFixtureReport(
  directory: string,
  files: string[],
  assignmentNames: string[],
  options: Omit<ReportOptions, 'useTotal' | 'assignmentKeys' | 'headerFields'>,
  confirmMatches = false,
  useTotal = false,
): Report {
  const parsed = files.map(file => parseFixture(directory, file));
  const unconfigured = mergeGradebooks(parsed, { confirmedMatches: [], pointsPossible: {} });
  const merged = mergeGradebooks(parsed, {
    confirmedMatches: confirmMatches ? unconfigured.proposals.map(({ id }) => id) : [],
    pointsPossible: {},
  });
  const assignments = assignmentNames.map(name => {
    const assignment = merged.assignments.find(({ name: candidate }) => candidate === name);
    if (!assignment) throw new Error(`Missing synthetic assignment ${name}`);
    return assignment;
  });
  const result = calculateReport(merged, {
    ...options,
    useTotal,
    assignmentKeys: assignments.map(({ key }) => key),
    headerFields: {},
  }, '2026-12-07');
  if ('code' in result) throw new Error(`Calculator fixture failed: ${result.code}`);
  return result;
}

interface CategoriesTotalScenario {
  name: string;
  options: Partial<ReportOptions>;
}

const categoriesScenarios = readExpected<{ scenarios: CategoriesTotalScenario[] }>('categories-total').scenarios;
const categoriesGradebook = [parseFixture('categories-total', 'gradebook.csv')];
const categoriesMerged = mergeGradebooks(categoriesGradebook, { confirmedMatches: [], pointsPossible: {} });
const categoriesDefaults: ReportOptions = {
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
const categoriesReports = categoriesScenarios.map(({ name, options }) => {
  const result = calculateReport(categoriesMerged, {
    ...categoriesDefaults,
    ...options,
    headerFields: {},
  }, '2026-12-07');
  if ('code' in result) throw new Error(`Categories/total fixture failed: ${name} (${result.code})`);
  return result;
});

test('renders calculator reports in the browser without external requests', async ({ page }) => {
  const reports = [
    calculateFixtureReport(
      'single-section',
      ['gradebook.csv'],
      ['Essay 1'],
      {
        targetEnabled: true,
        targetMode: 'points',
        targetValue: '21',
        targetRate: '70',
        blankPolicy: 'exclude',
        anonymize: true,
      },
    ),
    calculateFixtureReport(
      'three-sections-matching-ids',
      ['section-A.csv', 'section-B.csv', 'section-C.csv'],
      ['Project 1'],
      {
        targetEnabled: true,
        targetMode: 'points',
        targetValue: '35',
        targetRate: '70',
        blankPolicy: 'exclude',
        anonymize: true,
      },
    ),
    calculateFixtureReport(
      'small-section',
      ['gradebook.csv'],
      ['Project 1'],
      {
        targetEnabled: true,
        targetMode: 'points',
        targetValue: '35',
        targetRate: '70',
        blankPolicy: 'exclude',
        anonymize: false,
      },
    ),
    calculateFixtureReport(
      'single-section',
      ['gradebook.csv'],
      ['"Design" Review 🖳'],
      {
        targetEnabled: true,
        targetMode: 'percent',
        targetValue: '60',
        targetRate: '50',
        blankPolicy: 'exclude',
        anonymize: true,
      },
    ),
    calculateFixtureReport(
      'two-shells-mismatched-ids',
      ['shell-1.csv', 'shell-2.csv'],
      ['Midterm Project'],
      {
        targetEnabled: true,
        targetMode: 'percent',
        targetValue: '70',
        targetRate: '70',
        blankPolicy: 'exclude',
        anonymize: true,
      },
      true,
    ),
    ...categoriesReports,
  ];
  const largeReport = {
    ...reports[0],
    rows: Array.from({ length: 300 }, (_, index) => ({
      ...reports[0].rows[index % reports[0].rows.length],
      label: `Student ${index + 1}`,
    })),
  };
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4173') {
      externalRequests.push(request.url());
    }
  });

  await page.goto('/');
  const results = await page.evaluate(async (calculatorReports) => {
    const { renderPdf } = await import('/src/pdf/renderer.ts');
    const outputs = [];
    for (const report of calculatorReports) {
      const blob = await renderPdf(report);
      const prefix = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
      outputs.push({ type: blob.type, size: blob.size, prefix });
    }
    return outputs;
  }, reports);
  const largeResult = await page.evaluate(async (report) => {
    const { renderPdf } = await import('/src/pdf/renderer.ts');
    const start = performance.now();
    const blob = await renderPdf(report);
    const durationMs = performance.now() - start;
    const prefix = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
    return { type: blob.type, size: blob.size, prefix, durationMs };
  }, largeReport);

  expect(results).toHaveLength(reports.length);
  for (const result of results) {
    expect(result).toMatchObject({ type: 'application/pdf', prefix: '%PDF-' });
    expect(result.size).toBeGreaterThan(1000);
  }
  expect(largeResult).toMatchObject({ type: 'application/pdf', prefix: '%PDF-' });
  expect(largeResult.size).toBeGreaterThan(1000);
  expect(largeResult.durationMs).toBeLessThan(5000);
  console.log(`300-row PDF generated in ${Math.round(largeResult.durationMs)} ms`);
  expect(externalRequests).toEqual([]);
});
