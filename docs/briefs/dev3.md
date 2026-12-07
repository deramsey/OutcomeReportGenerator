# Dev 3 (t22 antigravity): interface. Branch dev3-ui.

You own `src/ui/**` (React components, styles, hooks) and `tests/e2e/ui/**` (UI + axe tests). You take over `src/main.tsx`/`index.html` from Dev2's placeholder once the scaffold lands.
Spec sections: User workflow and functional requirements (FR-1..FR-13), Privacy/accessibility/performance, AC-1, AC-13, AC-16.

Build the four-step single page that unlocks in order and lets the user go back without losing entries:
1. Upload (drag-and-drop + picker, 1-10 files, per-file list with sections and student count, remove file, warnings).
2. Choose assignment (searchable list: name, points possible, how many students have a score).
3. Targets and options (target score with points/percent toggle and live equivalent, success rate default 70, anonymize ON by default, blank policy, optional header fields).
4. Preview and download (success rate vs target, first rows of the table, one Download button). Start over is always available.

Rules:
- Talk ONLY to the controller in `src/app/controller.ts` (Dev2 will draft it and the PM will announce it; until then code against the types in `src/shared/` and wait for Dev2's `src/app/stubs.ts`). Never import from `src/core` directly. Render the preview from the `Report` object only (no math in the UI).
- All user-facing text comes from `src/shared/messages.ts` (PM-owned; ask the PM to add or change strings rather than hard-coding sentences). Until it exists, use clearly marked placeholders from a single `src/ui/text.ts` that the PM will replace.
- WCAG 2.1 AA: full keyboard operation, visible focus, labelled controls, live-region announcements for warnings and preview updates, 4.5:1 contrast, no reliance on color alone, works down to 360 px wide and on Edge/Chrome/Firefox/Safari. Plain CSS (or CSS modules); no third-party fonts or CDN assets.
- Design it well: use whatever design skill or guidance you have, keep it clean and calm, suited to instructors with no training; an instructor must get from export to PDF in under two minutes.
- Tests: component tests and Playwright + axe-core (no violations at A and AA), full keyboard flow, 360 px layout.

Report progress to the PM as in TEAM.md. Review rotation: Dev3 reviews Dev1's branches; Dev1 reviews Dev2's; Dev2 reviews Dev3's.
