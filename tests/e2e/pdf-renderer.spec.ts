import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { Report } from '../../src/shared/types';

test('renders a PDF in the browser without external requests', async ({ page }) => {
  const sampleReport: Report = JSON.parse(
    await readFile(new URL('../../fixtures/report-sample.json', import.meta.url), 'utf8'),
  );
  const externalRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4173') {
      externalRequests.push(request.url());
    }
  });

  await page.goto('/');
  const result = await page.evaluate(async (report) => {
    const { renderPdf } = await import('/src/pdf/renderer.ts');
    const blob = await renderPdf(report);
    const prefix = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
    return { type: blob.type, size: blob.size, prefix };
  }, sampleReport);

  expect(result).toMatchObject({ type: 'application/pdf', prefix: '%PDF-' });
  expect(result.size).toBeGreaterThan(1000);
  expect(externalRequests).toEqual([]);
});
