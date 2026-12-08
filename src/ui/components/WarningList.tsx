import type { ControllerSnapshot } from '../../app/controller';
import { message, ui } from '../../shared/messages';
import type { AppWarning } from '../../shared/types';
import { AlertCircleIcon, AlertTriangleIcon, InfoIcon } from '../icons';
import { UI_MICRO } from '../text';

export interface WarningListProps {
  parseErrors?: ControllerSnapshot['parseErrors'];
  warnings?: AppWarning[];
  showHeading?: boolean;
}

export function WarningList({
  parseErrors = [],
  warnings = [],
  showHeading = false,
}: WarningListProps) {
  if (parseErrors.length === 0 && warnings.length === 0) {
    return null;
  }

  return (
    <div className="alert-stack">
      {showHeading && (
        <h3 className="file-summary-bar__heading">{ui.upload.warningsHeading}</h3>
      )}

      {parseErrors.map(({ fileName, error }, index) => {
        const text = message(error.code, { fileName, ...error.params });
        return (
          <div
            key={`parse-${error.code}-${fileName}-${index}`}
            className="alert alert--error"
            role="alert"
          >
            <AlertCircleIcon className="alert__icon" size={18} />
            <div className="alert__body">
              <p className="alert__title">
                <span className="alert__severity">{UI_MICRO.severityLabels.blocking}</span>
                {text}
              </p>
            </div>
          </div>
        );
      })}

      {warnings.map((warning, index) => {
        const text = message(warning.code, warning.params);
        const isBlocking = warning.severity === 'blocking';
        const isWarning = warning.severity === 'warning';
        const variantClass = isBlocking
          ? 'alert--blocking'
          : isWarning
            ? 'alert--warning'
            : 'alert--info';

        return (
          <div
            key={`warn-${warning.code}-${index}`}
            className={`alert ${variantClass}`}
            role={isBlocking ? 'alert' : 'status'}
          >
            {isBlocking ? (
              <AlertCircleIcon className="alert__icon" size={18} />
            ) : isWarning ? (
              <AlertTriangleIcon className="alert__icon" size={18} />
            ) : (
              <InfoIcon className="alert__icon" size={18} />
            )}
            <div className="alert__body">
              <p className="alert__title">
                <span className="alert__severity">
                  {UI_MICRO.severityLabels[warning.severity]}
                </span>
                {text}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
