# PDF accessibility and privacy verification

The audit runs the real browser controller against every scenario in `fixtures/*/expected.json`. It uses Chromium to download reports from the app and veraPDF to validate the resulting files against PDF/UA-1.

## Run the audit locally

Install a local veraPDF CLI and make its Java runtime available to that launcher. Run these commands from the repository root:

```powershell
npm ci
npx playwright install chromium
python -m pip install pypdf
$env:VERAPDF = 'C:\path\to\verapdf.bat'
node scripts/audit-pdfs.mjs
```

Set `VERAPDF` to the full launcher path, or leave it unset if `verapdf` is on `PATH`. The script uses `python` by default. Set `PYTHON` to a different Python executable if needed. On macOS or Linux, run `VERAPDF=/path/to/verapdf node scripts/audit-pdfs.mjs` after installing Chromium and pypdf.

Run the anonymization and preview consistency checks independently with `node scripts/audit-pdfs.mjs --text-only`. This invocation requires Chromium and pypdf.

## What the audit checks

- **PDF/UA-1 (AC-13).** veraPDF validates every downloaded PDF. Fixture cases that require a parse or calculation error must produce the expected error instead of a report. Screen-reader and keyboard checks are verified separately.
- **Anonymization (AC-10).** The audit checks extracted page text, the PDF information dictionary, XMP metadata when present, and the browser's download filename against synthetic Canvas display names, first-last variants, Canvas IDs, SIS user IDs, and SIS login IDs. It generates an anonymized version of each named-mode scenario too.
- **Preview consistency (AC-12).** The controller's preview is checked against the fixture answers. Extracted PDF text must include its target score, success rate, counted fraction, comparison sentence, counting rules, and each student's displayed result. The three-section case also checks the visible browser preview and downloads its PDF through the UI button.

The script reads CSVs only under `fixtures/` and removes its temporary PDF files after the audit. It exits with a nonzero status if a check fails.

## Manual PDF screen-reader checks

Before release, review a generated PDF with NVDA and Adobe Acrobat Reader on Windows, and with VoiceOver and a PDF reader on macOS:

- Confirm the document title is the assignment name and the reading order begins with the report title, followed by the success-rate heading and value once.
- Confirm the success-rate Figure is announced with its alternate text, and the target score and result sentence follow in a sensible order. The bar's `0%`, `100%`, and target labels should not be announced separately because they are artifacts.
- Navigate the student table and confirm it is announced as a table; each row receives its Student and other applicable column headers (Section, Score, Percent, Result). Check that headers are announced again on later pages.
