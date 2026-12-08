// @vitest-environment node

import { readFileSync } from 'node:fs';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import type { ScoreStatus } from '../shared/types';
import { parseGradebook } from './parser';

const fileName = 'test.csv';
const fixtures = new URL('../../fixtures/', import.meta.url);

function fixtureBytes(path: string): ArrayBuffer {
  return Uint8Array.from(readFileSync(new URL(path, fixtures))).buffer;
}

const { parse: expected } = JSON.parse(
  readFileSync(new URL('single-section/expected.json', fixtures), 'utf8'),
) as {
  parse: {
    studentCount: number;
    sections: string[];
    excludedTestStudent: boolean;
    assignments: { name: string; canvasId: string; pointsPossible: string }[];
    notAssignments: string[];
    essayStatusCounts: Record<ScoreStatus, number>;
  };
};

describe('parseGradebook Canvas exports', () => {
  it.each(['gradebook.csv', 'gradebook-bom.csv'])('reads %s without exposing SIS fields', file => {
    const gradebook = parseGradebook(file, fixtureBytes(`single-section/${file}`));
    expect(gradebook.students).toHaveLength(expected.studentCount);
    expect(gradebook.sections).toEqual(expected.sections);
    expect(gradebook.assignments.filter(({ kind }) => kind === 'assignment').map(({ name, canvasId, pointsPossible }) => ({
      name, canvasId, pointsPossible,
    }))).toEqual(expected.assignments);
    for (const summary of expected.notAssignments) {
      expect(gradebook.assignments.some(({ name }) => name === summary)).toBe(false);
    }
    expect(gradebook.students[0]).toStrictEqual({
      canvasId: '1100',
      displayName: 'Rivera, Maya',
      sortName: 'Rivera, Maya',
      section: expected.sections[0],
      sourceFile: file,
    });
    expect(gradebook.warnings.some(({ code, severity }) =>
      code === 'test-student-excluded' && severity === 'info',
    )).toBe(expected.excludedTestStudent);

    const essayScores = gradebook.scores.filter(({ assignmentKey }) => assignmentKey === '1001');
    const counts = { scored: 0, blank: 0, excused: 0, nonNumeric: 0 };
    for (const score of essayScores) counts[score.status]++;
    expect(counts).toEqual(expected.essayStatusCounts);
    expect(essayScores.find(({ rawText }) => rawText === '20.5')).toMatchObject({
      status: 'scored', value: '20.5',
    });
    expect(gradebook.warnings).toContainEqual({
      code: 'non-numeric-scores',
      severity: 'warning',
      params: { fileName: file, assignment: 'Essay 1', count: expected.essayStatusCounts.nonNumeric },
    });
  });

  it('finds reordered columns, skips metadata rows, and accepts a missing Section column', () => {
    const csv = new TextDecoder().decode(fixtureBytes('single-section/gradebook.csv'));
    const { data } = Papa.parse<string[]>(csv, { skipEmptyLines: true });
    const reordered = data.map(row => [row[1], row[5], row[0]]);
    reordered.splice(1, 0, ['', '', 'Manual Posting']);
    reordered.splice(3, 0, ['', '', 'Read Only']);
    const bytes = new TextEncoder().encode(Papa.unparse(reordered)).buffer;

    const gradebook = parseGradebook(fileName, bytes);
    expect(gradebook.students).toHaveLength(expected.studentCount);
    expect(gradebook.students.every(({ section }) => section === null)).toBe(true);
    expect(gradebook.sections).toEqual([]);
    expect(gradebook.assignments).toMatchObject([expected.assignments[0]]);
  });

  it('ignores a column whose Canvas ID has no assignment title', () => {
    const csv = new TextDecoder().decode(fixtureBytes('single-section/gradebook.csv'));
    const { data } = Papa.parse<string[]>(csv, { skipEmptyLines: true });
    const id = expected.assignments[0].canvasId;
    data[0][5] = `   (${id})`;
    const bytes = new TextEncoder().encode(Papa.unparse(data)).buffer;
    const gradebook = parseGradebook(fileName, bytes);
    expect(gradebook.assignments.filter(({ kind }) => kind === 'assignment').map(({ canvasId }) => canvasId)).toEqual(
      expected.assignments.slice(1).map(({ canvasId }) => canvasId),
    );
  });

  it('rejects an empty-ID row after student rows have begun', () => {
    const csv = new TextDecoder().decode(fixtureBytes('single-section/gradebook.csv'));
    const { data } = Papa.parse<string[]>(csv, { skipEmptyLines: true });
    data.push(['Read Only']);
    const bytes = new TextEncoder().encode(Papa.unparse(data)).buffer;
    expect(() => parseGradebook(fileName, bytes)).toThrow(
      expect.objectContaining({ code: 'not-a-gradebook', params: { fileName } }),
    );
  });

  it('reads only the expected assignment, category, and total columns', () => {
    const { parse } = JSON.parse(readFileSync(new URL('categories-total/expected.json', fixtures), 'utf8'));
    const gradebook = parseGradebook(fileName, fixtureBytes('categories-total/gradebook.csv'));
    expect(gradebook.students).toHaveLength(parse.students);
    expect(gradebook.assignments.map(({ key }) => key)).toEqual(parse.keys);
    expect(gradebook.assignments.map(({ name, kind }) => kind === 'total' ? 'Total' : name)).toEqual(parse.assignmentsOffered);
    expect(gradebook.assignments).toMatchObject([
      { key: '3001', kind: 'assignment', pointsPossible: '10' },
      { key: '3002', kind: 'assignment', pointsPossible: '20' },
      { key: 'category:Labs', kind: 'category', canvasId: '', pointsPossible: '100' },
      { key: 'total', kind: 'total', canvasId: '', name: 'Course total grade', pointsPossible: '100' },
    ]);
    expect(gradebook.scores.filter(({ assignmentKey }) => assignmentKey === 'total')).toMatchObject([
      { value: '95', rawText: '95', usedOverride: true },
      { value: '72.5', rawText: '72.5', usedOverride: false },
      { value: '68', usedOverride: false },
      { value: '90', usedOverride: false },
      { value: null, status: 'blank', usedOverride: false },
      { value: '70', rawText: '70', usedOverride: true },
    ]);
  });

  it.each([
    { explicitNames: [], keys: ['category:Labs', 'category:Labs#2', 'category:Labs#3'], labels: ['Labs', 'Labs (2)', 'Labs (3)'] },
    {
      explicitNames: ['Labs#2', 'Labs (3)'],
      keys: ['category:Labs', 'category:Labs#4', 'category:Labs#5', 'category:Labs#2', 'category:Labs (3)'],
      labels: ['Labs', 'Labs (4)', 'Labs (5)', 'Labs#2', 'Labs (3)'],
    },
  ])('preserves distinct scores for repeated category headers ($labels)', ({ explicitNames, keys, labels }) => {
    const csv = new TextDecoder().decode(fixtureBytes('categories-total/gradebook.csv'));
    const { data } = Papa.parse<string[]>(csv, { skipEmptyLines: true });
    data[0].push('Labs Current Score', 'Labs Current Score', ...explicitNames.map(name => `${name} Current Score`));
    data[1].push('(read only)', '(read only)', ...explicitNames.map(() => '(read only)'));
    for (const row of data.slice(2)) row.push('11', '22', ...explicitNames.map(() => '33'));

    const parsed = parseGradebook(fileName, new TextEncoder().encode(Papa.unparse(data)).buffer);
    const categories = parsed.assignments.filter(item => item.kind === 'category');
    expect(categories.map(({ key }) => key)).toEqual(keys);
    expect(categories.map(({ name }) => name)).toEqual(labels);
    expect(keys.slice(0, 3).map(key =>
      parsed.scores.find(score => score.assignmentKey === key && score.canvasId === parsed.students[0].canvasId)?.value,
    )).toEqual(['100', '11', '22']);
  });

  it('prefers every numeric override and falls back for an invalid override', () => {
    const csv = new TextDecoder().decode(fixtureBytes('categories-total/gradebook.csv'));
    const { data } = Papa.parse<string[]>(csv, { skipEmptyLines: true });
    const override = data[0].indexOf('Override Score');
    for (const row of data.slice(3)) row[override] = '0';
    const overrideGradebook = parseGradebook(fileName, new TextEncoder().encode(Papa.unparse(data)).buffer);
    const totalScores = overrideGradebook.scores.filter(({ assignmentKey }) => assignmentKey === 'total');
    expect(totalScores).toHaveLength(6);
    expect(totalScores.every(({ value, usedOverride }) => value === '0' && usedOverride === true)).toBe(true);
    data[3][override] = 'A';
    const fallback = parseGradebook(fileName, new TextEncoder().encode(Papa.unparse(data)).buffer);
    expect(fallback.scores.find(({ assignmentKey }) => assignmentKey === 'total')).toMatchObject({
      value: '80', usedOverride: false,
    });
  });
});

