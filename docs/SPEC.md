<!-- Generated from "MVP Assignment Target Success Report.docx" (the source of truth). Regenerate rather than edit. -->
# MVP: Assignment Target Success Report (Canvas Gradebook to Outcome PDF)

Dec 7, 2026 · @Derek Ramsey

## Overview

The Assignment Target Success Report (working title) is a website where an instructor uploads one or more Canvas gradebook exports, picks one assignment, sets a target score and a target success rate, and downloads a PDF showing every student's result and whether the class met the target. It replaces the manual spreadsheet work instructors do today to produce program-outcome evidence.

This document specifies the complete application. Everything below ships together as the MVP. There is no phase 2.

The MVP is done when all of the following are true:
- An instructor can go from a Canvas export to a finished PDF in under two minutes, without training.
- One export, or several exports from sections of the same course, load as one combined class.
- The PDF carries the assignment title, each student's result, the target score, the success rate, and the success rate shown against the target success rate.
- A single toggle replaces every student name in the PDF with an anonymous label.
- The PDF's layout is accepted by the outcome-reporting process it feeds (see Open questions).
- No student data ever leaves the instructor's browser: nothing is uploaded to a server, stored, or logged.

## Users and scope

The primary user is an instructor who must report how well students met a course or program outcome on one assessment. Secondary users are program coordinators who receive the PDF.

Included in the application
- Upload of 1 to 10 Canvas gradebook CSV exports in one session
- Merging of sections that belong to the same course
- Assignment selection from the exported columns
- Target score (points or percent) and target success rate
- Anonymize toggle, blank-score handling, and optional header fields (course, term, outcome, instructor)
- On-screen preview that uses the same calculation as the PDF
- Accessible, tagged PDF download
- Runs entirely in the browser (React); hosted as a static site on Vercel
- A quick-start guide page, linked from the page header

Not part of this application
- Live Canvas API access, logins, or accounts
- Any server-side processing or storage of uploaded files, reports, or history
- Reports covering more than one assignment at a time
- Editing grades or writing anything back to Canvas

## Input specification: the Canvas gradebook export

The app accepts the CSV that Canvas produces from Grades > Export > Export Entire Gradebook. Parsing must follow these rules.

| Element | Canvas behavior | Parsing rule |
|---|---|---|
| Encoding | UTF-8, with or without a byte-order mark (the sample exports have none) | Decode as UTF-8 and strip a byte-order mark if present; reject other encodings with a clear message |
| Identity columns | Student, ID, SIS User ID, SIS Login ID, Section | Locate by header name, not position; Section may be absent |
| Points Possible row | Row after the header; first cell reads "Points Possible", padded with leading spaces in real exports | Trim whitespace before matching. Read points possible per assignment from this row, then exclude the row from students |
| Other metadata rows | Some exports add a "Manual Posting" or "Read Only" row | Skip any row directly under the header whose first cell is not a student name pattern and whose ID cell is empty |
| Test Student | A row named "Student, Test" | Exclude automatically; list the exclusion in the upload summary |
| Assignment columns | Header ends in a numeric Canvas ID, for example "Essay 1 (4821937)" | A column is an assignment if the header ends in a parenthesized number; the name is the text before it, the ID is the number. Names may contain commas, quotes, and emoji, so parse quoted CSV fields correctly |
| Summary columns | Group and overall totals such as "Labs Final Score", "Current Score", "Unposted Final Grade", and Override columns (none end in an ID) | Exclude by the no-ID rule and by name pattern; never offer them as assignments |
| Cell values | Number, blank, "EX" for excused, or text such as "complete" | Number = scored; blank = ungraded; EX = excused; any other text = non-numeric, excluded and counted in the warnings |

Combining sections
- Assignments from different files merge when their Canvas IDs match.
- If IDs do not match (separate course shells), assignments merge when their normalized names match and their points possible are equal. The app shows each proposed match for the user to confirm or split.
- Students are not expected to appear in more than one file, because the files are sections of one course. As a safeguard, a student who does appear twice is counted once, keyed on Canvas ID; the first non-blank score wins and a warning names the duplicate.
- Points possible that differ across merged files raise a blocking warning until the user picks which value to use.
- Each student keeps the Section value from their own file so it can be shown in the report.
- If no assignments match across the uploaded files, warn that the files appear to be different courses and let the user remove one.

## User workflow and functional requirements

