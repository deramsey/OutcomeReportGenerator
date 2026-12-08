import { ui } from '../../shared/messages';
import type { Report } from '../../shared/types';
import { UI_MICRO } from '../text';
import { clampPercentString, compareDecimalStrings } from '../utils/decimalCompare';

export interface SuccessRateBarProps {
  report: Report;
}

export function SuccessRateBar({ report }: SuccessRateBarProps) {
  const fillPercent = clampPercentString(report.successRateDisplay);
  const targetPercent = clampPercentString(report.targetRate);

  const cmpLow = compareDecimalStrings(targetPercent, '12');
  const cmpHigh = compareDecimalStrings(targetPercent, '88');
  const markerAlignClass =
    cmpLow !== null && cmpLow < 0
      ? 'rate-bar__marker rate-bar__marker--align-start'
      : cmpHigh !== null && cmpHigh > 0
        ? 'rate-bar__marker rate-bar__marker--align-end'
        : 'rate-bar__marker';

  const barAriaLabel = `${ui.preview.barLabel(report.successRateDisplay, report.targetRate)}. ${report.resultText}`;

  return (
    <div className="rate-bar">
      <div className="rate-bar__visual" role="img" aria-label={barAriaLabel}>
        <div
          className={markerAlignClass}
          style={{ left: `${targetPercent}%` }}
          aria-hidden="true"
        >
          <span className="rate-bar__marker-tag">
            {UI_MICRO.targetMarker(report.targetRate)}
          </span>
          <span className="rate-bar__marker-line" />
        </div>

        <div className="bar-track" aria-hidden="true">
          <div
            className={
              report.targetMet ? 'bar-fill bar-fill--met' : 'bar-fill bar-fill--not-met'
            }
            style={{ width: `${fillPercent}%` }}
          />
        </div>

        <div className="rate-bar__scale" aria-hidden="true">
          <span>0%</span>
          <span>100%</span>
        </div>
      </div>

      <p className="rate-bar__result">{report.resultText}</p>
    </div>
  );
}
