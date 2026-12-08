import Papa from 'papaparse';
import type { ParseGradebook } from '../shared/modules';
import { message } from '../shared/messages';
import type { Assignment, Score, Student } from '../shared/types';
import type { ParseFailure, ParserWarning } from './codes';
import { decimalLiteral } from './decimal-literal';
import { maxGradebookBytes } from './parser-limits';

const assignmentSuffix = /\s*\((\d+)\)$/u;
const categoryHeader = /^(.+?)\s+Current Score$/su;
const studentNamePattern = /^[^,]+,\s*\S/u;

function categoryName(label: string): string | undefined {
  const name = categoryHeader.exec(label)?.[1].trim();
  return name && !/(?:^|\s)Unposted$/u.test(name) ? name : undefined;
}

function fail(error: ParseFailure): never {
  throw error;
}

function decode(fileName: string, bytes: ArrayBuffer): string {
  if (bytes.byteLength > maxGradebookBytes) {
    fail({ code: 'too-large', params: { fileName, maxBytes: maxGradebookBytes } });
  }

  let csv: string;
  try {
    // The UTF-8 decoder consumes a leading BOM and rejects malformed byte sequences.
    csv = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    fail({ code: 'wrong-encoding', params: { fileName } });
  }
  // Also catch UTF-16 and UTF-32 exports that have no BOM.
  if (csv.includes('\0')) {
    fail({ code: 'wrong-encoding', params: { fileName } });
  }
  if (!csv.trim()) {
    fail({ code: 'empty', params: { fileName } });
  }
  return csv;
}

function readScore(canvasId: string, assignmentKey: string, rawText: string): Score {
  const value = rawText.trim();
  const score = { canvasId, assignmentKey, rawText };
  if (!value) return { ...score, status: 'blank', value: null };
  if (value === 'EX') return { ...score, status: 'excused', value: null };
  if (decimalLiteral.test(value)) return { ...score, status: 'scored', value };
  return { ...score, status: 'nonNumeric', value: null };
}

export const parseGradebook: ParseGradebook = (fileName, bytes) => {
  const csv = decode(fileName, bytes);
  const { data: [headers, ...rows], errors } = Papa.parse<string[]>(csv, {
    delimiter: ',',
    skipEmptyLines: 'greedy',
  });
  if (!headers || errors.length) {
    fail({ code: 'not-a-gradebook', params: { fileName } });
  }

  const identity = headers.map(header => header.trim());
  const studentColumn = identity.indexOf('Student');
  const idColumn = identity.indexOf('ID');
  const sectionColumn = identity.indexOf('Section');
  if (studentColumn < 0 || idColumn < 0) {
    fail({ code: 'not-a-gradebook', params: { fileName } });
  }
  const pointsRow = rows.find(
    row => !row[idColumn]?.trim() && row[studentColumn]?.trim() === 'Points Possible',
  );
  if (!pointsRow) {
    fail({ code: 'not-a-gradebook', params: { fileName } });
  }

  const assignmentKeys = new Set<string>();
  const categoryNames = identity.map(categoryName);
  const originalCategoryNames = new Set(categoryNames);
  const categoryNumbers = new Map<string, number>();
  const columns: { index: number; assignment: Assignment; nonNumeric: number }[] = [];
  for (const [index, header] of headers.entries()) {
    const label = identity[index];
    const match = assignmentSuffix.exec(label);
    const originalName = match
      ? label.slice(0, match.index).trim()
      : categoryNames[index];
    if (!originalName) continue;
    const canvasId = match?.[1] ?? '';
    let name = originalName;
    let key = canvasId;
    if (!match) {
      let number = (categoryNumbers.get(originalName) ?? 0) + 1;
      // Keep the original key and label available to any explicitly named group.
      while (number > 1 && (originalCategoryNames.has(`${originalName}#${number}`) ||
          originalCategoryNames.has(`${originalName} (${number})`))) number++;
      categoryNumbers.set(originalName, number);
      key = `category:${originalName}${number === 1 ? '' : `#${number}`}`;
      if (number > 1) name = `${originalName} (${number})`;
    }
    const kind = match ? 'assignment' : 'category';
    const points = match ? pointsRow[index]?.trim() || null : '100';
    if (assignmentKeys.has(key) || (points !== null && !decimalLiteral.test(points))) {
      fail({ code: 'not-a-gradebook', params: { fileName } });
    }
    assignmentKeys.add(key);
    columns.push({
      index,
      assignment: {
        key,
        kind,
        canvasId,
        name,
        pointsPossible: points,
        sourceColumns: [{ file: fileName, header }],
      },
      nonNumeric: 0,
    });
  }

  const currentColumn = identity.indexOf('Current Score');
  const overrideColumn = identity.indexOf('Override Score');
  if (currentColumn >= 0 || overrideColumn >= 0) {
    columns.push({
      index: currentColumn,
      assignment: {
        key: 'total',
        kind: 'total',
        canvasId: '',
        name: message('report-course-total'),
        pointsPossible: '100',
        sourceColumns: [currentColumn, overrideColumn]
          .filter(index => index >= 0)
          .map(index => ({ file: fileName, header: headers[index] })),
      },
      nonNumeric: 0,
    });
  }

  const students: Student[] = [];
  const scores: Score[] = [];
  const warnings: ParserWarning[] = [];
  const sections = new Set<string>();
  let excludedTestStudent = false;
  let inMetadata = true;
  for (const row of rows) {
    const canvasId = row[idColumn]?.trim();
    const displayName = row[studentColumn]?.trim() ?? '';
    if (inMetadata && !canvasId && !studentNamePattern.test(displayName)) continue;
    inMetadata = false;
    if (displayName === 'Student, Test') {
      excludedTestStudent = true;
      continue;
    }
    if (!canvasId || !displayName || row.length !== headers.length) {
      fail({ code: 'not-a-gradebook', params: { fileName } });
    }

    const section = row[sectionColumn]?.trim() || null;
    if (section !== null) sections.add(section);
    students.push({ canvasId, displayName, sortName: displayName, section, sourceFile: fileName });
    for (const column of columns) {
      const override = column.assignment.kind === 'total' ? row[overrideColumn]?.trim() : undefined;
      const usesOverride = override !== undefined && decimalLiteral.test(override);
      const rawText = usesOverride ? row[overrideColumn] : row[column.index] ?? '';
      const score = readScore(canvasId, column.assignment.key, rawText);
      if (column.assignment.kind === 'total') score.usedOverride = usesOverride;
      if (score.status === 'nonNumeric') column.nonNumeric++;
      scores.push(score);
    }
  }

  if (excludedTestStudent) {
    warnings.push({ code: 'test-student-excluded', severity: 'info', params: { fileName } });
  }
  for (const { assignment, nonNumeric } of columns) {
    if (nonNumeric > 0) {
      warnings.push({
        code: 'non-numeric-scores',
        severity: 'warning',
        params: { fileName, assignment: assignment.name, count: nonNumeric },
      });
    }
  }

  return {
    fileName,
    sections: [...sections],
    students,
    assignments: columns.map(({ assignment }) => assignment),
    scores,
    warnings,
  };
};
