// PM-OWNED. Every sentence the user sees comes from here (FR-13: say what happened and what to do next).
// Core code emits { code, params } only. UI calls message(code, params) and reads strings from `ui`.
// To change wording, ask the PM. Param names below are the contract with src/core/codes.ts.

type P = Record<string, string | number>;
const s = (v: string | number | undefined) => String(v ?? '');
const plural = (n: number | string, one: string, many: string) => (Number(n) === 1 ? one : many);
const mb = (bytes: string | number | undefined) => `${Math.round(Number(bytes ?? 0) / (1024 * 1024))} MB`;

const catalog: Record<string, (p: P) => string> = {
  // ---- file rejections (ParseError) ----
  'empty': (p) => `"${s(p.fileName)}" is empty. Export the gradebook again from Canvas (Grades, then Export, then Export Entire Gradebook) and choose the new file.`,
  'wrong-encoding': (p) => `"${s(p.fileName)}" is not saved as UTF-8 text, so names and symbols could be read wrongly. Export the gradebook again from Canvas without opening and re-saving it in a spreadsheet program.`,
  'not-a-gradebook': (p) => `"${s(p.fileName)}" does not look like a Canvas gradebook export. Use Grades, then Export, then Export Entire Gradebook in Canvas, and choose that file without editing it.`,
  'too-large': (p) => `"${s(p.fileName)}" is larger than ${mb(p.maxBytes)}. Export one section at a time, or remove columns you do not need in Canvas before exporting.`,
  'too-many-files': (p) => `You can add up to ${s(p.max)} files at once. Remove a file, then add the new one.`,
  'not-a-csv': (p) => `"${s(p.fileName)}" is not a .csv file. Choose the file Canvas exported, which ends in .csv.`,
  'duplicate-file': (p) => `"${s(p.fileName)}" is already added. Choose a different file, or remove the first one.`,

  // ---- warnings from parsing and merging ----
  'test-student-excluded': (p) => `The Canvas "Test Student" in "${s(p.fileName)}" was left out of the class. No action needed.`,
  'non-numeric-scores': (p) => `${s(p.count)} ${plural(p.count, 'score', 'scores')} in "${s(p.assignment)}" ${plural(p.count, 'is', 'are')} text instead of a number (for example "complete"), so ${plural(p.count, 'it was', 'they were')} not counted. If this assignment is pass/fail, it cannot be scored here; use a points-based version.`,
  'duplicate-student': (p) => `${s(p.student)} appears in more than one file (${s(p.fileNames)}). They are counted once, using the first score that is not blank. Check that you added the right files.`,
  'files-look-like-different-courses': (p) => `"${s(p.fileName)}" has no assignments in common with the other files, so it looks like a different course. Remove it if it does not belong, or continue if you are sure.`,
  'name-match-proposal': (p) => `"${s(p.name)}" appears in different sections with different Canvas IDs but the same points (${s(p.pointsPossible)}). Confirm that these are the same assignment, or keep them separate.`,
  'points-conflict': (p) => `"${s(p.name)}" has different points possible in different files (${s(p.values)}). Choose which value to use before you continue.`,

  // ---- calculation errors and target warnings ----
  'no-counted-students': () => 'No students have a score that can be counted for this assignment, so there is nothing to report. Choose a different assignment, or switch blanks to count as 0 if that is what you intend.',
  'bad-target': () => 'Enter the target as a number, for example 21 or 70. Then the preview will update.',
  'no-points-possible': (p) => `"${s(p.assignment)}" has no points possible in Canvas (zero or blank), so scores cannot be shown as percents. Give the assignment a points value in Canvas and export again, or choose a different assignment.`,
  'unknown-assignment': () => 'That assignment could not be found. Go back and choose an assignment again.',
  'target-below-zero': () => 'The target score is below 0. That is allowed, but check that it is what you meant.',
  'target-above-possible': (p) => `The target score is above the points possible (${s(p.pointsPossible)}). That is allowed for extra credit, but check that it is what you meant.`,
  'rate-out-of-range': () => 'The target success rate must be between 0 and 100.',
  'report-course-total': () => 'Course total grade',
  'report-average-title': p => `Average of ${s(p.count)} items`,
  'report-class-average': p => `Class average: ${s(p.percent)}% (${s(p.count)} ${plural(p.count ?? 0, 'student', 'students')})`,
  'report-counting-exclude': p => `Blank scores are not counted. Left out: ${s(p.excused)} excused, ${s(p.blank)} blank, ${s(p.nonNumeric)} non-numeric.`,
  'report-counting-zero': p => `Blank scores are counted as 0 (${s(p.blank)} blank). Left out: ${s(p.excused)} excused, ${s(p.nonNumeric)} non-numeric.`,
  'report-average-counting-exclude': p => `Blank scores are left out of each student’s average. Students with no usable scores: ${s(p.excused)} excused, ${s(p.blank)} blank, ${s(p.nonNumeric)} non-numeric.`,
  'report-average-counting-zero': p => `Blank scores count as 0 in each student’s average. Students with no usable scores: ${s(p.excused)} excused, ${s(p.blank)} blank, ${s(p.nonNumeric)} non-numeric.`,

  // ---- general ----
  'unexpected': () => 'Something went wrong while reading this file. Nothing was uploaded anywhere. Try the file again, or start over.',
  'session-expired': () => 'Your session ended after 30 minutes without activity, and your data was cleared. Add your files again to continue.',
};

