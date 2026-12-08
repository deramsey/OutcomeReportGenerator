// @vitest-environment node

import { describe, expect, it } from 'vitest';
import type { MergeChoices } from '../shared/types';
import { parseFixture, readExpected } from './fixture-helpers';
import { mergeGradebooks } from './merger';

const noChoices: MergeChoices = { confirmedMatches: [], pointsPossible: {} };

describe('mergeGradebooks', () => {
  it('combines matching Canvas IDs and preserves assignment and section order', () => {
    const dir = 'three-sections-matching-ids';
    const { merged: expected } = readExpected<{
      merged: { studentCount: number; sections: string[]; sectionStudentCounts: Record<string, number> };
    }>(dir);
    const files = ['section-A.csv', 'section-B.csv', 'section-C.csv'].map(file => parseFixture(dir, file));
    const merged = mergeGradebooks(files, noChoices);

    expect(merged.students).toHaveLength(expected.studentCount);
    expect(merged.files.flatMap(file => file.sections)).toEqual(expected.sections);
    for (const [section, count] of Object.entries(expected.sectionStudentCounts)) {
      expect(merged.students.filter(student => student.section === section)).toHaveLength(count);
    }
    expect(merged.files.every(file => file.excludedTestStudent)).toBe(true);
    expect(merged.assignments.map(({ key }) => key)).toEqual(files[0].assignments.map(({ key }) => key));
    expect(merged.assignments.every(({ sourceColumns }) => sourceColumns.length === 3)).toBe(true);
    expect(merged.proposals).toEqual([]);
    expect(merged.conflicts).toEqual([]);
  });

  it('proposes equal-point name matches and blocks unresolved points conflicts', () => {
    const dir = 'two-shells-mismatched-ids';
    const { merged: expected } = readExpected<{
      merged: {
        studentCount: number;
        proposals: { name: string; pointsPossible: string }[];
        conflicts: { name: string; options: string[] }[];
      };
    }>(dir);
    const files = ['shell-1.csv', 'shell-2.csv'].map(file => parseFixture(dir, file));
    const merged = mergeGradebooks(files, noChoices);
    const [proposal] = merged.proposals;
    const [conflict] = merged.conflicts;

    expect(merged.students).toHaveLength(expected.studentCount);
    expect(merged.proposals).toMatchObject(expected.proposals);
    expect(merged.conflicts.map(({ name, options }) => ({
      name, options: options.map(({ pointsPossible }) => pointsPossible),
    }))).toEqual(expected.conflicts);
    expect(merged.assignments.filter(({ name }) => name === 'Reflection')).toHaveLength(2);
    expect(merged.assignments.filter(({ name }) => name === proposal.name)).toHaveLength(2);
    expect(merged.warnings).toContainEqual(expect.objectContaining({ code: 'points-conflict', severity: 'blocking' }));
    expect(mergeGradebooks(files, { ...noChoices, pointsPossible: { [conflict.assignmentKey]: '99' } }).conflicts)
      .toEqual(merged.conflicts);

    const confirmed = mergeGradebooks(files, {
      confirmedMatches: [proposal.id],
      pointsPossible: { [conflict.assignmentKey]: '25' },
    });
    expect(confirmed.proposals).toEqual([]);
    expect(confirmed.conflicts).toEqual([]);
    expect(confirmed.warnings.some(({ severity }) => severity === 'blocking')).toBe(false);
    expect(confirmed.assignments.find(({ key }) => key === conflict.assignmentKey)?.pointsPossible).toBe('25');
    expect(confirmed.assignments.filter(({ name }) => name === proposal.name)).toHaveLength(1);
    expect(confirmed.scores.filter(({ assignmentKey }) => assignmentKey === proposal.id)).toHaveLength(expected.studentCount);
  });

  it('uses normalized names and equal decimal values even when formatting differs', () => {
    const dir = 'two-shells-mismatched-ids';
    const files = ['shell-1.csv', 'shell-2.csv'].map(file => parseFixture(dir, file));
    const secondMidterm = files[1].assignments.find(({ name }) => name === 'Midterm Project');
    if (!secondMidterm) throw new Error('Synthetic fixture is missing Midterm Project');
    secondMidterm.name = '  MIDTERM   PROJECT ';
    secondMidterm.pointsPossible = '100.00';
    const merged = mergeGradebooks(files, noChoices);
    expect(merged.proposals).toMatchObject([{ name: 'Midterm Project', pointsPossible: '100' }]);
  });

  it('deduplicates by student ID and keeps the first non-blank score per assignment', () => {
    const dir = 'duplicate-student';
    const { merged: expected } = readExpected<{
      merged: { studentCount: number; duplicateWarnings: number };
    }>(dir);
    const files = ['file-1.csv', 'file-2.csv'].map(file => parseFixture(dir, file));
    const merged = mergeGradebooks(files, noChoices);

    expect(merged.students).toHaveLength(expected.studentCount);
    expect(merged.warnings.filter(({ code }) => code === 'duplicate-student')).toHaveLength(expected.duplicateWarnings);
    const quiz = merged.assignments.find(({ name }) => name === 'Quiz 1');
    const duplicates = files[0].students.filter(
      ({ canvasId }) => files[1].students.some(student => student.canvasId === canvasId),
    );
    const duplicateScores = duplicates.map(student => {
      expect(merged.students.find(({ canvasId }) => canvasId === student.canvasId)).toEqual(student);
      return merged.scores.find(({ canvasId, assignmentKey }) =>
        canvasId === student.canvasId && assignmentKey === quiz?.key,
      )?.value;
    });
    expect(duplicateScores).toEqual(['9', '8']);
  });

  it('warns about unrelated exports and leaves their assignments separate', () => {
    const files = [
      parseFixture('single-section', 'gradebook.csv'),
      parseFixture('three-sections-matching-ids', 'section-A.csv'),
    ];
    const merged = mergeGradebooks(files, noChoices);
    expect(merged.warnings.filter(({ code }) => code === 'files-look-like-different-courses'))
      .toEqual(files.map(({ fileName }) => ({
        code: 'files-look-like-different-courses', severity: 'warning', params: { fileName },
      })));
    const assignments = files.flatMap(file => file.assignments.filter(item => item.kind === 'assignment'));
    expect(merged.assignments.filter(item => item.kind === 'assignment')).toHaveLength(assignments.length);
  });

  it('names only the isolated file when other uploads share assignments', () => {
    const unrelated = parseFixture('single-section', 'gradebook.csv');
    const files = ['section-A.csv', 'section-B.csv'].map(file =>
      parseFixture('three-sections-matching-ids', file));
    const merged = mergeGradebooks([files[0], unrelated, files[1]], noChoices);
    expect(merged.warnings.filter(({ code }) => code === 'files-look-like-different-courses'))
      .toEqual([{
        code: 'files-look-like-different-courses', severity: 'warning', params: { fileName: unrelated.fileName },
      }]);
  });

  it('recognizes pending name matches without warning that the files are unrelated', () => {
    const files = ['shell-1.csv', 'shell-2.csv'].map(file => parseFixture('two-shells-mismatched-ids', file));
    for (const file of files) {
      file.assignments = file.assignments.filter(({ name }) => name === 'Midterm Project');
    }
    const pending = mergeGradebooks(files, noChoices);
    expect(pending.proposals).toHaveLength(1);
    expect(pending.warnings.some(({ code }) => code === 'files-look-like-different-courses')).toBe(false);
    const unrelated = parseFixture('single-section', 'gradebook.csv');
    const mixed = mergeGradebooks([...files, unrelated], noChoices);
    expect(mixed.warnings.filter(({ code }) => code === 'files-look-like-different-courses')
      .map(({ params }) => params.fileName)).toEqual([unrelated.fileName]);

    const confirmed = mergeGradebooks(files, { ...noChoices, confirmedMatches: [pending.proposals[0].id] });
    expect(confirmed.warnings.some(({ code }) => code === 'files-look-like-different-courses')).toBe(false);
    expect(confirmed.assignments).toHaveLength(1);
  });

  it('merges category and total keys across sections and leaves absent category cells absent', () => {
    const sectionA = parseFixture('categories-total', 'gradebook.csv');
    const sectionB = structuredClone(sectionA);
    sectionB.fileName = 'section-b.csv';
    sectionA.students = sectionA.students.slice(0, 3);
    sectionB.students = sectionB.students.slice(3).map(student => ({ ...student, section: 'SYN-H', sourceFile: sectionB.fileName }));
    sectionB.sections = ['SYN-H'];
    for (const section of [sectionA, sectionB]) {
      section.scores = section.scores.filter(score => section.students.some(student => student.canvasId === score.canvasId));
      section.assignments = section.assignments.map(item => ({
        ...item, sourceColumns: item.sourceColumns.map(column => ({ ...column, file: section.fileName })),
      }));
    }
    const both = mergeGradebooks([sectionA, sectionB], noChoices);
    expect(both.proposals).toEqual([]);
    expect(both.assignments.filter(item => item.kind === 'category')).toMatchObject([
      { key: 'category:Labs', sourceColumns: [{ file: sectionA.fileName }, { file: sectionB.fileName }] },
    ]);
    expect(both.assignments.filter(item => item.kind === 'total')).toHaveLength(1);
    expect(both.scores.filter(score => score.assignmentKey === 'category:Labs')).toHaveLength(6);
    expect(both.scores.filter(score => score.assignmentKey === 'total' && score.usedOverride)).toHaveLength(2);

    sectionB.assignments = sectionB.assignments.filter(item => item.kind !== 'category');
    sectionB.scores = sectionB.scores.filter(score => score.assignmentKey !== 'category:Labs');
    const missing = mergeGradebooks([sectionA, sectionB], noChoices);
    expect(missing.students).toHaveLength(6);
    expect(missing.scores.filter(score => score.assignmentKey === 'category:Labs')).toHaveLength(3);
  });
});
