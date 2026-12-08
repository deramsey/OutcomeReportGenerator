import Decimal from 'decimal.js';
import { create as createFont, type Font } from 'fontkit';
import PDFDocument from 'pdfkit';
import notoSymbolsUrl from './fonts/NotoSansSymbols2-Regular.ttf?inline';
import plexRegularUrl from './fonts/IBMPlexSans-Regular.ttf?inline';
import plexSemiboldUrl from './fonts/IBMPlexSans-SemiBold.ttf?inline';
import type { Report } from '../shared/types';
import { ui } from '../shared/messages';

const COLORS = {
  ink: '#172B3A',
  muted: '#4C5F6F',
  accent: '#006C67',
  track: '#E4EBEF',
  marker: '#784B00',
  rule: '#C9D4DC',
  header: '#18364F',
  stripe: '#F3F6F8',
  white: '#FFFFFF',
};

const PAGE = {
  width: 612,
  height: 792,
  margin: 44,
  footerHeight: 62,
};

const CONTENT_WIDTH = PAGE.width - PAGE.margin * 2;
const BAR_HEIGHT = 10;
const SUMMARY_BLOCK_HEIGHT = 110;
const CLASS_STATS_BLOCK_HEIGHT = 112;
const RATE_FIGURE_BLOCK_HEIGHT = 62;
type FontAlias = 'PlexRegular' | 'PlexSemibold' | 'NotoSymbols2';

type AccessibleCell = PDFKit.Mixins.CellOptions & { scope?: 'Column' };
type AccessibleTableOptions = PDFKit.Mixins.TableOptionsWithData & {
  headerRows: number;
  structParent: PDFKit.PDFStructureElement;
};

function decodeFont(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) {
    throw new Error('The embedded PDF font could not be decoded.');
  }

  const binary = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function loadTypeface(fontData: Uint8Array): Font {
  const typeface = createFont(fontData as Buffer);
  if ('fonts' in typeface) {
    throw new Error('A bundled PDF font unexpectedly contains a font collection.');
  }
  return typeface;
}

const FONT_DATA: Record<FontAlias, Uint8Array> = {
  PlexRegular: decodeFont(plexRegularUrl),
  PlexSemibold: decodeFont(plexSemiboldUrl),
  NotoSymbols2: decodeFont(notoSymbolsUrl),
};
const TYPEFACES: Record<FontAlias, Font> = {
  PlexRegular: loadTypeface(FONT_DATA.PlexRegular),
  PlexSemibold: loadTypeface(FONT_DATA.PlexSemibold),
  NotoSymbols2: loadTypeface(FONT_DATA.NotoSymbols2),
};

interface PreparedText {
  text: string;
  font: FontAlias;
}

function isControlCharacter(codePoint: number): boolean {
  return codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d;
}

function collapseSpaces(text: string): string {
  return text.replace(/[ \t]{2,}/gu, ' ').replace(/[ \t]*\n[ \t]*/gu, '\n');
}

function prepareText(
  text: string,
  preferred: Exclude<FontAlias, 'NotoSymbols2'>,
  allowFallback = true,
): PreparedText {
  const primary = TYPEFACES[preferred];
  const fallback = TYPEFACES.NotoSymbols2;
  const characters = [...text];
  const isSupported = (typeface: Font): boolean => characters.every((character) => {
    const codePoint = character.codePointAt(0);
    return codePoint === undefined || isControlCharacter(codePoint) || typeface.hasGlyphForCodePoint(codePoint);
  });

  if (isSupported(primary)) {
    return { text: collapseSpaces(text), font: preferred };
  }
  if (allowFallback && isSupported(fallback)) {
    return { text: collapseSpaces(text), font: 'NotoSymbols2' };
  }

  let supported = '';
  for (const character of characters) {
    const codePoint = character.codePointAt(0);
    if (codePoint === undefined || isControlCharacter(codePoint) || primary.hasGlyphForCodePoint(codePoint)) {
      supported += character;
    }
  }
  return { text: collapseSpaces(supported), font: preferred };
}

function barPosition(value: string): number {
  const percentage = new Decimal(value);
  if (!percentage.isFinite()) {
    throw new Error('The report contains an invalid percentage.');
  }
  const bounded = Decimal.max(0, Decimal.min(100, percentage));
  return bounded.div(100).times(CONTENT_WIDTH).toNumber();
}