The app is one page with four steps that unlock in order. The user can return to any earlier step without losing later entries.
- Upload. Drag in or choose 1 to 10 CSV files. The app lists each file with its section names and student count, and flags anything it cannot read.
- Choose an assignment. A searchable list shows assignment name, points possible, and how many students have a score. Selecting one opens step 3.
- Set targets and options. Enter the target score, the target success rate, the anonymize choice, how to treat blanks, and any optional header fields.
- Preview and download. A preview shows the success rate against the target and the first rows of the student table. One button downloads the PDF.

| ID | Requirement |
|---|---|
| FR-1 | Accept 1 to 10 .csv files, up to 25 MB each, by drag-and-drop or file picker. Reject anything that is not a Canvas gradebook with a plain-language reason. |
| FR-2 | Show each uploaded file with its sections and student count. Let the user remove a file, which re-runs the merge. |
| FR-3 | Merge sections using the rules in the input specification, and show every warning before the user continues. |
| FR-4 | List only true assignment columns, searchable by name, in gradebook order. |
| FR-5 | Target score entry in points or percent of points possible, with a toggle. Show the equivalent in the other unit. Warn if the value is below 0 or above points possible; do not block extra-credit values. |
| FR-6 | Target success rate as a percent from 0 to 100. Pre-filled with 70 and editable. |
| FR-7 | Blank-score policy: exclude blanks from the count (default) or count blanks as 0. Excused scores are always excluded. |
| FR-8 | Anonymize toggle, on by default. |
| FR-9 | Optional header fields: course, term, outcome or SLO, instructor, notes. All are printed in the PDF header when filled. |
| FR-10 | Preview recalculates as any input changes, using the same calculation code as the PDF. |
| FR-11 | Download a PDF named from the assignment title and date only, never a student name. |
| FR-12 | A Start over control clears all data held in browser memory immediately. |
| FR-13 | Every error and warning says what happened and what the user can do next. |

## PDF report specification

The report is a letter-size, portrait, tagged PDF that opens with a one-glance summary and continues into the student table. Page elements, top to bottom:

| Element | Content |
|---|---|
| Title | The assignment name exactly as in Canvas, without the trailing ID. Document title metadata uses the same text. |
| Header fields | Course, term, outcome or SLO, instructor, and notes, shown only when filled |
| Target score | Shown in points and as a percent of points possible, for example "Target score: 21 of 30 points (70%)" |
| Success rate | Large figure: percent of counted students who met or exceeded the target score, with the fraction, for example "78.4% (29 of 37 students)" |
| Success rate against target | A horizontal bar from 0 to 100% filled to the success rate, with a marker at the target success rate. Beside it, text states the result: "Target met: 78.4% vs target 70% (+8.4 points)" or "Target not met: 61.0% vs target 70% (-9.0 points)". Color is never the only signal. |
| Counting rules | One line stating blank policy and counts of excused, blank, and non-numeric scores left out |
| Student table | Columns: Student, Section (only when more than one section), Score, Percent, Result (Met or Not met). Header row repeats on every page. |
| Footer | Generated date, source file names, page X of Y, and whether student names are anonymized |

Anonymization. When on, the Student column reads "Student 1" to "Student N", assigned after sorting by score from high to low. Ties keep gradebook order. No Canvas ID, SIS ID, email, or real name appears anywhere in the PDF text, metadata, or filename. The Section column is shown only if every section has at least 5 counted students; otherwise it is hidden to avoid identifying individuals.

Named mode. Students sort by last name. The table shows the Canvas display name only; IDs are never printed.

Accessibility.The PDF is generated in the browser as PDF/UA: tagged, with a document title, a language, a real table structure with header cells, and text alternatives for the bar graphic. The bar's meaning is also given in the adjacent sentence.

## Technical architecture

The app is a single-page React application written in TypeScript. It runs entirely in the browser and is hosted as a static site on Vercel, with no application server and no serverless functions. Parsing, merging, calculation, and PDF generation all happen on the instructor's computer, so gradebook data is never transmitted. One calculation module feeds both the preview and the PDF, so the two can never disagree.

architecture · 5 components, one shared calculator

Files are parsed in the browser into in-memory session state; the preview and the PDF both read results from the same calculator.

Stack

