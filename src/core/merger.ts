import Decimal from 'decimal.js';
import type { MergeGradebooks } from '../shared/modules';
import type {
  Assignment, MergeChoices, NameMatchProposal, ParsedGradebook, PointsConflict, Score, Student,
} from '../shared/types';
import type { MergerWarning } from './codes';

interface AssignmentMember {
  assignment: Assignment;
  file: ParsedGradebook;
}

function collectByAssignment(parsed: ParsedGradebook[]): AssignmentMember[][] {
  const byId = new Map<string, AssignmentMember[]>();
  for (const file of parsed) {
    for (const assignment of file.assignments) {
      const member = { assignment, file };
      const key = assignment.kind === 'assignment' ? assignment.canvasId : assignment.key;
      const members = byId.get(key);
      if (members) members.push(member);
      else byId.set(key, [member]);
    }
  }
  return [...byId.values()];
}

function distinctPoints(members: AssignmentMember[]): PointsConflict['options'] {
  const options = new Map<string, PointsConflict['options'][number]>();
  for (const { assignment, file } of members) {
    if (assignment.pointsPossible === null) continue;
    const decimal = new Decimal(assignment.pointsPossible).toString();
    if (!options.has(decimal)) {
      options.set(decimal, { file: file.fileName, pointsPossible: assignment.pointsPossible });
    }
  }
  return [...options.values()];
}

function nameMatchCandidates(groups: AssignmentMember[][]): AssignmentMember[][][] {
  const byNameAndPoints = new Map<string, AssignmentMember[][]>();
  for (const group of groups) {
    if (group[0].assignment.kind !== 'assignment') continue;
    const points = distinctPoints(group);
    if (points.length !== 1) continue;
    const name = group[0].assignment.name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
    const key = JSON.stringify([name, new Decimal(points[0].pointsPossible).toString()]);
    const candidates = byNameAndPoints.get(key);
    if (candidates) candidates.push(group);
    else byNameAndPoints.set(key, [group]);
  }

  return [...byNameAndPoints.values()].filter(candidates => {
    if (candidates.length < 2) return false;
    const members = candidates.flat();
    // A duplicate name within a file leaves the cross-file pairing ambiguous.
    return new Set(members.map(({ file }) => file)).size === members.length;
  });
}

function selectPoints(
  assignment: Assignment,
  options: PointsConflict['options'],
  choices: MergeChoices,
  conflicts: PointsConflict[],
  warnings: MergerWarning[],
): string | null {
  if (options.length <= 1) return options[0]?.pointsPossible ?? null;
  const { key, name } = assignment;
  const chosen = options.find(option => option.pointsPossible === choices.pointsPossible[key]);
  if (chosen) return chosen.pointsPossible;

  conflicts.push({ assignmentKey: key, name, options });
  warnings.push({
    code: 'points-conflict',
    severity: 'blocking',
    params: { name, values: options.map(({ pointsPossible }) => pointsPossible).join(', ') },
  });
  return null;
}

function mergeAssignments(parsed: ParsedGradebook[], choices: MergeChoices, warnings: MergerWarning[]) {
  const groupsByAssignment = collectByAssignment(parsed);
  const candidates = nameMatchCandidates(groupsByAssignment);
  const proposals: NameMatchProposal[] = [];
  const conflicts: PointsConflict[] = [];
  const matchedFiles = new Set<ParsedGradebook>();
  const confirmed = new Map<AssignmentMember[], { key: string; members: AssignmentMember[] }>();
  for (const groups of candidates) {
    const members = groups.flat();
    for (const { file } of members) matchedFiles.add(file);
    const key = 'name:' + groups.map(group => group[0].assignment.canvasId).sort().join(',');
    const { name } = members[0].assignment;
    const [{ pointsPossible }] = distinctPoints(members);
    if (choices.confirmedMatches.includes(key)) {
      const match = { key, members };
      for (const group of groups) confirmed.set(group, match);
    } else {
      proposals.push({
        id: key, name, pointsPossible,
        members: members.flatMap(({ assignment }) => assignment.sourceColumns),
      });
      warnings.push({ code: 'name-match-proposal', severity: 'warning', params: { name, pointsPossible } });
    }
  }

  const keysByFile = new Map<ParsedGradebook, Map<string, string>>();
  for (const file of parsed) keysByFile.set(file, new Map());
  const assignments: Assignment[] = [];
  for (const group of groupsByAssignment) {
    const match = confirmed.get(group);
    if (match && match.members[0] !== group[0]) continue;
    const members = match?.members ?? group;
    const first = group[0].assignment;
    const key = match?.key ?? first.key;
    // The same total or group label can appear in unrelated course exports.
    const shared = first.kind === 'assignment' && members.some(({ file }) => file !== members[0].file);
    for (const { assignment, file } of members) {
      keysByFile.get(file)?.set(assignment.key, key);
      if (shared) matchedFiles.add(file);
    }
    assignments.push({
      ...first,
      key,
      pointsPossible: selectPoints(first, distinctPoints(members), choices, conflicts, warnings),
      sourceColumns: members.flatMap(({ assignment }) => assignment.sourceColumns),
    });
  }
  if (parsed.length > 1) {
    for (const file of parsed) {
      if (!matchedFiles.has(file)) {
        warnings.push({
          code: 'files-look-like-different-courses',
          severity: 'warning',
          params: { fileName: file.fileName },
        });
      }
    }
  }
  return { assignments, proposals, conflicts, keysByFile };
}

function mergeStudents(parsed: ParsedGradebook[], warnings: MergerWarning[]): Student[] {
  const byId = new Map<string, { student: Student; files: Set<string> }>();
  for (const file of parsed) {
    for (const student of file.students) {
      const existing = byId.get(student.canvasId);
      if (existing) existing.files.add(file.fileName);
      else byId.set(student.canvasId, { student, files: new Set([file.fileName]) });
    }
  }
  for (const { student, files } of byId.values()) {
    if (files.size < 2) continue;
    warnings.push({
      code: 'duplicate-student',
      severity: 'warning',
      params: { student: student.displayName, fileNames: [...files].join(', ') },
    });
  }
  return [...byId.values()].map(({ student }) => student);
}

export const mergeGradebooks: MergeGradebooks = (parsed, choices) => {
  const warnings: MergerWarning[] = [];
  const { assignments, proposals, conflicts, keysByFile } = mergeAssignments(parsed, choices, warnings);
  const students = mergeStudents(parsed, warnings);
  const scoresByStudent = new Map<string, Map<string, Score>>();
  for (const file of parsed) {
    for (const score of file.scores) {
      const assignmentKey = keysByFile.get(file)?.get(score.assignmentKey);
      if (assignmentKey === undefined) continue;
      let scores = scoresByStudent.get(score.canvasId);
      if (!scores) {
        scores = new Map();
        scoresByStudent.set(score.canvasId, scores);
      }
      const previous = scores.get(assignmentKey);
      if (!previous || previous.status === 'blank') {
        scores.set(assignmentKey, { ...score, assignmentKey });
      }
    }
  }

  return {
    files: parsed.map(file => ({
      fileName: file.fileName,
      sections: file.sections,
      studentCount: file.students.length,
      excludedTestStudent: file.warnings.some(({ code }) => code === 'test-student-excluded'),
    })),
    students,
    assignments,
    scores: [...scoresByStudent.values()].flatMap(scores => [...scores.values()]),
    warnings: [...parsed.flatMap(file => file.warnings), ...warnings],
    proposals,
    conflicts,
  };
};
