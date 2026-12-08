# PDF report design

The report uses a quiet academic/institutional register: clear, data-first, printable, and legible without relying on color alone. It is a letter-portrait report with 44 pt side margins and a compact 62 pt footer.

## Type and hierarchy

IBM Plex Sans is bundled locally under its SIL Open Font License. Its technical, measured character suits a data-dense academic report, and the same family is used throughout to keep hierarchy calm and consistent. Regular and semibold files provide real weights; no synthetic bold or network-loaded font is used. Noto Sans Symbols 2 (also SIL Open Font License) is embedded as a fallback when it covers the complete drawn string. PDFKit's table renderer cannot embed that fallback cleanly in cells, so unsupported table glyphs are omitted there. Each rendered code point is checked; if neither embedded font supports it, it is omitted and repeated spaces are collapsed. Latin/Latin-extended, Cyrillic, and Greek characters supported by IBM Plex Sans are retained. If a student's name contains only unsupported characters, the table uses `(name unavailable)`. PDF title metadata retains the exact report title even when its drawn title needs glyph substitution or omission.

- 24 pt semibold assignment title, with natural wrapping for long titles.
- 36 pt semibold success-rate figure as the primary result.
- 10.5 pt body and table text, with semibold section labels and table headers.
- 9.5 pt footer text.

## Page structure

The first page begins with the report label, assignment title, and optional course/outcome metadata. A two-column summary pairs the prominent class success rate with the target score. A horizontal success-rate bar follows, with a separate target marker and written result so color is not the only signal. Counting rules precede the student-results table.

The table uses alternating light rows, restrained rules, right-aligned score/percentage columns and matching right-aligned numeric headers, and explicit Student, Section (when present), Score, Percent, and Result columns. Column headings repeat on later pages. The footer carries generation date, source-file basenames in both modes, anonymization status, and page count. Long source lists are truncated to the content width, and path components are never printed.

The summary block is moved to the next page when the remaining content area is too short to fit it, preventing long optional notes from colliding with the report summary.

## Palette and accessibility

Dark blue-black carries the main text; muted slate is reserved for supporting copy. Teal marks the success-rate bar and section labels, while a distinct ochre marker identifies the target. Pale blue-gray provides table striping and the bar track. All content is tagged in the PDF structure tree; the bar is a Figure with alternate text, the table has scoped column headers, and decorative rules/footer matter is artifact-marked. The document title and `en-US` language are set in the PDF metadata/catalog.
