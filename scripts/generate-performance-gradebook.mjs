import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import Papa from 'papaparse';

export const gradebookName = 'synthetic-performance-500.csv';
export const privacyMarker = 'OUTCOME_SYNTHETIC_PRIVACY_CANARY';

export function generatePerformanceGradebook() {
  const additionalAssignments = Array.from({ length: 38 }, (_, index) =>
    `Synthetic Assignment ${index + 3} (${90003 + index})`);
  const summaries = [
    'Labs Current Score', 'Labs Final Score', 'Labs Current Grade', 'Labs Final Grade',
    'Projects Current Score', 'Projects Final Score', 'Projects Current Grade', 'Projects Final Grade',
    'Current Score', 'Final Score', 'Current Grade', 'Final Grade',
  ];
  const header = [
    'Student', 'ID', 'SIS User ID', 'SIS Login ID', 'Section',
    'Synthetic Preview (90001)', 'Synthetic PDF (90002)', ...additionalAssignments, ...summaries,
  ];
  const emptySummaries = summaries.map(() => '');
  const rows = [
    header,
    ['    Points Possible', '', '', '', '', 100, 100, ...additionalAssignments.map(() => 100), ...emptySummaries],
    ['Student, Test', '99000', '', '', '', ...header.slice(5).map(() => '')],
  ];
  for (let index = 1; index <= 500; index++) {
    const score = index % 2 === 0 ? 80 : 60;
    rows.push([
      `Synthetic Student ${index}, Example`, 99000 + index, `SYN-${index}`,
      `${privacyMarker}_${index}`, `Synthetic Section ${(index - 1) % 5 + 1}`,
      score, index <= 300 ? score : '',
      ...additionalAssignments.map((_, column) => {
        const value = (index + column * 17) % 101;
        if (value === 0) return '';
        if (value === 1) return 'EX';
        if (value === 2) return 'complete';
        return value;
      }),
      ...emptySummaries,
    ]);
  }
  return Papa.unparse(rows);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = await mkdtemp(join(tmpdir(), 'outcome-performance-'));
  const path = join(directory, gradebookName);
  await writeFile(path, generatePerformanceGradebook(), 'utf8');
  process.stdout.write(`${path}\n`);
}
