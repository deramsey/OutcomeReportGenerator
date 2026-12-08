import Decimal from 'decimal.js';
import PDFDocument from 'pdfkit';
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
    font?: string;
    structure?: string;
    lineGap?: number;
    characterSpacing?: number;
  } = {},
): void {
  document
    .font(options.font ?? 'PlexRegular')
    .fontSize(options.size ?? 10.5)
    .fillColor(options.color ?? COLORS.ink)
    .text(`${text} `, {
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
  options: { size: number; color: string; font?: string; structure?: string },
): void {
  const flowX = document.x;
  const flowY = document.y;
  document
    .font(options.font ?? 'PlexRegular')
    .fontSize(options.size)
    .fillColor(options.color)
    .text(`${text} `, x, y, {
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
  const columnGap = 24;
  const leftWidth = 282;
  const rightX = PAGE.margin + leftWidth + columnGap;
  const rightWidth = CONTENT_WIDTH - leftWidth - columnGap;

  addPositionedText(document, section, ui.pdf.successRate, PAGE.margin, top, leftWidth, {
    size: 10.5,
    color: COLORS.accent,
    font: 'PlexSemibold',
  });
  addPositionedText(document, section, `${report.successRateDisplay}%`, PAGE.margin, top + 14, leftWidth, {
    size: 36,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'H2',
  });
  addPositionedText(document, section, report.successRateText, PAGE.margin, top + 58, leftWidth, {
    size: 10.5,
    color: COLORS.muted,
  });
  addPositionedText(document, section, report.targetScoreText, rightX, top + 24, rightWidth, {
    size: 12,
    color: COLORS.ink,
    font: 'PlexSemibold',
  });

  document.y = top + 74;
  addArtifactRule(document, document.y);
  document.y += 14;
}

function addRateFigure(
  document: PDFKit.PDFDocument,
  section: PDFKit.PDFStructureElement,
  report: Report,
): void {
  const left = PAGE.margin;
  const top = document.y + 2;
  const successWidth = barPosition(report.successRateDisplay);
  const targetPosition = barPosition(report.targetRate);
  const markerX = Decimal.max(0, Decimal.min(CONTENT_WIDTH - 2, new Decimal(targetPosition).minus(1))).toNumber();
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

  document.y = top + BAR_HEIGHT + 8;
  addText(document, section, report.resultText, {
    size: 10.5,
    color: COLORS.ink,
  });
}

function headerCell(text: string, font: Uint8Array): AccessibleCell {
  return {
    text: `${text} `,
    type: 'TH',
    scope: 'Column',
    backgroundColor: COLORS.header,
    textColor: COLORS.white,
    font: { src: font, family: 'PlexSemibold', size: 10.5 },
    padding: { top: 7, bottom: 7, left: 8, right: 8 },
    border: { top: 0, bottom: 0, left: 0, right: 0 },
  };
}

function bodyCell(text: string, font: Uint8Array, align: 'left' | 'right' = 'left'): AccessibleCell {
  return {
    text: `${text} `,
    type: 'TD',
    textColor: COLORS.ink,
    font: { src: font, family: 'PlexRegular', size: 10.5 },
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
  regularFont: Uint8Array,
  semiboldFont: Uint8Array,
): void {
  const headers: AccessibleCell[] = [headerCell(ui.pdf.columns.student, semiboldFont)];
  if (report.showSection) {
    headers.push(headerCell(ui.pdf.columns.section, semiboldFont));
  }
  headers.push(
    headerCell(ui.pdf.columns.score, semiboldFont),
    headerCell(ui.pdf.columns.percent, semiboldFont),
    headerCell(ui.pdf.columns.result, semiboldFont),
  );

  const rows: (string | AccessibleCell)[][] = [headers];
  for (const row of report.rows) {
    const cells = [bodyCell(row.label, regularFont)];
    if (report.showSection) {
      cells.push(bodyCell(row.section ?? '', regularFont));
    }
    cells.push(
      bodyCell(row.score, regularFont, 'right'),
      bodyCell(row.percent, regularFont, 'right'),
      bodyCell(row.met ? ui.pdf.met : ui.pdf.notMet, regularFont),
    );
    rows.push(cells);
  }

  const widths = report.showSection ? [204, 104, 64, 78, 74] : [282, 72, 82, 88];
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

function addFooters(document: PDFKit.PDFDocument, report: Report): void {
  const pages = document.bufferedPageRange();
  for (let page = pages.start; page < pages.start + pages.count; page += 1) {
    document.switchToPage(page);
    const y = PAGE.height - PAGE.footerHeight + 8;
    const sources = report.anonymized ? '' : ` · ${ui.pdf.sourceFiles(report.sourceFiles.join(', '))}`;
    document.markContent('Artifact', { type: 'Pagination', attached: ['Bottom'] });
    document
      .save()
      .lineWidth(0.7)
      .strokeColor(COLORS.rule)
      .moveTo(PAGE.margin, y)
      .lineTo(PAGE.width - PAGE.margin, y)
      .stroke()
      .restore();
    document
      .font('PlexRegular')
      .fontSize(9.5)
      .fillColor(COLORS.muted)
      .text(`${ui.pdf.generated(report.generatedDate)}${sources} `, PAGE.margin, y + 8, {
        width: CONTENT_WIDTH,
        height: 14,
        lineBreak: false,
      });
    document
      .font('PlexRegular')
      .fontSize(9.5)
      .fillColor(COLORS.muted)
      .text(`${report.anonymized ? ui.pdf.anonymized : ui.pdf.named} · ${ui.pdf.page(page - pages.start + 1, pages.count)} `, PAGE.margin, y + 25, {
        width: CONTENT_WIDTH,
        height: 14,
        lineBreak: false,
      });
    document.endMarkedContent();
  }
}

export async function renderReportTemplate(report: Report): Promise<Blob> {
  const regularFont = decodeFont(plexRegularUrl);
  const semiboldFont = decodeFont(plexSemiboldUrl);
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

  document.registerFont('PlexRegular', regularFont);
  document.registerFont('PlexSemibold', semiboldFont);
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

  addSummary(document, section, report);
  addText(document, section, ui.pdf.comparison, {
    size: 11,
    color: COLORS.ink,
    font: 'PlexSemibold',
    structure: 'H2',
  });
  addRateFigure(document, section, report);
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
  addStudentTable(document, section, report, regularFont, semiboldFont);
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
