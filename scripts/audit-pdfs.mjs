import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { chromium, expect } from '@playwright/test';
import Papa from 'papaparse';
import { createServer } from 'vite';

const fixtures = resolve('fixtures');
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--text-only'),
  'Usage: node scripts/audit-pdfs.mjs [--text-only]');
const validateUa = args.length === 0;
const output = await mkdtemp(join(tmpdir(), 'outcome-pdf-audit-'));
const pdfs = [];
const identities = new Set();
let errorCases = 0;

async function readCases() {
  const cases = [];
  const folders = (await readdir(fixtures, { withFileTypes: true })).filter(entry => entry.isDirectory());
  for (const { name } of folders) {
    const directory = join(fixtures, name);
    const expected = JSON.parse(await readFile(join(directory, 'expected.json'), 'utf8'));
    if (expected.cases) {
      cases.push({ directory, invalid: expected.cases });
      continue;
    }
    const files = [];
    for (const file of (await readdir(directory)).filter(file => file.endsWith('.csv'))) {
      const content = await readFile(join(directory, file), 'utf8');
      const { data: rows } = Papa.parse(content, { header: true, skipEmptyLines: 'greedy' });
      for (const row of rows.filter(row => row.ID?.trim())) {
        for (const field of ['Student', 'ID', 'SIS User ID', 'SIS Login ID']) {
          if (row[field]?.trim()) identities.add(row[field].trim());
        }
        const [last, first] = (row.Student ?? '').split(',').map(part => part.trim());
        if (last && first) identities.add(`${first} ${last}`);
      }
      // The BOM copy exercises the same PDF cases as its canonical export.
      if (!file.endsWith('-bom.csv')) files.push({ file, content });
    }
    cases.push({ directory, files, scenarios: expected.scenarios });
  }
  return cases;
}

async function verifyRejections(page, directory, cases) {
  for (const testCase of cases) {
    const bytes = testCase.file ? [...await readFile(join(directory, testCase.file))] : null;
    const state = await page.evaluate(async ({ bytes, name }) => {
      const { createController } = await import('/src/app/controller.ts');
      const controller = createController();
      const content = bytes === null ? new Uint8Array(26 * 1024 * 1024) : Uint8Array.from(bytes);
      await controller.addFiles([new globalThis.File([content], name)]);
      return controller.getState();
    }, { bytes, name: testCase.file ?? 'oversize.csv' });
    assert.equal(state.merged, null);
    assert.deepEqual(state.parseErrors.map(({ error }) => error.code), [testCase.code]);
    errorCases++;
  }
}

async function saveDownload(page, id, report, downloadAction) {
  const pending = page.waitForEvent('download');
  await downloadAction();
  const download = await pending;
  const filename = download.suggestedFilename();
  assert.equal(filename, report.fileName, id);
  // Keep the actual download name for the privacy audit. Stage the bytes under
  // an ASCII name so the Windows validator launcher can open Unicode downloads.
  const path = join(output, `${id}.pdf`);
  await download.saveAs(path);
  pdfs.push({ id, path, filename, report });
}