export function message(code: string, params: P = {}): string {
  const f = catalog[code];
  return f ? f(params) : catalog.unexpected(params);
}

export const knownCodes = Object.keys(catalog);

// ---- screen text (UI imports `ui`; no sentences hard-coded in components) ----
export const ui = {
  appName: 'Assignment Target Success Report',
  tagline: 'Turn a Canvas gradebook into a one-page outcome report. Your files stay in this browser and are never uploaded.',
  privacyNote: 'Student data stays on your computer. Nothing is sent anywhere or saved, and it is cleared when you start over or close this tab.',
  help: 'Quick start guide',
  helpOpensNewTab: '(opens in a new tab)',
  startOver: 'Start over',
  startOverConfirm: 'Clear everything and start over?',
  steps: { upload: 'Upload', assignment: 'Choose assignment', targets: 'Set targets', preview: 'Preview and download' },
  stepLabel: (n: number, total: number, name: string) => `Step ${n} of ${total}: ${name}`,
  back: 'Back',
  next: 'Next',

  upload: {
    heading: 'Upload your Canvas gradebook',
    help: 'In Canvas, open Grades, then Export, then Export Entire Gradebook. Add that .csv file here. If your course has several sections, add one file per section (up to 10).',
    dropPrompt: 'Drag gradebook files here, or',
    chooseButton: 'Choose files',
    dropActive: 'Drop the files to add them',
    listHeading: 'Files added',
    fileSummary: (sections: string, students: number) => `${sections} · ${students} ${plural(students, 'student', 'students')}`,
    remove: (name: string) => `Remove ${name}`,
    added: (name: string) => `Added ${name}`,
    removed: (name: string) => `Removed ${name}`,
    reading: 'Reading files…',
    warningsHeading: 'Please review before continuing',
    blockedUntilResolved: 'Resolve the items above to continue.',
    confirmMatch: 'Same assignment',
    keepSeparate: 'Keep separate',
    pickPoints: (name: string) => `Points possible to use for ${name}`,
  },

  assignment: {
    heading: 'Choose an assignment',
    help: 'Pick the one assignment this report is about.',
    searchLabel: 'Search assignments',
    searchPlaceholder: 'Type part of a name',
    columns: { name: 'Assignment', points: 'Points possible', scored: 'Students with a score' },
    noResults: 'No assignments match your search. Clear the search to see them all.',
    results: (n: number) => `${n} ${plural(n, 'assignment', 'assignments')} shown`,
    select: (name: string) => `Choose ${name}`,
  },

  targets: {
    heading: 'Set your targets',
    targetScore: 'Target score',
    targetScoreHelp: 'A student meets the target by scoring at least this much.',
    unitPoints: 'Points',
    unitPercent: 'Percent',
    equivalentPoints: (v: string) => `Same as ${v} points`,
    equivalentPercent: (v: string) => `Same as ${v}% of the points possible`,
    targetRate: 'Target success rate (%)',
    targetRateHelp: 'The class meets the goal when at least this percent of students meet the target score.',
    anonymize: 'Replace student names with "Student 1", "Student 2", and so on',
    anonymizeHelp: 'On by default. Turn it off only if the report will stay private.',
    blanks: 'Blank scores',
    blanksExclude: 'Leave blank scores out of the count',
    blanksZero: 'Count blank scores as 0',
    blanksHelp: 'Excused scores are always left out.',
    optionalHeading: 'Report heading (optional)',
    optionalHelp: 'Anything you fill in is printed at the top of the report.',
    fields: { course: 'Course', term: 'Term', outcome: 'Outcome or SLO', instructor: 'Instructor', notes: 'Notes' },
  },

  aria: {
    skipToMain: 'Skip to main content',
    stepsNav: 'Steps',
    privacyBadge: 'Runs locally in your browser',
    clearSearch: 'Clear search',
    noSection: 'No section',
    testStudentExcluded: 'Test Student excluded',
    remove: 'Remove',
    change: 'Change',
    selected: 'Selected',
    pointsShort: 'pts',
    percentShort: '%',
    targetScoreUnitGroup: 'Target score unit',
    targetMarker: (rate: string) => `Target ${rate}%`,
    targetMet: 'Target met',
    targetNotMet: 'Target not met',
    showAllRows: (total: number) => `Show all ${total} rows`,
    showFewerRows: (limit: number) => `Show first ${limit} rows`,
    showingAllRows: (total: number) => `Showing all ${total} students.`,
    severityInfo: 'Note',
    severityWarning: 'Warning',
    severityBlocking: 'Action required',
    stepCompleted: 'Completed',
    stepCurrent: 'Current step',
    stepLocked: 'Locked',
    stepAttention: 'Action required',
    stepShortAssignment: 'Assignment',
    stepShortTargets: 'Targets',
    stepShortPreview: 'Preview',
    maxFilesReached: 'Maximum of 10 files reached. Remove a file to add another.',
    addMoreFiles: 'Add more files',
    noAssignmentsFound: 'No scored assignment columns were found in the uploaded files. Upload another Canvas export.',
    switchOn: 'ON',
    switchOff: 'OFF',
    reportPreviewRegion: 'Outcome report preview',
    studentTableCaption: 'Student results for the selected assignment',
    startOverAnnounced: 'All files and entries cleared. Returned to Step 1.',
  },

  pdf: {
    generated: (date: string) => `Generated ${date}`,
    page: (current: number, total: number) => `Page ${current} of ${total}`,
    anonymized: 'Student names anonymized',
    named: 'Student names shown',
    successRate: 'Class success rate',
    comparison: 'Success rate against target',
    countingRules: 'Counting rules',
    tableHeading: 'Student results',
    columns: { student: 'Student', section: 'Section', score: 'Score', percent: 'Percent', result: 'Result' },
    met: 'Met',
    notMet: 'Not met',
    sourceFiles: (names: string) => `Source: ${names}`,
    barAlt: (rate: string, target: string) => `Bar from 0 to 100 percent filled to ${rate} percent, with a marker at the target of ${target} percent.`,
    language: 'en-US',
  },

  preview: {
    heading: 'Preview your report',
    updating: 'Updating preview…',
    updated: 'Preview updated.',
    tableHeading: 'Student results',
    tableNote: (shown: number, total: number) => `Showing the first ${shown} of ${total} students. The PDF lists everyone.`,
    columns: { student: 'Student', section: 'Section', score: 'Score', percent: 'Percent', result: 'Result' },
    met: 'Met',
    notMet: 'Not met',
    barLabel: (rate: string, target: string) => `Success rate ${rate}%, target ${target}%`,
    download: 'Download PDF',
    downloading: 'Preparing PDF…',
    downloaded: 'Your PDF is ready and was downloaded.',
    downloadFailed: 'The PDF could not be created. Try again, or start over.',
    sourceNote: 'This preview uses the same numbers as the PDF.',
  },
};
