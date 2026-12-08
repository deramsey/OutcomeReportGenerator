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

// 'assignment' = a real Canvas assignment column "Name (id)".
// 'category' = an assignment-group column "<Group> Current Score" (percent 0-100, pointsPossible "100"), key "category:<Group>".
// 'total' = the course total, key "total". Per student the parser uses "Override Score" when it is a number,
//   otherwise "Current Score". It is a percent, pointsPossible "100". Score.rawText for it is the value used.
//   Score.usedOverride (below) says which one was used.
// Categories and the total match across files by their names (no ID), with no user confirmation needed.
export type AssignmentKind = 'assignment' | 'category' | 'total';

export interface Assignment {
  key: string; // stable id: the Canvas ID, or a generated key for name-matched merges
  kind: AssignmentKind;
  canvasId: string; // '' for category and total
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
  usedOverride?: boolean; // total only: true when this value came from Override Score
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
  // Score source. useTotal true: ignore assignmentKeys and report the course total (override score if present).
  // useTotal false: assignmentKeys has 1+ keys of any kind (assignment or category). 2+ keys = per-student average.
  useTotal: boolean; // default false
  assignmentKeys: string[];
  targetEnabled: boolean; // default true. false = no target score, no success rate, no met/not-met; just scores + class stats
  targetMode: TargetMode;
  targetValue: string; // decimal string, in the unit given by targetMode (ignored when targetEnabled is false)
  targetRate: string; // decimal string 0-100, default "70" (ignored when targetEnabled is false)
  anonymize: boolean; // default FALSE: names are shown unless the user turns anonymize on
  blankPolicy: BlankPolicy; // default 'exclude'
  headerFields: HeaderFields;
}

export interface ReportRow {
  label: string; // "Student 1".. when anonymized, else displayName
  section: string | null;
  score: string; // display string
  percent: string; // display string, one decimal, e.g. "73.3%"
  met: boolean | null; // null when the target is off
  usedOverride?: boolean; // total only
}

// Everything the preview and the PDF show. Both render from this object ONLY, so they cannot disagree.
//
// AVERAGING RULES (2+ selected items): each student's score is the mean of that student's PERCENTS
// (score / pointsPossible) over the selected items they have usable scores for. Excused and non-numeric items are
// skipped. A blank item is skipped under blankPolicy 'exclude' and counts as 0% under 'zero'. A student with no usable
// item is not counted (and is tallied as blank/excused/nonNumeric, in that priority). Basis: if every selected item has
// the same points possible, scores are in those points; otherwise the basis is 100 (percent) and targetMode 'points'
// is treated as 'percent' of 100. Compare against the target without rounding (compare sum >= target * n; do not divide first).
// A category or total item has basis 100 already.
export interface ReportComponent {
  name: string;
  kind: AssignmentKind;
  pointsPossible: string;
}

export interface Report {
  title: string; // 1 item: its name exactly as in Canvas, no trailing ID. 2+ items: "Average of <n> items". total: "Course total grade"
  scoreSource: 'single' | 'average' | 'total';
  components: ReportComponent[]; // the selected items; [] never; total = one entry of kind 'total'
  overridesUsed: number; // total only: counted students whose Override Score was used; else 0
  pointsBasis: string; // the points the scores are out of (equals pointsPossible)
  targetEnabled: boolean;
  classStats: { mean: string; median: string; high: string; low: string }; // display strings in score units, one decimal; always present
  headerFields: HeaderFields;
  pointsPossible: string;
  // When targetEnabled is false: targetScorePoints, targetScorePercent, targetScoreText, successRateText, successRateDisplay
  // and targetRate are '' , met is 0, and every row.met is null. The UI and PDF omit those parts and the success-rate bar.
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
  targetMet: boolean | null; // decided on the UNROUNDED rate; null when targetEnabled is false
  resultText: string; // "Target met: 78.4% vs target 70% (+8.4 points)". Target off: "Class average: 78.4% (n students)"
  countingRulesText: string;
  showSection: boolean;
  anonymized: boolean;
  rows: ReportRow[]; // anonymized: sorted by score high-to-low, ties in gradebook order; named: by last name
  sourceFiles: string[];
  generatedDate: string; // ISO yyyy-mm-dd
  fileName: string; // assignment title + date only, never a student name
}

export type CalcError = { code: 'no-counted-students' | 'bad-target' | 'unknown-assignment' | 'no-points-possible'; params: Record<string, string | number> };