async function verifyScenarios(page, files, scenarios) {
  for (const scenario of scenarios) {
    const controller = await page.evaluateHandle(async files => {
      const { createController } = await import('/src/app/controller.ts');
      const controller = createController();
      await controller.addFiles(files.map(({ file, content }) => new globalThis.File([content], file)));
      return controller;
    }, files);
    try {
      const options = await controller.evaluate((controller, scenario) => {
        const { merged } = controller.getState();
        if (!merged) throw new Error('Synthetic inputs did not merge');
        const confirmedMatches = scenario.precondition?.includes('confirms')
          ? merged.proposals.map(({ id }) => id)
          : [];
        const pointsPossible = Object.fromEntries(merged.conflicts.map(conflict => {
          const selected = scenario.precondition?.match(/picks points possible (\S+)/u)?.[1];
          return [conflict.assignmentKey, selected ?? conflict.options[0].pointsPossible];
        }));
        controller.confirmChoices({ confirmedMatches, pointsPossible });
        const assignment = controller.listAssignments().find(({ name }) => name === scenario.assignment);
        if (!assignment) throw new Error('Synthetic assignment was not available');
        return { ...scenario.options, assignmentKey: assignment.key, headerFields: {} };
      }, scenario);
      const preview = await controller.evaluate((controller, options) => controller.preview(options), options);
      const { error, anonymizedScoresInOrder, namedLastNamesInOrder, ...expected } = scenario.expect;
      if (error) {
        assert.equal(preview.code, error, scenario.id);
        for (const [key, value] of Object.entries(expected)) assert.equal(preview.params[key], value, scenario.id);
        const rejected = await controller.evaluate(async (controller, options) => {
          try {
            await controller.downloadPdf(options);
            return null;
          } catch (error) {
            return error.calculationError?.code;
          }
        }, options);
        assert.equal(rejected, error, scenario.id);
        errorCases++;
        continue;
      }

      for (const [key, value] of Object.entries(expected)) assert.deepEqual(preview[key], value, scenario.id);
      if (anonymizedScoresInOrder) assert.deepEqual(preview.rows.map(row => row.score), anonymizedScoresInOrder);
      if (namedLastNamesInOrder) assert.deepEqual(preview.rows.map(row => row.label.split(',')[0]), namedLastNamesInOrder);
      await saveDownload(page, scenario.id, preview, () =>
        controller.evaluate((controller, options) => controller.downloadPdf(options), options));
      if (!options.anonymize) {
        const anonymizedOptions = { ...options, anonymize: true };
        const report = await controller.evaluate((controller, options) => controller.preview(options), anonymizedOptions);
        assert.equal(report.anonymized, true, scenario.id);
        await saveDownload(page, `${scenario.id}-anonymized`, report, () =>
          controller.evaluate((controller, options) => controller.downloadPdf(options), anonymizedOptions));
      }
    } finally {
      await controller.evaluate(controller => controller.startOver());
      await controller.dispose();
    }
  }
}

async function verifyVisiblePreview(page, origin) {
  await page.goto(origin);
  const directory = join(fixtures, 'three-sections-matching-ids');
  await page.locator('input[type=file]').setInputFiles(
    ['section-A.csv', 'section-B.csv', 'section-C.csv'].map(file => join(directory, file)),
  );
  await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
  await page.locator('.assignment-option').filter({ hasText: 'Project 1' }).click();
  const report = pdfs.find(({ id }) => id === 'project-35-points').report;
  await expect(page.locator('.report-hero__percent')).toHaveText(`${report.successRateDisplay}%`);
  await expect(page.locator('.report-hero__fraction')).toHaveText(`(${report.met} of ${report.counted} students)`);
  await expect(page.locator('.report-card__target')).toHaveText(report.targetScoreText);
  await expect(page.locator('.report-counting-rules')).toHaveText(report.countingRulesText);
  await expect(page.locator('.report-hero .status-pill')).toHaveText(report.targetMet ? 'Target met' : 'Target not met');
  await expect(page.locator('.rate-bar__result')).toHaveText(report.resultText);
  await saveDownload(page, 'visible-preview-project', report, () =>
    page.getByRole('button', { name: 'Download PDF' }).click());
}

let server;
let browser;
try {
  const cases = await readCases();
  server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
  await server.listen();
  const { port } = server.httpServer.address();
  const origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  await page.goto(origin);
  for (const { directory, files, scenarios, invalid } of cases) {
    if (invalid) await verifyRejections(page, directory, invalid);
    else await verifyScenarios(page, files, scenarios);
  }
  await verifyVisiblePreview(page, origin);
  process.stdout.write(`${errorCases} fixture cases correctly produced no PDF.\n`);

  const validation = spawnSync(process.env.PYTHON ?? 'python', ['scripts/check-pdfs.py'], {
    input: JSON.stringify({ pdfs, identities: [...identities], validateUa }),
    encoding: 'utf8',
    stdio: ['pipe', 'inherit', 'inherit'],
    timeout: 180_000,
  });
  if (validation.error) throw validation.error;
  process.exitCode = validation.status ?? 1;
} finally {
  await browser?.close();
  await server?.close();
  await rm(output, { recursive: true, force: true });
}
