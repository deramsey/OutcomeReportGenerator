# Tagged PDF spike

## Decision

Use PDFKit 0.21.0 with explicit structure tagging. The first-party tagged-output candidates did not pass the PDF/UA-1 check in the spike, so PDFKit's low-level structure API is used for the approved manual-tagging fallback.

| Candidate | Spike result |
| --- | --- |
| pdfmake 0.3.16 (`tagged: true`, PDF/UA subset) | Failed veraPDF UA-1: 57 unmarked-content checks failed under ISO 14289-1:2014 clause 7.1, test 3. |
| Chromium print-to-PDF (`tagged: true`) | Failed veraPDF UA-1; did not produce a clean tagged document. |
| `@react-pdf/renderer` 4.9.2 | The reviewed implementation/documentation did not expose native tagged PDF/UA output. |
| PDFKit 0.21.0 | A minimal explicitly structured probe passed veraPDF UA-1. The finished renderer also passes on all three synthetic report fixtures. |

The renderer uses PDFKit's browser bundle and embedded IBM Plex Sans regular/semibold font files from `src/pdf/fonts/`. The standalone Vite browser bundle was executed in Chromium and generated a PDF with no external requests. There are no CDN/font-network requests or inline scripts. It sets the document title from the assignment, language from `ui.pdf.language`, neutral Author/Creator/Producer metadata, Figure alternate text from `ui.pdf.barAlt`, table header cells with column scope and repeated headers, and marks decorative rules and footer content as artifacts.

## Finished-renderer verification

The spike used veraPDF 1.30.4 with the locally extracted Java 21 runtime. From PowerShell, the exact UA-1 invocation pattern was:

```powershell
$base = Join-Path $env:TEMP 'outcome-report-pdf-spike'
$env:JAVA_HOME = Join-Path $base 'java\jdk-21.0.13.1+2-jre'
$env:Path = (Join-Path $env:JAVA_HOME 'bin') + ';' + $env:Path
$verapdf = Join-Path $base 'install\verapdf.bat'
Get-ChildItem (Join-Path $base 'renderer-output') -Filter '*.pdf' | ForEach-Object {
  Write-Output "=== $($_.Name) ==="
  & $verapdf --flavour ua1 --format text $_.FullName
}
```

Result:

```text
PASS ...\report-sample-named-sections.pdf ua1
PASS ...\report-sample-not-met.pdf ua1
PASS ...\report-sample.pdf ua1
```

The PDFs were rendered to PNG at 1.5× for visual inspection. All three are two-page letter-portrait reports; the table header repeats on page two. Text extraction confirmed that anonymized reports contain no names from the synthetic named fixture, and an identifying source-filename probe was omitted from anonymized output. Their title is the assignment name while Author, Creator, and Producer are all `Assignment Target Success Report`. The PDF filename remains the report's assignment-and-date filename.
