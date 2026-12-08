/* global Buffer, console */
// PM-owned. Generates SYNTHETIC Canvas-style gradebook exports and expected answers.
// Expected answers are written by hand below (integer/known arithmetic), NOT computed by app code.
// Run: node fixtures/generate.mjs   (output is committed; developers must not edit fixtures)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const out = (p) => join(root, p);
const q = (s) => (/[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
const line = (cells) => cells.map((c) => q(String(c ?? ''))).join(',');

// asg: [{ name, id, points }]; students: [{ name, id, section, scores: { [assignmentId]: raw } }]
function gradebook({ asg, students, section, testStudent = true, bom = false, pointsRowLabel = '    Points Possible' }) {
  const groupCols = ['Labs Current Score', 'Labs Unposted Current Score', 'Labs Final Score', 'Labs Unposted Final Score',
    'Current Score', 'Unposted Current Score', 'Final Score', 'Unposted Final Score',
    'Current Grade', 'Unposted Current Grade', 'Final Grade', 'Unposted Final Grade'];
  const head = ['Student', 'ID', 'SIS User ID', 'SIS Login ID', 'Section', ...asg.map((a) => `${a.name} (${a.id})`), ...groupCols];
  const rows = [head];
  rows.push([pointsRowLabel, '', '', '', '', ...asg.map((a) => a.points), ...groupCols.map(() => '')]);
  const all = [...(testStudent ? [{ name: 'Student, Test', id: '9999', section: section ?? 'SYN-TEST', scores: {} }] : []), ...students];
  for (const s of all) {
    const sec = s.section ?? section ?? '';
    rows.push([s.name, s.id, 'S' + s.id.padStart(7, '0'), 'login' + s.id, sec, ...asg.map((a) => s.scores[a.id] ?? ''), ...groupCols.map(() => '')]);
  }
  return (bom ? '﻿' : '') + rows.map(line).join('\r\n') + '\r\n';
}
const write = (p, text) => { mkdirSync(dirname(out(p)), { recursive: true }); writeFileSync(out(p), text, 'utf8'); };
const json = (p, o) => write(p, JSON.stringify(o, null, 2) + '\n');

// ---------- A. single section ----------
const A_asg = [
  { name: 'Essay 1', id: 1001, points: 30 },
  { name: 'Quiz, Part 1', id: 1002, points: 3 },
  { name: '"Design" Review \u{1F5B3}', id: 1003, points: 20 },
  { name: 'Pass/Fail Check', id: 1004, points: 1 },
];
const A_names = ['Rivera, Maya', 'Okafor, Daniel', 'Lindqvist, Sara', 'Haddad, Omar', 'Brennan, Chloe', 'Tanaka, Kenji', 'Moreau, Julien', 'Castillo, Ana', 'Novak, Peter', 'Abara, Grace', 'Fischer, Liam', 'Singh, Priya'];
const essay = ['30', '27', '24', '21', '21', '20.5', '18', '15', '', '', 'EX', 'N/A'];
const quiz = ['2.1', '2.1', '2', '3', '1.5', '2.1', '0', '3', '2.2', '1', '3', '2.9'];
const design = ['20', '18', '', '15', '15', '12', '', '9', '20', '10', '5', '17'];
const passfail = ['complete', 'complete', 'incomplete', 'complete', 'complete', 'incomplete', 'complete', 'complete', 'complete', 'incomplete', 'complete', 'complete'];
const A_students = A_names.map((n, i) => ({ name: n, id: String(1100 + i), section: 'SYN101-01', scores: { 1001: essay[i], 1002: quiz[i], 1003: design[i], 1004: passfail[i] } }));
write('single-section/gradebook.csv', gradebook({ asg: A_asg, students: A_students }));
write('single-section/gradebook-bom.csv', gradebook({ asg: A_asg, students: A_students, bom: true }));
const countedNamed = ['Brennan', 'Castillo', 'Haddad', 'Lindqvist', 'Moreau', 'Okafor', 'Rivera', 'Tanaka'];
json('single-section/expected.json', {
  note: 'Synthetic. Test Student row (Student, Test) must be excluded and listed in the upload summary. 12 real students, 1 section. Pass/Fail Check is a true assignment column (header ends in an ID) so it is listed, but every score is nonNumeric, so a report on it fails with no-counted-students.',
  parse: {
    studentCount: 12, sections: ['SYN101-01'], excludedTestStudent: true,
    assignments: [
      { name: 'Essay 1', canvasId: '1001', pointsPossible: '30' },
      { name: 'Quiz, Part 1', canvasId: '1002', pointsPossible: '3' },
      { name: '"Design" Review \u{1F5B3}', canvasId: '1003', pointsPossible: '20' },
      { name: 'Pass/Fail Check', canvasId: '1004', pointsPossible: '1' },
    ],
    notAssignments: ['Labs Current Score', 'Current Score', 'Final Grade', 'Unposted Final Grade'],
    essayStatusCounts: { scored: 8, blank: 2, excused: 1, nonNumeric: 1 },
  },
  scenarios: [
    { id: 'essay-points-exclude', assignment: 'Essay 1', options: { targetMode: 'points', targetValue: '21', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 8, met: 5, excused: 1, blank: 2, nonNumeric: 1, successRateDisplay: '62.5', targetMet: false, targetScorePoints: '21', targetScorePercent: '70', showSection: false,
        resultText: 'Target not met: 62.5% vs target 70% (-7.5 points)', successRateText: '62.5% (5 of 8 students)', targetScoreText: 'Target score: 21 of 30 points (70%)',
        anonymizedScoresInOrder: ['30', '27', '24', '21', '21', '20.5', '18', '15'] } },
    { id: 'essay-percent-same-as-points', assignment: 'Essay 1', options: { targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 8, met: 5, successRateDisplay: '62.5', targetMet: false, targetScorePoints: '21', targetScorePercent: '70' } },
    { id: 'essay-blanks-as-zero', assignment: 'Essay 1', options: { targetMode: 'points', targetValue: '21', targetRate: '70', blankPolicy: 'zero', anonymize: true },
      expect: { counted: 10, met: 5, excused: 1, blank: 2, nonNumeric: 1, successRateDisplay: '50.0', targetMet: false } },
    { id: 'essay-score-equals-target', assignment: 'Essay 1', options: { targetMode: 'points', targetValue: '20.5', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 8, met: 6, successRateDisplay: '75.0', targetMet: true, resultText: 'Target met: 75.0% vs target 70% (+5.0 points)' } },
    { id: 'essay-rate-equals-target-rate', assignment: 'Essay 1', options: { targetMode: 'points', targetValue: '21', targetRate: '62.5', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 8, met: 5, successRateDisplay: '62.5', targetMet: true } },
    { id: 'essay-named-order', assignment: 'Essay 1', options: { targetMode: 'points', targetValue: '21', targetRate: '70', blankPolicy: 'exclude', anonymize: false },
      expect: { counted: 8, met: 5, namedLastNamesInOrder: countedNamed, anonymized: false } },
    { id: 'quiz-decimal-trap-percent', assignment: 'Quiz, Part 1', note: '70% of 3 points is exactly 2.1 (JS floats give 2.0999999999999996). Scores equal to 2.1 MUST count as met.',
      options: { targetMode: 'percent', targetValue: '70', targetRate: '60', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 12, met: 8, targetScorePoints: '2.1', successRateDisplay: '66.7', targetMet: true } },
    { id: 'quiz-unrounded-rate-decides', assignment: 'Quiz, Part 1', note: '8/12 = 66.666...% which displays 66.7 but is LESS than target 66.7, so target not met.',
      options: { targetMode: 'percent', targetValue: '70', targetRate: '66.7', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 12, met: 8, successRateDisplay: '66.7', targetMet: false } },
    { id: 'design-two-blank-policy', assignment: '"Design" Review \u{1F5B3}', options: { targetMode: 'percent', targetValue: '60', targetRate: '50', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 10, met: 7, blank: 2, excused: 0, nonNumeric: 0, targetScorePoints: '12', successRateDisplay: '70.0', targetMet: true } },
    { id: 'passfail-nothing-to-count', assignment: 'Pass/Fail Check', options: { targetMode: 'points', targetValue: '1', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
      expect: { error: 'no-counted-students', nonNumeric: 12 } },
  ],
});

// ---------- B. three sections, matching IDs ----------
const B_asg = [{ name: 'Project 1', id: 2001, points: 50 }, { name: 'Reading Check', id: 2002, points: 10 }];
const mk = (names, scores, sec, base, second) => names.map((n, i) => ({ name: n, id: String(base + i), section: sec, scores: { 2001: scores[i], 2002: second?.[i] ?? '8' } }));
const Bs = {
  A: mk(['Adler, Noah', 'Bhatt, Meera', 'Carver, Eli', 'Dubois, Lea', 'Eze, Tobi', 'Ford, Jade'], ['50', '45', '40', '35', '30', '25'], 'SYN102-01', 2100),
  B: mk(['Gomez, Rosa', 'Hale, Ivan', 'Ito, Yuki', 'Jones, Kai', 'Kaur, Nina'], ['48', '36', '34', '20', '10'], 'SYN102-02', 2200),
  C: mk(['Lund, Erik', 'Mbeki, Zola', 'Nash, Cora', 'Ortiz, Leo', 'Park, Min', 'Quinn, Ash', 'Reyes, Dani'], ['50', '49', '35', '35', '34', '12', '0'], 'SYN102-03', 2300),
};
for (const k of Object.keys(Bs)) write(`three-sections-matching-ids/section-${k}.csv`, gradebook({ asg: B_asg, students: Bs[k] }));
json('three-sections-matching-ids/expected.json', {
  note: 'Same assignment IDs across three files: one merged class of 18 students (each file also has a Test Student, excluded). Every section has >= 5 counted students so the Section column is shown even when anonymized.',
  merged: { studentCount: 18, sections: ['SYN102-01', 'SYN102-02', 'SYN102-03'], sectionStudentCounts: { 'SYN102-01': 6, 'SYN102-02': 5, 'SYN102-03': 7 }, proposals: 0, conflicts: 0 },
  scenarios: [
    { id: 'project-35-points', assignment: 'Project 1', options: { targetMode: 'points', targetValue: '35', targetRate: '70', blankPolicy: 'exclude', anonymize: true },
      expect: { counted: 18, met: 10, successRateDisplay: '55.6', targetMet: false, showSection: true, targetScorePercent: '70', resultText: 'Target not met: 55.6% vs target 70% (-14.4 points)' } },
  ],
});

// ---------- C. one file, two sections, one small ----------
const C_asg = [{ name: 'Project 1', id: 2001, points: 50 }];
const Cstudents = [
  ...['Aoki, Rei', 'Baptiste, Jo', 'Chen, Wei', 'Diaz, Lucia', 'Egan, Finn', 'Farouk, Sam'].map((n, i) => ({ name: n, id: String(3100 + i), section: 'SYN103-01', scores: { 2001: ['40', '38', '35', '30', '20', '10'][i] } })),
  ...['Grant, Ola', 'Hughes, Ben', 'Ishii, Tomo'].map((n, i) => ({ name: n, id: String(3200 + i), section: 'SYN103-02', scores: { 2001: ['45', '36', '12'][i] } })),
];
write('small-section/gradebook.csv', gradebook({ asg: C_asg, students: Cstudents }));
json('small-section/expected.json', {
  note: 'One file, two sections (6 and 3 students). Anonymized: Section column HIDDEN (one section has < 5 counted students). Named: Section column shown (more than one section).',
  scenarios: [
    { id: 'anon-hides-section', assignment: 'Project 1', options: { targetMode: 'points', targetValue: '35', targetRate: '70', blankPolicy: 'exclude', anonymize: true }, expect: { counted: 9, met: 5, successRateDisplay: '55.6', targetMet: false, showSection: false } },
    { id: 'named-shows-section', assignment: 'Project 1', options: { targetMode: 'points', targetValue: '35', targetRate: '70', blankPolicy: 'exclude', anonymize: false }, expect: { counted: 9, met: 5, successRateDisplay: '55.6', targetMet: false, showSection: true } },
  ],
});

// ---------- D. separate course shells (mismatched IDs) and a points conflict ----------
const D_a = [{ name: 'Midterm Project', id: 3001, points: 100 }, { name: 'Reflection', id: 3002, points: 10 }, { name: 'Lab 1', id: 5001, points: 20 }];
const D_b = [{ name: 'Midterm Project', id: 4001, points: 100 }, { name: 'Reflection', id: 4002, points: 20 }, { name: 'Lab 1', id: 5001, points: 25 }];
const D1 = ['Ames, Pia', 'Bell, Raj', 'Cruz, Ana', 'Dean, Max', 'Ellis, Uma', 'Frost, Ty'].map((n, i) => ({ name: n, id: String(4100 + i), section: 'SYN104-01', scores: { 3001: ['95', '88', '70', '70', '60', '40'][i], 3002: '9', 5001: ['20', '18', '14', '10', '8', '5'][i] } }));
const D2 = ['Gray, Lin', 'Holt, Abe', 'Ives, Zoe', 'Jain, Ravi', 'Kemp, Dot'].map((n, i) => ({ name: n, id: String(4200 + i), section: 'SYN104-02', scores: { 4001: ['100', '80', '69', '55', '30'][i], 4002: '15', 5001: ['25', '20', '14', '12', '3'][i] } }));
write('two-shells-mismatched-ids/shell-1.csv', gradebook({ asg: D_a, students: D1 }));
write('two-shells-mismatched-ids/shell-2.csv', gradebook({ asg: D_b, students: D2 }));
json('two-shells-mismatched-ids/expected.json', {
  note: 'Midterm Project has different Canvas IDs but equal name and points: PROPOSED for user confirmation. Reflection has different IDs and different points: NOT proposed (stays two separate assignments). Lab 1 has the SAME ID with points 20 vs 25: blocking points-possible conflict until the user picks 20 or 25.',
  merged: { studentCount: 11, proposals: [{ name: 'Midterm Project', pointsPossible: '100' }], conflicts: [{ name: 'Lab 1', options: ['20', '25'] }], reflectionSeparate: true },
  scenarios: [
    { id: 'midterm-confirmed-match', precondition: 'user confirms the Midterm Project proposal', assignment: 'Midterm Project', options: { targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'exclude', anonymize: true }, expect: { counted: 11, met: 6, targetScorePoints: '70', successRateDisplay: '54.5', targetMet: false } },
    { id: 'lab1-choose-20', precondition: 'user picks points possible 20', assignment: 'Lab 1', options: { targetMode: 'percent', targetValue: '70', targetRate: '50', blankPolicy: 'exclude', anonymize: true }, expect: { counted: 11, met: 6, targetScorePoints: '14', successRateDisplay: '54.5', targetMet: true } },
    { id: 'lab1-choose-25', precondition: 'user picks points possible 25', assignment: 'Lab 1', options: { targetMode: 'percent', targetValue: '70', targetRate: '50', blankPolicy: 'exclude', anonymize: true }, expect: { counted: 11, met: 4, targetScorePoints: '17.5', successRateDisplay: '36.4', targetMet: false } },
  ],
});

// ---------- E. defensive duplicate student across files (not expected in real use) ----------
const E_asg = [{ name: 'Quiz 1', id: 6001, points: 10 }];
const Ef1 = [['Alvarez, Eva', '7001', '9'], ['Bishop, Cal', '7002', ''], ['Cole, Dee', '7003', '10'], ['Drake, Fay', '7004', '6'], ['Eaton, Gus', '7005', '7']].map(([n, id, s]) => ({ name: n, id, section: 'SYN105-01', scores: { 6001: s } }));
const Ef2 = [['Alvarez, Eva', '7001', '7'], ['Bishop, Cal', '7002', '8'], ['Finch, Hal', '7006', '5'], ['Grove, Ivy', '7007', '7']].map(([n, id, s]) => ({ name: n, id, section: 'SYN105-02', scores: { 6001: s } }));
write('duplicate-student/file-1.csv', gradebook({ asg: E_asg, students: Ef1 }));
write('duplicate-student/file-2.csv', gradebook({ asg: E_asg, students: Ef2 }));
json('duplicate-student/expected.json', {
  note: 'Alvarez and Bishop appear in both files. Each is counted once; the first NON-BLANK score wins (Alvarez 9, Bishop 8). One duplicate-student warning per duplicated student.',
  merged: { studentCount: 7, duplicateWarnings: 2 },
  scenarios: [{ id: 'quiz-70', assignment: 'Quiz 1', options: { targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'exclude', anonymize: true }, expect: { counted: 7, met: 5, targetScorePoints: '7', successRateDisplay: '71.4', targetMet: true, resultText: 'Target met: 71.4% vs target 70% (+1.4 points)' } }],
});

// ---------- F. files that must be rejected ----------
write('bad/not-a-gradebook.csv', 'name,email,favorite_color\r\nPat,pat@example.test,blue\r\n');
write('bad/empty.csv', '');
writeFileSync(out('bad/latin1.csv'), Buffer.from('Student,ID,SIS User ID,SIS Login ID,Section,Essay (1)\r\n    Points Possible,,,,,10\r\nJos\xe9 Garc\xeda,1,S1,l1,SYN,9\r\n', 'latin1'));
json('bad/expected.json', {
  note: 'Each file must be rejected with a ParseError. The >25 MB case is generated inside the test (repeat rows), not stored.',
  cases: [{ file: 'not-a-gradebook.csv', code: 'not-a-gradebook' }, { file: 'empty.csv', code: 'empty' }, { file: 'latin1.csv', code: 'wrong-encoding' }, { generated: 'over 25 MB', code: 'too-large' }],
});

// ---------- G. Report samples for the PDF developer ----------
const lasts = ['Abbott', 'Baker', 'Chavez', 'Dixon', 'Evans', 'Flores', 'Garcia', 'Hughes', 'Ibrahim', 'Jensen', 'Kim', 'Lopez', 'Mendez', 'Nguyen', 'Olsen', 'Patel', 'Quigley', 'Roberts', 'Shah', 'Turner', 'Underwood', 'Vasquez', 'Walker', 'Xu', 'Young', 'Zimmer', 'Archer', 'Burke', 'Cho', 'Dalton', 'Estrada', 'Foster', 'Gill', 'Hart', 'Iyer', 'Jordan', 'Khan'];
const firsts = ['Ava', 'Ben', 'Cy', 'Dina', 'Eli', 'Fran', 'Gio', 'Hana', 'Ian', 'Joy', 'Kofi', 'Lena', 'Milo', 'Nia', 'Omar', 'Pru', 'Quin', 'Rae', 'Sol', 'Tess', 'Uri', 'Vee', 'Wes', 'Xan', 'Yara', 'Zed'];
// 37 scores out of 30; 29 are >= 21
const sc = [30, 30, 29, 29, 28, 28, 28, 27, 27, 26, 26, 25.5, 25, 25, 24, 24, 24, 23.5, 23, 23, 22, 22, 22, 21.5, 21, 21, 21, 21, 21, 20, 19.5, 19, 18, 17, 15, 12, 9];
const pct = (s) => { const t = Math.round((s * 10 * 100) / 30); return (t / 10).toFixed(1) + '%'; };
const sctext = (s) => String(s);
const mkReport = ({ anonymize, sections }) => {
  const idx = sc.map((_, i) => i);
  const entries = idx.map((i) => ({ score: sc[i], last: lasts[i], name: `${lasts[i]}, ${firsts[i % firsts.length]}`, section: sections ? ['SYN106-01', 'SYN106-02', 'SYN106-03'][i % 3] : null }));
  const rows = anonymize
    ? entries.map((e, i) => ({ label: `Student ${i + 1}`, section: e.section, score: sctext(e.score), percent: pct(e.score), met: e.score >= 21 }))
    : [...entries].sort((a, b) => a.last.localeCompare(b.last)).map((e) => ({ label: e.name, section: e.section, score: sctext(e.score), percent: pct(e.score), met: e.score >= 21 }));
  return {
    title: 'Final Portfolio: Responsive Web Site', headerFields: { course: 'WEB 140 Web Development I', term: 'Fall 2026', outcome: 'SLO 2: Build a standards-based web page', instructor: 'Prof. Example', notes: 'Synthetic sample data for layout work.' },
    pointsPossible: '30', targetScorePoints: '21', targetScorePercent: '70', targetScoreText: 'Target score: 21 of 30 points (70%)',
    counted: 37, met: 29, excused: 2, blank: 3, nonNumeric: 1, successRateDisplay: '78.4', successRateText: '78.4% (29 of 37 students)', targetRate: '70', targetMet: true,
    resultText: 'Target met: 78.4% vs target 70% (+8.4 points)', countingRulesText: 'Blank scores are not counted. Left out: 2 excused, 3 blank, 1 non-numeric.',
    showSection: Boolean(sections), anonymized: anonymize, rows, sourceFiles: sections ? ['section-1.csv', 'section-2.csv', 'section-3.csv'] : ['gradebook.csv'], generatedDate: '2026-12-07',
    fileName: 'Final Portfolio - Responsive Web Site - 2026-12-07.pdf',
  };
};
json('report-sample.json', mkReport({ anonymize: true, sections: false }));
json('report-sample-named-sections.json', mkReport({ anonymize: false, sections: true }));
const notMet = mkReport({ anonymize: true, sections: false });
Object.assign(notMet, { title: 'Quiz 3: Selectors, Specificity, and the Cascade (a deliberately long assignment title to test wrapping in the PDF header)', met: 20, counted: 37, successRateDisplay: '54.1', successRateText: '54.1% (20 of 37 students)', targetMet: false, resultText: 'Target not met: 54.1% vs target 70% (-15.9 points)', headerFields: {} });
json('report-sample-not-met.json', notMet);
console.log('fixtures written');

// ---------- G. categories, total, override, averaging (single section) ----------
{
  const head = ['Student', 'ID', 'SIS User ID', 'SIS Login ID', 'Section', 'HW 1 (3001)', 'HW 2 (3002)',
    'Labs Current Score', 'Labs Unposted Current Score', 'Labs Final Score', 'Labs Unposted Final Score',
    'Current Score', 'Unposted Current Score', 'Final Score', 'Unposted Final Score',
    'Override Score', 'Current Grade', 'Unposted Current Grade', 'Final Grade', 'Unposted Final Grade', 'Override Grade'];
  const pts = ['    Points Possible', '', '', '', '', '10', '20', ...Array(14).fill('(read only)')];
  // name, id, hw1, hw2, labsCurrent, totalCurrent, override
  const S = [
    ['Adler, Ruth', '3101', '10', '20', '100', '80', '95'],
    ['Brooks, Theo', '3102', '8', '10', '50', '72.5', ''],
    ['Cho, Min', '3103', '6', '18', '80', '68', ''],
    ['Duarte, Leo', '3104', '9', '', '60', '90', ''],
    ['Ellis, Nia', '3105', 'EX', '16', '', '', ''],
    ['Frost, Sam', '3106', '5', '12', '70', '60', '70'],
  ];
  const rows = [head, pts, ['Student, Test', '9999', 'S0009999', 'login9999', 'SYN-G', '', '', ...Array(15).fill('')]];
  for (const [n, id, a, b, labs, cur, ov] of S) {
    rows.push([n, id, 'S' + id.padStart(7, '0'), 'login' + id, 'SYN-G', a, b, labs, labs, labs, labs, cur, cur, cur, cur, ov, '', '', '', '', '']);
  }
  write('categories-total/gradebook.csv', rows.map(line).join('\r\n') + '\r\n');
  json('categories-total/expected.json', {
    note: 'Synthetic, one section, 6 students (+ Test Student, excluded). Items offered: HW 1 (3001, 10 pts), HW 2 (3002, 20 pts), category "Labs" (key category:Labs, Current Score column, basis 100), total (key total: Override Score if numeric else Current Score, basis 100). Unposted/Final columns exist but are NOT offered. Override Grade column is ignored.',
    parse: { assignmentsOffered: ['HW 1', 'HW 2', 'Labs', 'Total'], keys: ['3001', '3002', 'category:Labs', 'total'], students: 6 },
    scenarios: [
      { name: 'average of HW 1 + HW 2, exclude blanks, target 70% (points differ so basis is 100), rate 70', options: { useTotal: false, assignmentKeys: ['3001', '3002'], targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'exclude' },
        studentAverages: { 'Adler': '100', 'Brooks': '65', 'Cho': '75', 'Duarte': '90', 'Ellis': '80', 'Frost': '55' },
        expected: { counted: 6, met: 4, excused: 0, blank: 0, successRate: '66.7', targetMet: false, mean: '77.5', median: '77.5', high: '100', low: '55', pointsBasis: '100', title: 'Average of 2 items' } },
      { name: 'same, blankPolicy zero: Duarte HW 2 blank counts as 0% so average 45; Ellis EX HW 1 is skipped', options: { useTotal: false, assignmentKeys: ['3001', '3002'], targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'zero' },
        studentAverages: { 'Adler': '100', 'Brooks': '65', 'Cho': '75', 'Duarte': '45', 'Ellis': '80', 'Frost': '55' },
        expected: { counted: 6, met: 3, successRate: '50.0', targetMet: false, mean: '70', median: '70', high: '100', low: '45' } },
      { name: 'category Labs (Current Score), target 70, rate 60', options: { useTotal: false, assignmentKeys: ['category:Labs'], targetMode: 'percent', targetValue: '70', targetRate: '60', blankPolicy: 'exclude' },
        expected: { counted: 5, met: 3, blank: 1, successRate: '60.0', targetMet: true, mean: '72', median: '70', high: '100', low: '50', title: 'Labs' } },
      { name: 'total grade with override, target 70 (70 meets), rate 70', options: { useTotal: true, assignmentKeys: [], targetMode: 'percent', targetValue: '70', targetRate: '70', blankPolicy: 'exclude' },
        studentUsed: { 'Adler': '95 (override)', 'Brooks': '72.5', 'Cho': '68', 'Duarte': '90', 'Ellis': 'blank', 'Frost': '70 (override)' },
        expected: { counted: 5, met: 4, blank: 1, successRate: '80.0', targetMet: true, overridesUsed: 2, mean: '79.1', median: '72.5', high: '95', low: '68', title: 'Course total grade', scoreSource: 'total' } },
      { name: 'target off, total grade: no success rate, class stats only', options: { useTotal: true, assignmentKeys: [], targetEnabled: false, blankPolicy: 'exclude' },
        expected: { counted: 5, targetMet: null, everyRowMetNull: true, mean: '79.1', median: '72.5', high: '95', low: '68' } },
    ],
  });
}
