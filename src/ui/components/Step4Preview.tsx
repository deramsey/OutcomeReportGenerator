import { type RefObject, useState } from 'react';
import { message, ui } from '../../shared/messages';
import type { CalcError, HeaderFields, Report } from '../../shared/types';
import { AlertCircleIcon, CheckIcon, DownloadIcon, XIcon } from '../icons';
import { isCalcError } from '../types';
import { SuccessRateBar } from './SuccessRateBar';

const PREVIEW_ROW_LIMIT = 10;

export interface Step4PreviewProps {
  preview: Report | CalcError | null;
  hasBlockingTargetError: boolean;
  isDownloading: boolean;
  downloadError: string | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onDownloadPdf: () => void;
}

const HEADER_FIELD_ORDER: (keyof HeaderFields)[] = [
  'course',
  'term',
  'outcome',
  'instructor',
  'notes',
];

function extractFractionFromSuccessRateText(report: Report): string {
  const prefix = `${report.successRateDisplay}%`;
  if (report.successRateText.startsWith(prefix)) {
    return report.successRateText.slice(prefix.length).trim();
  }
  return `(${report.met} of ${report.counted} students)`;
}

export function Step4Preview({
  preview,
  hasBlockingTargetError,
  isDownloading,
  downloadError,
  headingRef,
  onDownloadPdf,
}: Step4PreviewProps) {
  const [showAllRows, setShowAllRows] = useState(false);

  return (
    <section aria-labelledby="step-4-heading">
      <div className="file-summary-bar" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
        <h2
          id="step-4-heading"
          ref={headingRef}
          tabIndex={-1}
          className="section-heading"
          style={{ marginBottom: 0 }}
        >
          4. {ui.preview.heading}
        </h2>
        <p className="file-summary-bar__meta">{ui.preview.sourceNote}</p>
      </div>

      {preview === null && (
        <div className="report-card">
          <div className="empty-state">{ui.preview.updating}</div>
        </div>
      )}

      {preview !== null && isCalcError(preview) && (
        <div className="report-card">
          <div className="alert alert--error" role="alert">
            <AlertCircleIcon className="alert__icon" size={18} />
            <div className="alert__body">
              <p className="alert__title">{message(preview.code, preview.params)}</p>
            </div>
          </div>
        </div>
      )}

      {preview !== null && !isCalcError(preview) && (() => {
        const report = preview;
        const filledMeta = HEADER_FIELD_ORDER.filter((key) => {
          const val = report.headerFields[key];
          return typeof val === 'string' && val.trim().length > 0;
        });

        const totalRows = report.rows.length;
        const visibleRows = showAllRows
          ? report.rows
          : report.rows.slice(0, PREVIEW_ROW_LIMIT);
        const fractionText = extractFractionFromSuccessRateText(report);

        return (
          <div
            className="report-card"
            role="region"
            aria-label={ui.aria.reportPreviewRegion}
          >
            <div className="report-card__top">
              <div className="report-card__title-group">
                <h3 className="report-card__title">{report.title}</h3>
                <p className="report-card__target">{report.targetScoreText}</p>
              </div>

              <div className="report-card__download">
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={onDownloadPdf}
                  disabled={isDownloading || hasBlockingTargetError}
                  aria-busy={isDownloading || undefined}
                >
                  <DownloadIcon size={16} />
                  <span>
                    {isDownloading ? ui.preview.downloading : ui.preview.download}
                  </span>
                </button>
                <span className="report-card__filename" title={report.fileName}>
                  {report.fileName}
                </span>
              </div>
            </div>

            {downloadError && (
              <div className="alert alert--error" role="alert" style={{ marginTop: '1rem' }}>
                <AlertCircleIcon className="alert__icon" size={18} />
                <div className="alert__body">
                  <p className="alert__title">{downloadError}</p>
                </div>
              </div>
            )}

            {filledMeta.length > 0 && (
              <dl className="report-meta-grid">
                {filledMeta.map((key) => (
                  <div key={key}>
                    <dt className="report-meta__term">{ui.targets.fields[key]}</dt>
                    <dd className="report-meta__value">{report.headerFields[key]}</dd>
                  </div>
                ))}
              </dl>
            )}

            <div className="report-hero">
              <div className="report-hero__figure">
                <span className="report-hero__percent">{report.successRateDisplay}%</span>
                {fractionText && <span className="report-hero__fraction">{fractionText}</span>}
              </div>

              <span
                className={
                  report.targetMet
                    ? 'status-pill status-pill--met'
                    : 'status-pill status-pill--not-met'
                }
              >
                {report.targetMet ? (
                  <CheckIcon size={15} strokeWidth={2.5} />
                ) : (
                  <XIcon size={15} strokeWidth={2.5} />
                )}
                <span>
                  {report.targetMet ? ui.aria.targetMet : ui.aria.targetNotMet}
                </span>
              </span>
            </div>

            <SuccessRateBar report={report} />

            <p className="report-counting-rules">{report.countingRulesText}</p>

            <div
              className="table-wrap"
              tabIndex={0}
              role="region"
              aria-label={ui.preview.tableHeading}
            >
              <table className="report-table">
                <caption className="sr-only">{ui.aria.studentTableCaption}</caption>
                <thead>
                  <tr>
                    <th scope="col">{ui.preview.columns.student}</th>
                    {report.showSection && (
                      <th scope="col">{ui.preview.columns.section}</th>
                    )}
                    <th scope="col" className="report-table__num">
                      {ui.preview.columns.score}
                    </th>
                    <th scope="col" className="report-table__num">
                      {ui.preview.columns.percent}
                    </th>
                    <th scope="col" className="report-table__result">
                      {ui.preview.columns.result}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row, index) => (
                    <tr key={`${row.label}-${index}`}>
                      <td>{row.label}</td>
                      {report.showSection && <td>{row.section ?? '—'}</td>}
                      <td className="report-table__num">{row.score}</td>
                      <td className="report-table__num">{row.percent}</td>
                      <td className="report-table__result">
                        <span
                          className={
                            row.met
                              ? 'status-pill status-pill--sm status-pill--met'
                              : 'status-pill status-pill--sm status-pill--not-met'
                          }
                        >
                          {row.met ? (
                            <CheckIcon size={12} strokeWidth={2.5} />
                          ) : (
                            <XIcon size={12} strokeWidth={2.5} />
                          )}
                          <span>{row.met ? ui.preview.met : ui.preview.notMet}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="report-table-footer">
              <p className="tabular-nums">
                {totalRows > PREVIEW_ROW_LIMIT && !showAllRows
                  ? ui.preview.tableNote(visibleRows.length, totalRows)
                  : ui.aria.showingAllRows(totalRows)}
              </p>

              {totalRows > PREVIEW_ROW_LIMIT && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setShowAllRows((prev) => !prev)}
                >
                  {showAllRows
                    ? ui.aria.showFewerRows(PREVIEW_ROW_LIMIT)
                    : ui.aria.showAllRows(totalRows)}
                </button>
              )}
            </div>
          </div>
        );
      })()}
    </section>
  );
}