| Layer | Choice | Reason |
|---|---|---|
| Language | TypeScript | Shared types across parser, calculator, interface, and PDF; catches data-shape errors early |
| Hosting | Vercel, static site only (no serverless functions) | HTTPS by default and deploys from git; with no server, student data cannot reach one |
| CSV parsing | Papa Parse in a Web Worker | Handles the commas, quotes, and emoji in Canvas headers; the worker keeps the page responsive on large files |
| Arithmetic | decimal.js | Exact comparison at the target boundary; JavaScript floating point is not safe for this |
| PDF | PDFKit with manual PDF/UA tagging | Chosen by the step 8 spike: pdfmake, Chromium print, and react-pdf all failed veraPDF PDF/UA checks. Fonts (IBM Plex Sans, Noto Sans Symbols 2 fallback) are bundled in the app |
| Front end | React with Vite | Component-based interface with static output that suits Vercel; audited with axe |
| Tests | Vitest, Playwright with axe-core, veraPDF | Automated parsing, math, browser-flow, accessibility, and PDF checks |

The same code runs on a laptop with one command (npm run dev), and the production build deploys to Vercel from git.

Calculation rules

\text{success rate} = 100 \times \frac{N_{\text{met}}}{N_{\text{counted}}}
- A student is counted when their score is numeric and not excused. Blanks are counted only under the "count blanks as 0" policy.
- A student has met the target when score is greater than or equal to the target score. Equality counts as met.
- A percent target becomes points as target percent times points possible, divided by 100, kept as an exact decimal.
- The target is met when the unrounded success rate is greater than or equal to the target success rate. Displayed rates round to one decimal place.
- If N counted is 0, the report is not generated and the user is told why.
- If the assignment's points possible is blank or zero, percents cannot be calculated, so the report is not generated and the user is told why.

Module interfaces

| Module function | Purpose |
|---|---|
| parseGradebook(file) | Runs in a Web Worker; reads one CSV and returns its students, assignments, scores, and warnings |
| mergeGradebooks(parsed, choices) | Combines files into one class; returns merged assignments, proposed name matches, and blocking warnings, and applies the user's choices on them |
| calculateReport(class, assignmentKey, options) | The one shared calculator; returns every number shown in the preview and the PDF |
| renderPdf(report, options) | Builds the tagged PDF from the calculator's output and returns a file to download |
| clearSession() | Drops all in-memory data immediately |

Data model

| Entity | Fields |
|---|---|
| Student | canvasId, displayName, sortName, section, sourceFile |
| Assignment | key, canvasId, name, pointsPossible, sourceColumns |
| Score | student, assignment, rawText, status (scored, blank, excused, nonNumeric), value |
| ReportOptions | assignmentKey, targetMode, targetValue, targetRate, anonymize, blankPolicy, headerFields |

## Privacy, accessibility, and performance

Privacy. Gradebooks contain student education records, so the app is built so that nothing leaves the browser.
- Files are read in the browser and never uploaded. Nothing is written to disk or to browser storage (no localStorage, sessionStorage, IndexedDB, or cookies).
- Parsed data lives only in memory in the open tab, expires after 30 minutes idle, and is deleted at once by Start over.
- There is no backend to log anything, and the browser console never shows file contents, names, or scores.
- No third-party scripts, fonts, or analytics; Vercel Analytics and Speed Insights stay off. A Content Security Policy blocks every network request except to the app's own origin.
- The app is served over HTTPS only (the Vercel default). Whether the college requires a privacy or security review before use is an open question.

Accessibility. The web interface meets WCAG 2.1 AA: full keyboard operation, visible focus, labeled controls, live-region announcements for warnings and preview updates, 4.5:1 text contrast, and no reliance on color alone. The PDF is tagged as described above.

Performance. Parse a 500-student export in under 3 seconds, update the preview in under 500 ms after an input change, and render a 300-student PDF in under 5 seconds, on a typical college laptop.

Browsers. Current versions of Edge, Chrome, Firefox, and Safari on desktop. The layout works down to a 360 px width.

## Team and labor split

Four people share the build: a project manager who does hands-on work, and three developers or agents who each own one layer. Each developer owns a separate set of files and works in a separate git worktree, so work proceeds in parallel and merges cleanly.

| Role | Owns | Hands-on deliverables |
|---|---|---|
| Project manager (PM) | Requirements, backlog, risks, acceptance, release | Synthetic fixtures with known answers, modeled on the real sample exports (which stay private and are never committed); all on-screen text and error messages; user guide and quick-start page; PDF layout review; screen-reader and keyboard test pass; UAT with three instructors; deployment runbook |
| Developer 1: data and logic | Parser, merger, warnings, calculator | Canvas CSV parser; section merger and warning engine; calculation module with boundary tests; PDF/UA validation with veraPDF; anonymization text audit |
| Developer 2: PDF and platform | PDF generation, app scaffold, hosting, tests | Repository, Vite/React/TypeScript scaffold, and CI; shared types and module interfaces; fixture-driven stubs; in-memory session module with expiry; PDF library spike, template, and tagged output (layout designed with a design skill); Vercel project, security headers, and Content Security Policy; performance and end-to-end tests |
| Developer 3: interface | Browser UI | Four-step single-page UI; upload and file list; assignment picker; target and option controls; preview; download and Start over; WCAG 2.1 AA checks on the UI; browser automation tests |

