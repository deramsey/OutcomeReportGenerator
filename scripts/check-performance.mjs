import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { cpus, platform, release, totalmem } from 'node:os';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { preview } from 'vite';
import { generatePerformanceGradebook, gradebookName, privacyMarker } from './generate-performance-gradebook.mjs';

const idleMs = 30 * 60 * 1000;
const limits = { parseMs: 3000, previewMs: 500, downloadMs: 5000 };
const args = process.argv.slice(2);
assert.ok(args.length === 0 || (args.length === 1 && args[0] === '--privacy-only'),
  'Usage: node scripts/check-performance.mjs [--privacy-only]');
const csv = Buffer.from(generatePerformanceGradebook());
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
const { port } = server.httpServer.address();
const origin = `http://127.0.0.1:${port}`;

async function loadApp(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  await page.goto(origin);
  await page.getByRole('heading', { name: 'Upload your Canvas gradebook' }).waitFor();
  return page;
}

async function upload(page) {
  const worker = page.waitForEvent('worker', {
    predicate: worker => new URL(worker.url()).pathname.startsWith('/assets/parser.worker-'),
  });
  const start = performance.now();
  await page.locator('input[type=file]').setInputFiles({ name: gradebookName, mimeType: 'text/csv', buffer: csv });
  await page.locator('.file-item__meta').filter({ hasText: /500 students/ }).waitFor();
  const elapsed = performance.now() - start;
  await worker;
  return elapsed;
}

async function chooseAssignment(page, title) {
  await page.locator('.assignment-option').filter({ hasText: title }).click();
  await page.getByRole('heading', { name: title, exact: true }).waitFor();
}

async function previewAndDownload(page) {
  await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
  await chooseAssignment(page, 'Synthetic Preview');
  await expect(page.locator('.report-hero__fraction')).toHaveText('(250 of 500 students)');
  const previewStart = performance.now();
  await page.getByRole('textbox', { name: 'Target score' }).fill('90');
  await page.getByText('(0 of 500 students)', { exact: true }).waitFor();
  const previewMs = performance.now() - previewStart;

  await page.getByRole('button', { name: /Step 2 of 4/i }).click();
  await chooseAssignment(page, 'Synthetic PDF');
  await expect(page.locator('.report-hero__fraction')).toHaveText(/of 300 students/);
  const downloadStart = performance.now();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 45_000 }),
    page.getByRole('button', { name: 'Download PDF' }).click(),
  ]).catch(async error => {
    const alerts = await page.locator('.report-card [role=alert]').allTextContents();
    throw new Error(`PDF download failed. ${alerts.join(' ')}`, { cause: error });
  });
  const path = await download.path();
  const downloadMs = performance.now() - downloadStart;
  assert.match(download.suggestedFilename(), /^Synthetic PDF - \d{4}-\d{2}-\d{2}\.pdf$/u);
  assert.equal((await readFile(path)).subarray(0, 5).toString('ascii'), '%PDF-');
  return { previewMs, downloadMs };
}

async function installPrivacyChecks(context) {
  const assets = ['/', '/index.html', ...(await readdir('dist/assets')).map(asset => `/assets/${asset}`)];
  const allowedPaths = new Set(assets);
  const browserHeaders = new Set([
    'accept', 'accept-encoding', 'accept-language', 'cache-control', 'connection', 'host',
    'if-modified-since', 'if-none-match', 'origin', 'pragma', 'priority', 'referer',
    'upgrade-insecure-requests', 'user-agent',
  ]);
  const failures = [];
  const headerChecks = [];
  let requests = 0;

  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    requests++;
    if (url.origin !== origin || !allowedPaths.has(url.pathname) || url.search ||
        request.method() !== 'GET' || request.postDataBuffer() !== null) {
      failures.push('Request outside the static asset allowlist or carrying a payload');
      await route.abort();
      return;
    }
    const headers = Object.entries(await request.allHeaders());
    if (headers.some(([key, value]) => value.includes(privacyMarker) ||
        (!browserHeaders.has(key) && !key.startsWith('sec-')))) {
      failures.push('Unexpected request header or synthetic identifier in a header');
      await route.abort();
      return;
    }
    await route.continue();
  });
  await context.routeWebSocket('**/*', socket => {
    failures.push('WebSocket request');
    void socket.close();
  });
  context.on('response', response => {
    headerChecks.push(response.headerValue('set-cookie').then(value => {
      if (value !== null) failures.push('Set-Cookie response header');
    }));
  });

  await context.addInitScript(() => {
    const calls = [];
    const browser = globalThis;
    Object.defineProperty(browser, 'privacyAuditCalls', { value: calls });
    function wrap(prototype, method) {
      const original = prototype[method];
      prototype[method] = function (...args) {
        calls.push(method);
        return Reflect.apply(original, this, args);
      };
    }
    for (const method of ['setItem', 'removeItem', 'clear']) wrap(browser.Storage.prototype, method);
    for (const method of ['open', 'deleteDatabase']) wrap(browser.IDBFactory.prototype, method);
    const cookie = Object.getOwnPropertyDescriptor(browser.Document.prototype, 'cookie');
    Object.defineProperty(browser.Document.prototype, 'cookie', {
      ...cookie,
      set(value) {
        calls.push('document.cookie');
        cookie.set.call(this, value);
      },
    });
    if (browser.CookieStore) {
      for (const method of ['set', 'delete']) wrap(browser.CookieStore.prototype, method);
    }
  });

  return async page => {
    await Promise.all(headerChecks);
    assert.ok(requests > 0, 'No network requests were observed');
    assert.deepEqual(failures, []);
    assert.deepEqual(await context.cookies(), []);
    assert.deepEqual(await page.evaluate(async () => ({
      calls: globalThis.privacyAuditCalls,
      local: globalThis.localStorage.length,
      session: globalThis.sessionStorage.length,
      databases: (await globalThis.indexedDB.databases()).length,
      cookies: globalThis.document.cookie,
    })), { calls: [], local: 0, session: 0, databases: 0, cookies: '' });
    return requests;
  };
}

