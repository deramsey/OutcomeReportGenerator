// SHARED CONTRACT. Owned by the PM. Changes go through the PM and all three developers.
// Numbers that need exact arithmetic travel as decimal STRINGS (e.g. "21.5"); only the
// calculator turns them into decimal.js values. Never use JS floats for scores or rates.

export type ScoreStatus = 'scored' | 'blank' | 'excused' | 'nonNumeric';

export interface Student {
  canvasId: string;
  displayName: string; // Canvas "Student" cell, e.g. "Lovelace, Ada"
  sortName: string; // same as displayName for Canvas exports (last name first)
  section: string | null; // from the student's own file; null if the Section column is absent
  sourceFile: string; // file name the student came from
}

export interface Assignment {
  key: string; // stable id: the Canvas ID, or a generated key for name-matched merges
  canvasId: string;
  name: string; // header text before the trailing " (id)", trimmed
  pointsPossible: string | null; // decimal string; null if Points Possible cell is blank
  sourceColumns: { file: string; header: string }[];
}

export interface Score {
  canvasId: string; // student
  assignmentKey: string;
  rawText: string;
  status: ScoreStatus;
  value: string | null; // decimal string when status === 'scored', else null
}

export type Severity = 'info' | 'warning' | 'blocking';

// Code + params only. Plain-language text lives in src/shared/messages.ts (PM-owned).
export interface AppWarning {
  code: string; // e.g. 'test-student-excluded', 'duplicate-student', 'points-conflict'
  severity: Severity;
  params: Record<string, string | number>;
}

export interface ParsedGradebook {
  fileName: string;
  sections: string[];
  students: Student[]; // Test Student already removed
  assignments: Assignment[]; // true assignment columns only, in gradebook order
  scores: Score[];
  warnings: AppWarning[];
}

export type ParseError = { code: string; params: Record<string, string | number> };
// parseGradebook throws/returns a ParseError for: not-a-gradebook, wrong-encoding, too-large, empty.

export interface FileSummary {
  fileName: string;
  sections: string[];
  studentCount: number;
  excludedTestStudent: boolean;
}

export interface NameMatchProposal {
  id: string;
  name: string;
  pointsPossible: string | null;
  members: { file: string; header: string }[];
}

export interface PointsConflict {
  assignmentKey: string;
  name: string;
  options: { file: string; pointsPossible: string }[];
}

export interface MergeChoices {
  confirmedMatches: string[]; // NameMatchProposal ids the user accepted
  pointsPossible: Record<string, string>; // assignmentKey -> chosen value
}

export interface MergedClass {
  files: FileSummary[];
  students: Student[];
  assignments: Assignment[]; // in gradebook order of the first file
  scores: Score[];
  warnings: AppWarning[];
  proposals: NameMatchProposal[]; // awaiting confirm or split
  conflicts: PointsConflict[]; // blocking until resolved
}

export type TargetMode = 'points' | 'percent';
export type BlankPolicy = 'exclude' | 'zero';

export interface HeaderFields {
  course?: string;
  term?: string;
  outcome?: string;
  instructor?: string;
  notes?: string;
}

export interface ReportOptions {
  assignmentKey: string;
  targetMode: TargetMode;
  targetValue: string; // decimal string, in the unit given by targetMode
  targetRate: string; // decimal string 0-100, default "70"
  anonymize: boolean; // default true
  blankPolicy: BlankPolicy; // default 'exclude'
  headerFields: HeaderFields;
}

export interface ReportRow {
  label: string; // "Student 1".. when anonymized, else displayName
  section: string | null;
  score: string; // display string
  percent: string; // display string, one decimal, e.g. "73.3%"
  met: boolean;
}

// Everything the preview and the PDF show. Both render from this object ONLY, so they cannot disagree.
export interface Report {
  title: string; // assignment name exactly as in Canvas, no trailing ID
  headerFields: HeaderFields;
  pointsPossible: string;
  targetScorePoints: string;
  targetScorePercent: string; // display, e.g. "70"
  targetScoreText: string; // "Target score: 21 of 30 points (70%)"
  counted: number;
  met: number;
  excused: number;
  blank: number;
  nonNumeric: number;
  successRateDisplay: string; // one decimal, e.g. "78.4"
  successRateText: string; // "78.4% (29 of 37 students)"
  targetRate: string;
  targetMet: boolean; // decided on the UNROUNDED rate
  resultText: string; // "Target met: 78.4% vs target 70% (+8.4 points)"
  countingRulesText: string;
  showSection: boolean;
  anonymized: boolean;
  rows: ReportRow[]; // anonymized: sorted by score high-to-low, ties in gradebook order; named: by last name
  sourceFiles: string[];
  generatedDate: string; // ISO yyyy-mm-dd
  fileName: string; // assignment title + date only, never a student name
}

export type CalcError = { code: 'no-counted-students' | 'bad-target' | 'unknown-assignment' | 'no-points-possible'; params: Record<string, string | number> };