describe('parseGradebook input validation', () => {
  const { cases } = JSON.parse(
    readFileSync(new URL('bad/expected.json', fixtures), 'utf8'),
  ) as { cases: ({ file: string; code: string } | { generated: string; code: string })[] };

  it.each(cases)('rejects $code', testCase => {
    const maxBytes = 25 * 1024 * 1024;
    const file = 'file' in testCase ? testCase.file : fileName;
    const bytes = 'file' in testCase
      ? fixtureBytes(`bad/${file}`)
      : new ArrayBuffer(maxBytes + 1);

    expect(() => parseGradebook(file, bytes)).toThrow(
      expect.objectContaining({ code: testCase.code, params: expect.objectContaining({ fileName: file }) }),
    );
  });

  it('treats a file containing only a UTF-8 BOM as empty', () => {
    const bom = new Uint8Array([0xef, 0xbb, 0xbf]).buffer;
    expect(() => parseGradebook(fileName, bom)).toThrow(
      expect.objectContaining({ code: 'empty', params: { fileName } }),
    );
  });

  it('rejects malformed UTF-8 and UTF-16 without a BOM', () => {
    for (const octets of [[0xc3, 0x28], [0x53, 0x00, 0x74, 0x00]]) {
      expect(() => parseGradebook(fileName, new Uint8Array(octets).buffer)).toThrow(
        expect.objectContaining({ code: 'wrong-encoding', params: { fileName } }),
      );
    }
  });
});