function addText(
  document: PDFKit.PDFDocument,
  parent: PDFKit.PDFStructureElement,
  text: string,
  options: {
    size?: number;
    color?: string;
    font?: Exclude<FontAlias, 'NotoSymbols2'>;
    structure?: string;
    lineGap?: number;
    characterSpacing?: number;
  } = {},
): void {
  const prepared = prepareText(text, options.font ?? 'PlexRegular');
  if (!prepared.text) return;
  document
    .font(prepared.font)
    .fontSize(options.size ?? 10.5)
    .fillColor(options.color ?? COLORS.ink)
    .text(`${prepared.text} `, {
      width: CONTENT_WIDTH,
      lineGap: options.lineGap ?? 2,
      characterSpacing: options.characterSpacing,
      structParent: parent,
      structType: options.structure ?? 'P',
    });
}

function addPositionedText(
  document: PDFKit.PDFDocument,
  parent: PDFKit.PDFStructureElement,
  text: string,
  x: number,
  y: number,
  width: number,
  options: { size: number; color: string; font?: Exclude<FontAlias, 'NotoSymbols2'>; structure?: string },
): void {
  const prepared = prepareText(text, options.font ?? 'PlexRegular');
  if (!prepared.text) return;
  const flowX = document.x;
  const flowY = document.y;
  document
    .font(prepared.font)
    .fontSize(options.size)
    .fillColor(options.color)
    .text(`${prepared.text} `, x, y, {
      width,
      structParent: parent,
      structType: options.structure ?? 'P',
    });
  document.x = flowX;
  document.y = flowY;
}

function addArtifactRule(document: PDFKit.PDFDocument, y: number): void {
  document.markContent('Artifact', { type: 'Layout' });
  document
    .save()
    .lineWidth(0.7)
    .strokeColor(COLORS.rule)
    .moveTo(PAGE.margin, y)
    .lineTo(PAGE.width - PAGE.margin, y)
    .stroke()
    .restore();
  document.endMarkedContent();
}

function addFields(document: PDFKit.PDFDocument, section: PDFKit.PDFStructureElement, report: Report): void {
  const fields: [string, string | undefined][] = [
    [ui.targets.fields.course, report.headerFields.course],
    [ui.targets.fields.term, report.headerFields.term],
    [ui.targets.fields.outcome, report.headerFields.outcome],
    [ui.targets.fields.instructor, report.headerFields.instructor],
    [ui.targets.fields.notes, report.headerFields.notes],
  ];

  for (const [label, value] of fields) {
    if (value?.trim()) {
      addText(document, section, `${label}: ${value.trim()}`, {
        size: 10.5,
        color: COLORS.muted,
        lineGap: 0,
      });
    }
  }
}

function addSummary(
  document: PDFKit.PDFDocument,
  section: PDFKit.PDFStructureElement,
  report: Report,
): void {
  const top = document.y;
  const leftWidth = 282;
  const ratePrefix = `${report.successRateDisplay}%`;
  const successRateCounts = report.successRateText.startsWith(ratePrefix)
    ? report.successRateText.slice(ratePrefix.length).trimStart()
    : report.successRateText;

  addPositionedText(document, section, ui.pdf.successRate, PAGE.margin, top, leftWidth, {
    size: 10.5,
    color: COLORS.accent,
    font: 'PlexSemibold',
    structure: 'H2',
  });
  addPositionedText(document, section, `${report.successRateDisplay}%`, PAGE.margin, top + 14, leftWidth, {
    size: 36,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'P',
  });
  addPositionedText(document, section, successRateCounts, PAGE.margin, top + 58, leftWidth, {
    size: 10.5,
    color: COLORS.muted,
  });
  addPositionedText(document, section, report.targetScoreText, PAGE.margin, top + 74, leftWidth, {
    size: 11.5,
    color: COLORS.ink,
    font: 'PlexSemibold',
  });

  document.y = top + 96;
  addArtifactRule(document, document.y);
  document.y += 14;
}

function addClassStats(
  document: PDFKit.PDFDocument,
  section: PDFKit.PDFStructureElement,
  report: Report,
): void {
  addText(document, section, ui.pdf.classStats.heading, {
    size: 12,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'H2',
  });
  const top = document.y + 2;
  const gap = 24;
  const width = (CONTENT_WIDTH - gap) / 2;
  const stats = [
    [ui.pdf.classStats.mean, report.classStats.mean],
    [ui.pdf.classStats.median, report.classStats.median],
    [ui.pdf.classStats.high, report.classStats.high],
    [ui.pdf.classStats.low, report.classStats.low],
  ] as const;

  stats.forEach(([label, value], index) => {
    const column = index % 2;
    const row = Math.floor(index / 2);
    const x = PAGE.margin + column * (width + gap);
    const y = top + row * 40;
    addPositionedText(document, section, label, x, y, width, {
      size: 10.5,
      color: COLORS.accent,
      font: 'PlexSemibold',
    });
    addPositionedText(document, section, `${value} / ${report.pointsBasis}`, x, y + 14, width, {
      size: 18,
      color: COLORS.ink,
      font: 'PlexSemibold',
    });
  });

  document.y = top + 78;
  addArtifactRule(document, document.y);
  document.y += 14;
}