Working agreements
- The module interfaces and data model are written first, as shared TypeScript types, and every change to them goes through the PM and all three developers.
- Developer 3 builds against fixture-driven stubs of the module interfaces until the real modules land.
- Every pull request is reviewed by a developer who did not write it. The PM merges once tests pass.
- Each developer works in a separate git worktree on its own branch. Real student exports are never committed: they live in git-ignored paths, and only synthetic fixtures are committed.
- There is no standing check-in. Developers message the PM when a step finishes, is blocked, or needs a contract change.
- Fixtures and expected answers belong to the PM; a developer who disagrees with an expected answer raises it rather than editing the fixture.

## Work breakdown and sequence

The critical path is steps 1, 4, 7, 8, 13, 14, and 15: about 15 working days. Total effort is about 36 person-days, spread across four people. Estimates are focused working days per person; agents may finish faster. This is a build order for one complete release, not a staged rollout.

| # | Work | Owner | Needs | Days |
|---|---|---|---|---|
| 1 | Repository, CI, Vite/React/TypeScript scaffold, shared types and module interfaces agreed | PM leads, Dev 2 writes | none | 1 |
| 2 | Synthetic fixtures with known answers, modeled on the real sample exports, delivered in the order the parser needs them | PM | none | 3 |
| 3 | Fixture-driven stubs of the module interfaces so UI work can start | Dev 2 | 1 | 0.5 |
| 4 | CSV parser (Web Worker) and column classification | Dev 1 | 1 | 3 |
| 5 | Section merger and warning engine | Dev 1 | 4 | 2 |
| 6 | Calculator with boundary and policy tests | Dev 1 | 4 | 1.5 |
| 7 | In-memory session state with idle expiry; wiring of parser, merger, and calculator into the app | Dev 2 | 4 | 2 |
| 8 | PDF library spike and veraPDF check, then PDF template, PDF/UA output, bar graphic, pagination, anonymization | Dev 2 | 6, 7 | 5 |
| 9 | UI: upload, file list, assignment picker | Dev 3 | 3 | 3 |
| 10 | UI: targets, options, preview, download, errors, Start over | Dev 3 | 7, 9 | 3 |
| 11 | UI text, error messages, user guide, quick-start page | PM | 9 | 3 |
| 12 | Accessibility checks: UI by Dev 3, PDF/UA by Dev 1, screen-reader pass by PM | Dev 3, Dev 1, PM | 8, 10 | 3 (1 each) |
| 13 | End-to-end and performance tests; anonymization text audit | Dev 2, Dev 1 | 8, 10 | 2 (1 each) |
| 14 | UAT with three instructors; PDF layout sign-off | PM | 12, 13 | 2 |
| 15 | Vercel production deployment, runbook, release | Dev 2, PM | 14 | 2 (1 each) |

## Acceptance criteria and test plan

The release is accepted when every row below passes on the PM's fixture set. Fixtures include a single-section export, a three-section export with matching IDs, a two-shell export with mismatched IDs, and a file with duplicates, excused scores, blanks, and text scores.

