// Minimal structural/ARIA micro-labels not yet in `src/shared/messages.ts`.
// All user-facing sentences, headings, errors, warnings, and labels come from `src/shared/messages.ts`.
// PM-REVIEW: Move any of these into `src/shared/messages.ts` if you want to customize wording.

export const UI_MICRO = {
  skipToMain: 'Skip to main content',
  stepperNavLabel: 'Steps',
  privacyPill: 'Runs locally in your browser',
  clearSearch: 'Clear search',
  noSection: 'No section',
  testStudentExcluded: 'Test Student excluded',
  removeShort: 'Remove',
  changeShort: 'Change',
  selected: 'Selected',
  pointsUnitShort: 'pts',
  percentUnitShort: '%',
  targetScoreUnitGroup: 'Target score unit',
  targetMarker: (rate: string) => `Target ${rate}%`,
  targetMetLabel: 'Target met',
  targetNotMetLabel: 'Target not met',
  showAllRows: (total: number) => `Show all ${total} rows`,
  showFewerRows: (limit: number) => `Show first ${limit} rows`,
  showingAllRows: (total: number) => `Showing all ${total} students.`,
  severityLabels: {
    info: 'Note',
    warning: 'Warning',
    blocking: 'Action required',
  },
  stepStatus: {
    completed: 'Completed',
    current: 'Current step',
    locked: 'Locked',
    attention: 'Action required',
  },
  maxFilesReached: 'Maximum of 10 files reached. Remove a file to add another.',
  addMoreFiles: 'Add more files',
  noAssignmentsFound:
    'No scored assignment columns were found in the uploaded files. Upload another Canvas export.',
  switchOn: 'ON',
  switchOff: 'OFF',
  reportRegionLabel: 'Outcome report preview',
  tableCaption: 'Student results for the selected assignment',
  startOverAnnounced: 'All files and entries cleared. Returned to Step 1.',
} as const;