async function verifyPrivacyAndExpiry(browser) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const verify = await installPrivacyChecks(context);
    const page = await context.newPage();
    await page.clock.install();
    await page.goto(origin);
    // Enumerate the empty stores before CDP tracking so Chromium's initial
    // IndexedDB bucket discovery is outside the monitored upload flow.
    await verify(page);
    const cdp = await context.newCDPSession(page);
    const writes = [];
    await cdp.send('DOMStorage.enable');
    await cdp.send('Storage.trackIndexedDBForOrigin', { origin });
    for (const event of ['DOMStorage.domStorageItemAdded', 'DOMStorage.domStorageItemUpdated',
      'Storage.indexedDBListUpdated', 'Storage.indexedDBContentUpdated']) {
      cdp.on(event, () => writes.push(event));
    }
    await upload(page);
    await previewAndDownload(page);
    await verify(page);

    // Restart the idle interval after the download has finished, regardless
    // of how long the renderer spent working since the preceding click.
    await page.getByRole('textbox', { name: 'Target score' }).fill('91');
    await expect(page.locator('.report-card__target')).toHaveText('Target score: 91 of 100 points (91%)');
    await page.clock.fastForward(idleMs - 5000);
    await expect(page.locator('.report-card__title')).toHaveText('Synthetic PDF');
    await page.clock.fastForward(5000);
    await expect(page.getByRole('heading', { name: 'Upload your Canvas gradebook' })).toBeVisible();
    await expect(page.getByText(/session ended after 30 minutes/i).first()).toBeVisible();
    await expect(page.getByText(gradebookName, { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Download PDF' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Step 2 of 4/i })).toBeDisabled();

    await upload(page);
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByText(gradebookName, { exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Step 2 of 4/i })).toBeDisabled();
    const requests = await verify(page);
    assert.deepEqual(writes, []);
    return { requests, expiry: 'passed', startOver: 'passed', browserStorageWrites: 0 };
  } finally {
    await context.close();
  }
}

let browser;
try {
  browser = await chromium.launch();
  const measurements = [];
  for (let run = 1; run <= (args.length === 0 ? 5 : 0); run++) {
    const context = await browser.newContext();
    try {
      const page = await loadApp(context);
      const parseMs = await upload(page);
      const measurement = { run, parseMs, ...await previewAndDownload(page) };
      measurements.push(measurement);
      process.stdout.write(`Run ${run}: ${parseMs.toFixed(0)} ms parse, ${measurement.previewMs.toFixed(0)} ms preview, ${measurement.downloadMs.toFixed(0)} ms download.\n`);
    } finally {
      await context.close();
    }
  }
  const privacy = await verifyPrivacyAndExpiry(browser);
  process.stdout.write(`${JSON.stringify({
    machine: { cpu: cpus()[0].model, platform: platform(), release: release(), memoryGiB: totalmem() / 2 ** 30 },
    runtime: { node: process.version, chromium: browser.version() },
    csv: { bytes: csv.length, students: 500, assignments: 40 },
    measurements, limits, privacy,
  }, null, 2)}\n`);
  for (const measurement of measurements) {
    for (const [metric, limit] of Object.entries(limits)) {
      assert.ok(measurement[metric] < limit, `Run ${measurement.run}: ${metric} exceeded ${limit} ms`);
    }
  }
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close(error => error ? reject(error) : resolve()));
}