| ID | Covers | Pass condition |
|---|---|---|
| AC-1 | FR-1 | A valid export loads; a non-Canvas CSV, a wrong encoding, and a file over 25 MB each give a plain-language rejection |
| AC-2 | Input spec | Points Possible, metadata rows, and Test Student are excluded; summary columns never appear in the assignment list |
| AC-3 | FR-3 | Three sections with matching IDs merge into one class with the correct student total |
| AC-4 | FR-3 | Name-matched assignments are proposed for confirmation; a points-possible conflict blocks until resolved |
| AC-5 | FR-3 | A student in two files is counted once and a warning names the duplicate |
| AC-6 | FR-5, calc rules | A score exactly equal to the target counts as met, in both points and percent modes |
| AC-7 | FR-7 | Excused scores are always excluded; blanks follow the chosen policy; counts in the PDF match the policy |
| AC-8 | Calc rules | Success rate equals met divided by counted for every fixture, matching the PM's expected answers to the shown decimal |
| AC-9 | FR-6, PDF spec | The PDF states target met or not met by comparing the unrounded rate to the target, with the point difference |
| AC-10 | FR-8, PDF spec | With anonymize on, extracted PDF text, metadata, and filename contain no student name, Canvas ID, or SIS ID |
| AC-11 | PDF spec | The PDF contains the title, target score, every counted student, success rate, and the success-rate-against-target graphic and sentence |
| AC-12 | FR-10 | The preview's numbers equal the PDF's numbers for every fixture |
| AC-13 | Accessibility | The PDF passes veraPDF PDF/UA checks; the UI has no axe violations at A and AA, and the full flow works by keyboard and with a screen reader |
| AC-14 | Privacy | After Start over or 30 minutes idle, no parsed data remains in memory and the page returns to step 1. During a full run, no network request carries file content, and nothing is written to localStorage, sessionStorage, IndexedDB, or cookies. |
| AC-15 | Performance | A 500-student export parses in under 3 seconds; a 300-student PDF renders in under 5 seconds, on a typical college laptop |
| AC-16 | Goal | Three instructors who have never seen the app each produce a correct PDF from their own export in under 2 minutes, unaided |
| AC-17 | Hosting | The production build on Vercel serves over HTTPS with a Content Security Policy that blocks cross-origin requests, and the full flow from upload to PDF works there |

## Assumptions, risks, and open questions

Assumptions
- Instructors export with Canvas's standard Export Entire Gradebook option and do not edit the file first.
- The PDF itself is the artifact uploaded to the outcome-reporting process.
- Anonymized reports are the normal case, so anonymize defaults to on.
- 70% is a reasonable pre-filled target success rate and instructors will change it freely.
- Each student appears in only one uploaded file, because the files are sections of one course.

Decisions and remaining open questions
- Decision: no sample of the outcome-reporting format exists, so the PDF layout in this document is the working design. Developer 2 builds it with a design skill and keeps it in one template, so it can change if a real format appears.
- Decision: the app is hosted on Vercel as a static site. Open: whether the college requires a privacy or security review before student data is opened in the app, even though it never leaves the browser.
- Decision: named mode shows the display name only, with no SIS ID.
- Decision: students do not appear in more than one file, and name matching still handles separate course shells.

Risks

| Risk | Effect | Response |
|---|---|---|
| Canvas export format varies by gradebook version or settings | Parser misreads columns | Classify columns by header patterns; test on real exports from several courses; show unrecognized columns instead of guessing |
| Browser-side PDF libraries do not produce tagged PDF/UA output out of the box (confirmed in the spike) | Resolved: PDFKit with explicit structure tagging passes veraPDF PDF/UA-1 on all 19 fixture reports | Keep veraPDF in the audit script (scripts/audit-pdfs.mjs) so any renderer change is re-checked. Characters missing from the bundled fonts are dropped from the drawn text rather than printed as empty boxes |
| Small sections in anonymized reports can identify students | Privacy breach | Hide the Section column under 5 counted students; PM reviews the rule with the college's records office |
| Pass/fail or complete/incomplete assignments export as text | Assignment cannot be scored | Count text values as non-numeric, report the count, and tell the user the assignment needs a points-based version |
| Expected outcome format differs from the default layout | Rework late in the build | No sample exists, so Developer 2 designs the layout with a design skill before step 8 and keeps it in one template; the PM reviews it, and any real sample that turns up is compared in step 14 |
| Real student exports are committed to git or shared by mistake | Privacy breach | CSVs are git-ignored by pattern and by folder; only synthetic fixtures are committed; the PM checks every branch before merge |

## Round 2 changes (after initial testing; supersede earlier statements above)
- Step 2 lets the user tick several assignments or grading categories; with 2+ the report uses each student's average percent (rules in `src/shared/types.ts`, above `ReportComponent`).
- Grading categories use the "<Group> Current Score" column. A switch turns item selection off and reports the course total grade (Override Score where numeric, otherwise Current Score). Letter grades and Unposted/Final columns are not used.
- Anonymize now defaults to OFF (names shown). A "Use a target score" switch defaults to ON; when off, the report shows scores and class statistics (average, median, highest, lowest) with no success rate or met/not-met result.
- Verified by `fixtures/categories-total/` (5 hand-computed scenarios), 104 unit tests, 9 Playwright tests, and veraPDF PDF/UA-1 on 31 PDFs.
- The .docx has not been updated for these changes yet.
