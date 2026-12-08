// @vitest-environment node

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Papa from 'papaparse';
import { expect, it } from 'vitest';
import { parseGradebook } from './parser';

const directory = process.env.REAL_SAMPLES_DIR;

it.skipIf(!directory)('checks gradebook structure on local Canvas exports', () => {
  if (!directory) return;
  const samples = readdirSync(directory).filter(name => /_Grades-.*\.csv$/iu.test(name));
  expect(samples.length).toBeGreaterThan(0);

  for (const sample of samples) {
    try {
      const bytes = Uint8Array.from(readFileSync(join(directory, sample))).buffer;
      const { data: [header, ...rows], errors } = Papa.parse<string[]>(new TextDecoder().decode(bytes), {
        delimiter: ',',
        skipEmptyLines: 'greedy',
      });
      const idColumn = header.indexOf('ID');
      const studentColumn = header.indexOf('Student');
      const assignmentCount = header.filter(value => /^\s*\S.*?\s*\(\d+\)\s*$/su.test(value)).length;
      const studentCount = rows.filter(row => Boolean(row[idColumn]?.trim()) &&
        row[studentColumn]?.trim() !== 'Student, Test').length;
      const parsed = parseGradebook('local-sample.csv', bytes);

      expect(errors.length).toBe(0);
      expect(idColumn >= 0 && studentColumn >= 0).toBe(true);
      expect(assignmentCount).toBeGreaterThan(0);
      expect(parsed.assignments.filter(item => item.kind === 'assignment').length).toBe(assignmentCount);
      expect(parsed.students.length).toBe(studentCount);
      expect(parsed.scores.length).toBe(studentCount * parsed.assignments.length);
    } catch {
      // Discard parser, filesystem, and assertion details from local exports.
      throw new Error('A local Canvas export failed the structure check');
    }
  }
});
