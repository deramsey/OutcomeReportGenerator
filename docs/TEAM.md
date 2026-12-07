# Team brief (read first)

Project: Assignment Target Success Report. Browser-only React + TypeScript + Vite app, static site on Vercel.
Spec: `docs/SPEC.md` (generated from the .docx, the source of truth). Contract: `src/shared/types.ts`, `src/shared/modules.ts`.
PM: t1y (message with `hc send t1y "<text>"`). Developers: Dev1 = t20 (codex), Dev2 = t21 (copilot), Dev3 = t22 (antigravity).

## Hard rules
1. **Real student data.** Three real Canvas exports sit untracked in `D:/Codex/OutcomeReportGenerator/` as `*_Grades-*.csv`. They are student education records.
   Read them only locally to check the FORMAT (headers, row shapes). Never copy them into any worktree or commit, never paste or print student names, IDs, emails, or scores in chat, logs, tests, or docs.
   Tests and fixtures use ONLY synthetic data from `fixtures/`. `.gitignore` blocks `*.csv` outside `fixtures/`; do not weaken it.
2. **Privacy by design.** No network calls from app code, no storage (localStorage, sessionStorage, IndexedDB, cookies), no third-party scripts/fonts/analytics, no console output containing file content.
3. **Contract.** `src/shared/*` is PM-owned. Need a change? Message the PM with the exact proposed diff; do not edit it yourself.
4. **Numbers.** Scores and rates are decimal strings; math uses decimal.js only. No JS floats for scores or rates. Preview and PDF both render from the single `Report` object.
5. **File ownership.** Edit only files you own (your brief lists them). Anything else: ask the PM.
6. **Git.** Work in your own worktree on your own branch (below). Commit small and often. Never touch `main` or other worktrees. To pick up new work from main: `git merge main`.
7. **Review.** When a step is done: commit, run lint/typecheck/tests, then message the PM: `STEP <n> DONE <branch> <commit> <how you verified>`. The PM assigns a reviewer from another developer; reviewers read `git diff main...<branch>` and reply to the PM with findings (blocking vs nit). The PM merges to main.
8. **Reports to the PM** are short: what finished, what is blocked, any contract change needed. No standing meetings.
9. Accessibility (WCAG 2.1 AA UI, PDF/UA PDF) and the acceptance criteria AC-1..AC-17 in the spec are part of "done".

## Worktrees
- Dev1: `D:/Codex/OutcomeReportGenerator-wt/dev1-core`, branch `dev1-core`
- Dev2: `D:/Codex/OutcomeReportGenerator-wt/dev2-platform`, branch `dev2-platform`
- Dev3: `D:/Codex/OutcomeReportGenerator-wt/dev3-ui`, branch `dev3-ui`
Start by `cd`-ing into your worktree and running `git merge main`.

## Layout (target)
```
src/shared/      PM: types.ts, modules.ts, messages.ts (all user-facing text)
src/core/        Dev1: parser, merger, calculator, codes.ts (+ tests)
src/pdf/         Dev2: PDF renderer + template
src/session/     Dev2: in-memory session with 30 min idle expiry
src/app/         Dev2: controller wiring + fixture-driven stubs
src/ui/          Dev3: React components, styles, hooks
tests/e2e/       Dev2 (flow, perf) ; Dev3 (UI/axe)
fixtures/        PM: synthetic CSVs + expected answers
docs/            PM: spec, briefs, user guide, runbook
package.json, vite/ts/vitest/playwright config, CI, vercel.json: Dev2 (scaffold lands first)
```
