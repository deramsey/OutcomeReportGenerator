import { describe, expect, it } from 'vitest';
import notMetReport from '../../fixtures/report-sample-not-met.json';
import namedSectionsReport from '../../fixtures/report-sample-named-sections.json';
import sampleReport from '../../fixtures/report-sample.json';
import type { Report } from '../shared/types';
import { renderPdf } from './renderer';

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('The rendered PDF could not be read as an ArrayBuffer.'));
      }
    });
    reader.addEventListener('error', () => reject(reader.error));
    reader.readAsArrayBuffer(blob);
  });
}

type LegacySampleReport = Omit<Report, 'scoreSource' | 'components' | 'overridesUsed' | 'pointsBasis' | 'targetEnabled' | 'classStats'>;

function completeSampleReport(report: LegacySampleReport): Report {
  return {
    ...report,
    scoreSource: 'single',
    components: [{ name: report.title, kind: 'assignment', pointsPossible: report.pointsPossible }],
    overridesUsed: 0,
    pointsBasis: report.pointsPossible,
    targetEnabled: true,
    classStats: { mean: '', median: '', high: '', low: '' },
  };
}

describe('PDF renderer', () => {
  it.each([
    ['anonymized report', completeSampleReport(sampleReport)],
    ['named report with sections', completeSampleReport(namedSectionsReport)],
    ['report where the target is not met', completeSampleReport(notMetReport)],
  ])('renders a valid PDF for a %s', async (_name, report) => {
    const blob = await renderPdf(report);
    const bytes = new Uint8Array(await readBlob(blob));

    expect(blob.type).toBe('application/pdf');
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
