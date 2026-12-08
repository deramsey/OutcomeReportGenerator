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
    expect(gradebook.assignments.map(({ name, canvasId, pointsPossible }) => ({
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
    expect(gradebook.assignments.map(({ canvasId }) => canvasId)).toEqual(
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
