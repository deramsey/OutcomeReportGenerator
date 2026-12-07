# Dev 1 (t20 codex): data and logic. Branch dev1-core.

You own `src/core/**` (parser, merger, calculator, `codes.ts`, worker entry) and its unit tests.
Spec sections: Input specification, Combining sections, Calculation rules, FR-3/4/5/6/7, AC-1..AC-8, AC-10, AC-12.
Interfaces to implement: `ParseGradebook`, `MergeGradebooks`, `CalculateReport` in `src/shared/modules.ts`. Pure functions: no DOM, no network.

Build in this order (spec steps 4, 5, 6):

1. **Parser.** Papa Parse (quoted fields: headers contain commas, quotes, emoji). Decode UTF-8, strip BOM, reject other encodings (ParseError `wrong-encoding`), reject non-Canvas CSVs (`not-a-gradebook`), files over 25 MB (`too-large`). Locate columns by header name. The "Points Possible" cell has LEADING SPACES in real exports: trim before matching. Skip other metadata rows (empty ID). Exclude "Student, Test" (add info warning `test-student-excluded`). Assignment = header ending in `(digits)`; summary/total columns never end in an ID and are never offered. Cell values: number = scored, blank, `EX` = excused, other text = nonNumeric. Keep scores as decimal strings.
   Check the real format by reading headers/shape only (rule 1 in TEAM.md). A local-only test may run against them when env `REAL_SAMPLES_DIR` is set and must assert structure only (counts, header classes), never content; it must be skipped otherwise.
2. **Merger.** Merge by Canvas ID; else propose name-normalized + equal-points matches (`NameMatchProposal`) for the user to confirm or split; a points-possible conflict is `blocking` until `MergeChoices.pointsPossible` resolves it; students are not expected in two files, but if one is, count once (first non-blank wins) and warn `duplicate-student`; if no assignments match across files warn `files-look-like-different-courses`. Each student keeps their own Section.
3. **Calculator.** decimal.js. Rules exactly as in the spec: counted = numeric and not excused (blanks only under policy `zero`); met when score >= target (equality is met); percent target = pct * pointsPossible / 100 exact; targetMet compares the UNROUNDED rate to the target rate; display one decimal; zero counted => CalcError `no-counted-students`. Fill every `Report` field including the sentence strings (use the exact examples in the PDF spec). Anonymized rows: sort by score high-to-low, ties in gradebook order, labels "Student 1".."Student N"; Section column only if every section has >= 5 counted students; named rows sort by last name; file name = assignment title + date only.

Warning/error codes: list every code and its params in `src/core/codes.ts`; the PM writes the user-facing text in `src/shared/messages.ts`. Do not write user-facing sentences in core except the Report sentence fields.

Tests (vitest): fixtures from `fixtures/` (the PM delivers them with `expected.json` files; if you disagree with an expected answer, raise it with the PM, never edit a fixture). Add your own boundary tests (equality, 0.1+0.2 style decimals, 70% of odd points).

Dependency on Dev2's scaffold: write code and tests now; run them once the PM announces the scaffold is merged to main.