function addCalculationDetails(
  document: PDFKit.PDFDocument,
  section: PDFKit.PDFStructureElement,
  report: Report,
): void {
  addText(document, section, ui.pdf.calculationHeading, {
    size: 12,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'H2',
  });

  const componentNames = report.components.map(({ name }) => name);
  const visibleNames = componentNames.slice(0, 5);
  if (componentNames.length > visibleNames.length) {
    visibleNames.push(ui.pdf.componentsMore(componentNames.length - visibleNames.length));
  }
  addText(document, section, `${ui.pdf.componentsLabel}: ${visibleNames.join(', ')}`, {
    size: 10.5,
    color: COLORS.muted,
  });

  if (report.scoreSource === 'total') {
    addText(document, section, ui.pdf.overridesUsed(report.overridesUsed), {
      size: 10.5,
      color: COLORS.muted,
    });
  }
}

function addRateFigure(
  document: PDFKit.PDFDocument,
  section: PDFKit.PDFStructureElement,
  report: Report,
): void {
  const left = PAGE.margin;
  const top = document.y + 16;
  const successWidth = barPosition(report.successRateDisplay);
  const targetPosition = barPosition(report.targetRate);
  const markerX = Decimal.max(0, Decimal.min(CONTENT_WIDTH - 2, new Decimal(targetPosition).minus(1))).toNumber();
  const targetLabel = prepareText(`Target ${report.targetRate}%`, 'PlexRegular');
  document.font(targetLabel.font).fontSize(9.5).fillColor(COLORS.muted);
  const targetLabelWidth = Math.min(CONTENT_WIDTH, document.widthOfString(`${targetLabel.text} `));
  const targetLabelX = Math.max(
    left,
    Math.min(left + CONTENT_WIDTH - targetLabelWidth, left + markerX + 1 - targetLabelWidth / 2),
  );
  const zeroLabelWidth = document.widthOfString('0% ');
  const hundredLabelWidth = document.widthOfString('100% ');
  const figureOptions: { alt: string; bbox: [number, number, number, number] } = {
    alt: ui.pdf.barAlt(report.successRateDisplay, report.targetRate),
    bbox: [left, top, left + CONTENT_WIDTH, top + BAR_HEIGHT + 4],
  };
  const figure = document.struct(
    'Figure',
    figureOptions,
    () => {
      document.save();
      document.fillColor(COLORS.track).rect(left, top, CONTENT_WIDTH, BAR_HEIGHT).fill();
      if (successWidth > 0) {
        document.fillColor(COLORS.accent).rect(left, top, successWidth, BAR_HEIGHT).fill();
      }
      document.fillColor(COLORS.marker).rect(left + markerX, top - 3, 2, BAR_HEIGHT + 6).fill();
      document.restore();
    },
  );
  section.add(figure);

  document.markContent('Artifact', { type: 'Layout' });
  document
    .font(targetLabel.font)
    .fontSize(9.5)
    .fillColor(COLORS.muted)
    .text(`${targetLabel.text} `, targetLabelX, top - 14, {
      width: targetLabelWidth,
      height: 12,
      align: 'center',
      lineBreak: false,
    })
    .font('PlexRegular')
    .fontSize(9.5)
    .fillColor(COLORS.muted)
    .text('0% ', left, top + BAR_HEIGHT + 2, {
      width: zeroLabelWidth,
      height: 12,
      lineBreak: false,
    })
    .text('100% ', left + CONTENT_WIDTH - hundredLabelWidth, top + BAR_HEIGHT + 2, {
      width: hundredLabelWidth,
      height: 12,
      align: 'right',
      lineBreak: false,
    });
  document.endMarkedContent();

  document.x = PAGE.margin;
  document.y = top + BAR_HEIGHT + 22;
  addText(document, section, report.resultText, {
    size: 12,
    color: COLORS.ink,
    font: 'PlexSemibold',
  });
}

