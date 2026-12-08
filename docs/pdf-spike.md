# Tagged PDF spike

## Decision

Use PDFKit 0.21.0 with explicit structure tagging. The first-party tagged-output candidates did not pass the PDF/UA-1 check in the spike, so PDFKit's low-level structure API is used for the approved manual-tagging fallback.

| Candidate | Spike result |
| --- | --- |
| pdfmake 0.3.16 (`tagged: true`, PDF/UA subset) | Failed veraPDF UA-1: 57 unmarked-content checks failed under ISO 14289-1:2014 clause 7.1, test 3. |
| Chromium print-to-PDF (`tagged: true`) | Failed veraPDF UA-1; did not produce a clean tagged document. |
| `@react-pdf/renderer` 4.9.2 | The reviewed implementation/documentation did not expose native tagged PDF/UA output. |
| PDFKit 0.21.0 | A minimal explicitly structured probe passed veraPDF UA-1. The finished renderer passes on the synthetic and calculator-generated fixture reports. |

The renderer uses PDFKit's browser bundle and embedded IBM Plex Sans regular/semibold plus Noto Sans Symbols 2 fallback font files from `src/pdf/fonts/`. Every drawn string is checked against embedded font coverage; unsupported code points are omitted, repeated spaces collapsed, and a student name that becomes empty is shown as `(name unavailable)`. Noto Sans Symbols 2 is used only when it covers the full string; table cells use IBM Plex Sans because PDFKit cannot embed the fallback face cleanly there. PDF title metadata retains the exact Unicode assignment name. PDFKit's PDF/UA subset emits an incomplete optional CIDSet for composite glyphs, so the renderer suppresses that CIDSet while retaining the PDF/UA part metadata; embedded font programs and ToUnicode maps remain present. The standalone Vite browser bundle was executed in Chromium and generated a PDF with no external requests. There are no CDN/font-network requests or inline scripts. It sets the document title from the assignment, language from `ui.pdf.language`, neutral Author/Creator/Producer metadata, Figure alternate text from `ui.pdf.barAlt`, table header cells with column scope and repeated headers, and marks decorative rules, bar labels, and footer content as artifacts.

## Finished-renderer verification

The spike used veraPDF 1.30.4 with the locally extracted Java 21 runtime. The full fixture audit was run from PowerShell with:

```powershell
$base = Join-Path $env:TEMP 'outcome-report-pdf-spike'
$env:JAVA_HOME = Join-Path $base 'java\jdk-21.0.13.1+2-jre'
$env:Path = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:Path
$env:VERAPDF = Join-Path $base 'install\verapdf.bat'
node scripts/audit-pdfs.mjs
```

Result (veraPDF 1.30.4, `ua1`): 5 fixture cases correctly produced no PDF, all 19 downloaded PDFs matched their previews, all 17 anonymized PDFs passed the identifier audit, and all 19 passed PDF/UA-1. The matrix includes the `design-two-blank-policy` title containing U+1F5B3. The audit's exact veraPDF invocation is `verapdf --flavour ua1 --format xml <19 downloaded PDF paths>`. A separate mixed-script report containing Vietnamese, acute/diaeresis Latin, Cyrillic, Greek, unsupported CJK, and U+1F5B3 also passed `verapdf --flavour ua1 --format text`.

The final summary places the target score beneath the success-rate figure. Its bar has artifact-marked `0%`, `100%`, and target-rate labels, while the Figure alternate text describes the values for assistive technology. The result sentence is 12 pt semibold, and "Not met" table results use semibold for emphasis without color dependence.

The initial 300-row browser benchmark measured 80 ms for PDF rendering. PDFKit had been deep-merging the 208 KB font byte array once per table cell; table cells now reference the registered font names instead. A separately validated 300-row PDF is 531,380 bytes across 13 pages, repeats the table header on all 13 pages, and passes veraPDF UA-1. The final Playwright timing guard measured 76 ms for 300 rows.

Final recheck (2026-12-08): `node scripts/audit-pdfs.mjs` produced the expected no-PDF results for 5 error fixtures; all 19 PDFs matched previews, all 17 anonymized PDFs passed identifier checks, and all 19 passed veraPDF 1.30.4 PDF/UA-1.

```text
PASS ...\duplicate-student-quiz-70.pdf ua1
PASS ...\footer-path-probe.pdf ua1
PASS ...\long-notes-probe.pdf ua1
PASS ...\single-section-design-two-blank-policy.pdf ua1
PASS ...\single-section-essay-blanks-as-zero.pdf ua1
PASS ...\single-section-essay-named-order.pdf ua1
PASS ...\single-section-essay-percent-same-as-points.pdf ua1
PASS ...\single-section-essay-points-exclude.pdf ua1
PASS ...\single-section-essay-rate-equals-target-rate.pdf ua1
PASS ...\single-section-essay-score-equals-target.pdf ua1
PASS ...\single-section-quiz-decimal-trap-percent.pdf ua1
PASS ...\single-section-quiz-unrounded-rate-decides.pdf ua1
PASS ...\small-section-anon-hides-section.pdf ua1
PASS ...\small-section-named-shows-section.pdf ua1
PASS ...\symbol-title.pdf ua1
PASS ...\three-sections-matching-ids-project-35-points.pdf ua1
PASS ...\two-shells-mismatched-ids-lab1-choose-20.pdf ua1
PASS ...\two-shells-mismatched-ids-lab1-choose-25.pdf ua1
PASS ...\two-shells-mismatched-ids-midterm-confirmed-match.pdf ua1
```

Representative pages, including the symbol fallback, two-page section table, long notes, and truncated source footer, were rendered to PNG at 1.5× and visually inspected. The summary starts on page two when long notes consume page one, and the footer stays inside the page margins. Text extraction confirmed that anonymized output contains no student names or IDs; source names remain visible in both modes but are reduced to base names and constrained to the footer width. The title is the assignment name while Author, Creator, and Producer are all `Assignment Target Success Report`. The PDF filename remains the report's assignment-and-date filename.