// PDFKit's table API cannot embed the fallback face in cell font settings.
function headerCell(text: string, align: 'left' | 'right' = 'left'): AccessibleCell {
  const prepared = prepareText(text, 'PlexSemibold', false);
  return {
    text: `${prepared.text} `,
    type: 'TH',
    scope: 'Column',
    align: { x: align, y: 'center' },
    backgroundColor: COLORS.header,
    textColor: COLORS.white,
    font: { src: prepared.font, family: prepared.font, size: 10.5 },
    padding: { top: 7, bottom: 7, left: 8, right: 8 },
    border: { top: 0, bottom: 0, left: 0, right: 0 },
  };
}

function bodyCell(
  text: string,
  align: 'left' | 'right' = 'left',
  nameCell = false,
  emphasized = false,
): AccessibleCell {
  const preferred = emphasized ? 'PlexSemibold' : 'PlexRegular';
  let prepared = prepareText(text, preferred, false);
  if (nameCell && !prepared.text.trim()) {
    prepared = prepareText('(name unavailable)', preferred);
  }
  return {
    text: `${prepared.text} `,
    type: 'TD',
    textColor: COLORS.ink,
    font: { src: prepared.font, family: prepared.font, size: 10.5 },
    align: { x: align, y: 'center' },
    padding: { top: 6, bottom: 6, left: 8, right: 8 },
    border: { top: 0, bottom: 0.5, left: 0, right: 0 },
    borderColor: { bottom: COLORS.rule },
  };
}

function addStudentTable(
  document: PDFKit.PDFDocument,
  section: PDFKit.PDFStructureElement,
  report: Report,
): void {
  const headers: AccessibleCell[] = [headerCell(ui.pdf.columns.student)];
  if (report.showSection) {
    headers.push(headerCell(ui.pdf.columns.section));
  }
  headers.push(headerCell(ui.pdf.columns.score, 'right'), headerCell(ui.pdf.columns.percent, 'right'));
  if (report.targetEnabled) headers.push(headerCell(ui.pdf.columns.result));

  const rows: (string | AccessibleCell)[][] = [headers];
  for (const row of report.rows) {
    const cells = [bodyCell(row.label, 'left', true)];
    if (report.showSection) {
      cells.push(bodyCell(row.section ?? ''));
    }
    cells.push(bodyCell(row.score, 'right'), bodyCell(row.percent, 'right'));
    if (report.targetEnabled) {
      cells.push(bodyCell(row.met ? ui.pdf.met : ui.pdf.notMet, 'left', false, !row.met));
    }
    rows.push(cells);
  }

  let widths: number[];
  if (report.targetEnabled) {
    widths = report.showSection ? [204, 104, 64, 78, 74] : [282, 72, 82, 88];
  } else {
    widths = report.showSection ? [246, 110, 70, 98] : [320, 92, 112];
  }
  const tableOptions: AccessibleTableOptions = {
    data: rows,
    columnStyles: widths,
    defaultStyle: {
      padding: { top: 6, bottom: 6, left: 8, right: 8 },
      border: { top: 0, bottom: 0.5, left: 0, right: 0 },
      borderColor: { bottom: COLORS.rule },
    },
    rowStyles: (rowIndex: number) =>
      rowIndex > 0 && rowIndex % 2 === 0 ? { backgroundColor: COLORS.stripe } : undefined,
    headerRows: 1,
    structParent: section,
  };
  document.table(tableOptions);
}

function baseName(fileName: string): string {
  const normalized = fileName.replace(/\\/gu, '/');
  return normalized.slice(normalized.lastIndexOf('/') + 1).replace(/^[A-Za-z]:/u, '');
}

function footerSourceLine(document: PDFKit.PDFDocument, report: Report): { text: string; font: FontAlias } {
  const generated = ui.pdf.generated(report.generatedDate);
  const sourceNames = report.sourceFiles.map(baseName).join(', ');
  const format = (names: string) => `${generated} · ${ui.pdf.sourceFiles(names)}`;
  const prepareLine = (names: string) => prepareText(format(names), 'PlexRegular');
  const fits = (names: string) => {
    const prepared = prepareLine(names);
    document.font(prepared.font).fontSize(9.5);
    return document.widthOfString(`${prepared.text} `) <= CONTENT_WIDTH;
  };

  if (fits(sourceNames)) {
    return prepareLine(sourceNames);
  }

  let low = 0;
  let high = sourceNames.length;
  while (low < high) {
    const midpoint = Math.ceil((low + high) / 2);
    if (fits(format(`${sourceNames.slice(0, midpoint)}...`))) {
      low = midpoint;
    } else {
      high = midpoint - 1;
    }
  }
  const text = format(`${sourceNames.slice(0, low)}...`);
  return prepareText(text, 'PlexRegular');
}

function addFooters(document: PDFKit.PDFDocument, report: Report): void {
  const pages = document.bufferedPageRange();
  for (let page = pages.start; page < pages.start + pages.count; page += 1) {
    document.switchToPage(page);
    const y = PAGE.height - PAGE.footerHeight + 8;
    document.markContent('Artifact', { type: 'Pagination', attached: ['Bottom'] });
    document
      .save()
      .lineWidth(0.7)
      .strokeColor(COLORS.rule)
      .moveTo(PAGE.margin, y)
      .lineTo(PAGE.width - PAGE.margin, y)
      .stroke()
      .restore();
    const sourceLine = footerSourceLine(document, report);
    const pageLine = prepareText(
      `${report.anonymized ? ui.pdf.anonymized : ui.pdf.named} · ${ui.pdf.page(page - pages.start + 1, pages.count)}`,
      'PlexRegular',
    );
    document
      .font(sourceLine.font)
      .fontSize(9.5)
      .fillColor(COLORS.muted)
      .text(`${sourceLine.text} `, PAGE.margin, y + 8, {
        width: CONTENT_WIDTH,
        height: 14,
        lineBreak: false,
      });
    document
      .font(pageLine.font)
      .fontSize(9.5)
      .fillColor(COLORS.muted)
      .text(`${pageLine.text} `, PAGE.margin, y + 25, {
        width: CONTENT_WIDTH,
        height: 14,
        lineBreak: false,
      });
    document.endMarkedContent();
  }
}

export async function renderReportTemplate(report: Report): Promise<Blob> {
  const pdfOptions: PDFKit.PDFDocumentOptions = {
    size: 'LETTER',
    margins: { top: 42, bottom: PAGE.footerHeight + 8, left: PAGE.margin, right: PAGE.margin },
    pdfVersion: '1.7',
    font: '', // The browser bundle has no default Helvetica; all text uses embedded local fonts.
    tagged: true,
    lang: ui.pdf.language,
    displayTitle: true,
    info: {
      Title: report.title,
      Author: ui.appName,
      Creator: ui.appName,
      Producer: ui.appName,
    },
    bufferPages: true,
  };
  Object.assign(pdfOptions, { subset: 'PDF/UA' }); // The published type declaration omits PDF/UA.
  const document = new PDFDocument(pdfOptions);
  // PDFKit's CIDSet omits composite-glyph components, which fails PDF/UA validation for diacritics.
  Object.assign(document, { subset: '1' });

  document.registerFont('PlexRegular', FONT_DATA.PlexRegular);
  document.registerFont('PlexSemibold', FONT_DATA.PlexSemibold);
  document.registerFont('NotoSymbols2', FONT_DATA.NotoSymbols2);
  const root = document.struct('Document');
  const section = document.struct('Sect');
  root.add(section);
  document.addStructure(root);

  addText(document, section, ui.appName.toUpperCase(), {
    size: 10.5,
    color: COLORS.accent,
    font: 'PlexSemibold',
    characterSpacing: 0.8,
  });
  addText(document, section, report.title, {
    size: 24,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'H1',
    lineGap: 1,
  });
  addFields(document, section, report);
  document.moveDown(0.1);

  addCalculationDetails(document, section, report);
  document.moveDown(0.1);

  const topSectionHeight = report.targetEnabled
    ? SUMMARY_BLOCK_HEIGHT + RATE_FIGURE_BLOCK_HEIGHT
    : CLASS_STATS_BLOCK_HEIGHT;
  if (document.y + topSectionHeight > document.page.maxY()) {
    document.addPage();
  }
  if (report.targetEnabled) {
    addSummary(document, section, report);
    addText(document, section, ui.pdf.comparison, {
      size: 11,
      color: COLORS.ink,
      font: 'PlexSemibold',
      structure: 'H2',
    });
    addRateFigure(document, section, report);
  } else {
    addClassStats(document, section, report);
  }
  document.moveDown(0.15);

  addText(document, section, ui.pdf.countingRules, {
    size: 10.5,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'H2',
  });
  addText(document, section, report.countingRulesText, {
    size: 10.5,
    color: COLORS.muted,
  });
  document.moveDown(0.15);

  addText(document, section, ui.pdf.tableHeading, {
    size: 14,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'H2',
  });
  addStudentTable(document, section, report);
  addFooters(document, report);

  const chunks: BlobPart[] = [];
  return new Promise((resolve, reject) => {
    document.on('data', (chunk: Uint8Array) => {
      const copy = new Uint8Array(chunk.length);
      copy.set(chunk);
      chunks.push(copy.buffer);
    });
    document.once('error', reject);
    document.once('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })));
    document.end();
  });
}
