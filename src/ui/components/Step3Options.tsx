import { type RefObject, useId, useState } from 'react';
import type { AssignmentOption } from '../../app/controller';
import { message, ui } from '../../shared/messages';
import type {
  AppWarning,
  BlankPolicy,
  HeaderFields,
  ReportOptions,
  TargetMode,
} from '../../shared/types';
import { AlertTriangleIcon, ChevronDownIcon } from '../icons';
import { UI_MICRO } from '../text';
import { isValidDecimalString } from '../utils/decimalCompare';

export interface Step3OptionsProps {
  assignment: AssignmentOption;
  options: ReportOptions;
  targetEquivalent: string | null;
  targetWarnings: AppWarning[];
  headingRef: RefObject<HTMLHeadingElement | null>;
  onChangeOptions: (next: ReportOptions) => void;
  onChangeTargetMode: (mode: TargetMode) => void;
  onBackToAssignment: () => void;
}

export function Step3Options({
  assignment,
  options,
  targetEquivalent,
  targetWarnings,
  headingRef,
  onChangeOptions,
  onChangeTargetMode,
  onBackToAssignment,
}: Step3OptionsProps) {
  const [headerFieldsOpen, setHeaderFieldsOpen] = useState(false);

  const targetScoreId = useId();
  const targetScoreErrorId = useId();
  const targetScoreHelpId = useId();
  const targetRateId = useId();
  const targetRateErrorId = useId();
  const targetRateHelpId = useId();
  const anonymizeLabelId = useId();
  const anonymizeDescId = useId();
  const headerPanelId = useId();

  const targetTrimmed = options.targetValue.trim();
  const showTargetError = targetTrimmed.length === 0 || !isValidDecimalString(targetTrimmed);

  const scoreWarnings = targetWarnings.filter(
    (w) => w.code === 'target-below-zero' || w.code === 'target-above-possible',
  );
  const rateWarning = targetWarnings.find((w) => w.code === 'rate-out-of-range');
  const showRateError = rateWarning !== undefined;

  const filledHeaderCount = Object.values(options.headerFields).filter(
    (v) => typeof v === 'string' && v.trim().length > 0,
  ).length;

  let equivalentText: string | null = null;
  if (targetEquivalent !== null) {
    equivalentText =
      options.targetMode === 'points'
        ? ui.targets.equivalentPercent(targetEquivalent)
        : ui.targets.equivalentPoints(targetEquivalent);
  }

  function updateField<K extends keyof ReportOptions>(key: K, value: ReportOptions[K]) {
    onChangeOptions({ ...options, [key]: value });
  }

  function updateHeaderField(key: keyof HeaderFields, value: string) {
    onChangeOptions({
      ...options,
      headerFields: {
        ...options.headerFields,
        [key]: value,
      },
    });
  }

  return (
    <section aria-labelledby="step-3-heading">
      <div className="card">
        <div className="card__header">
          <h2 id="step-3-heading" ref={headingRef} tabIndex={-1} className="card__title">
            3. {ui.targets.heading}
          </h2>
        </div>

        <div className="form-stack">
          <div className="selected-assignment-bar">
            <div style={{ minWidth: 0 }}>
              <p className="selected-assignment-bar__label">{ui.assignment.columns.name}</p>
              <p className="selected-assignment-bar__name">{assignment.name}</p>
            </div>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={onBackToAssignment}
            >
              {UI_MICRO.changeShort}
            </button>
          </div>

          {/* Target score + points/percent toggle */}
          <div className="field">
            <label htmlFor={targetScoreId} className="field__label">
              {ui.targets.targetScore}
            </label>

            <div className="target-score-row">
              <div className="input-with-suffix">
                <input
                  id={targetScoreId}
                  type="text"
                  inputMode="decimal"
                  className={
                    showTargetError
                      ? 'text-input text-input--numeric text-input--with-suffix text-input--invalid'
                      : 'text-input text-input--numeric text-input--with-suffix'
                  }
                  value={options.targetValue}
                  onChange={(e) => updateField('targetValue', e.target.value)}
                  aria-invalid={showTargetError || undefined}
                  aria-describedby={
                    showTargetError
                      ? `${targetScoreErrorId} ${targetScoreHelpId}`
                      : targetScoreHelpId
                  }
                />
                <span className="input-suffix" aria-hidden="true">
                  {options.targetMode === 'points'
                    ? assignment.pointsPossible
                      ? `/ ${assignment.pointsPossible}`
                      : UI_MICRO.pointsUnitShort
                    : UI_MICRO.percentUnitShort}
                </span>
              </div>

              <div className="segmented" role="group" aria-label={UI_MICRO.targetScoreUnitGroup}>
                <button
                  type="button"
                  className={
                    options.targetMode === 'points'
                      ? 'segmented__btn segmented__btn--active'
                      : 'segmented__btn'
                  }
                  aria-pressed={options.targetMode === 'points'}
                  onClick={() => onChangeTargetMode('points')}
                >
                  {ui.targets.unitPoints}
                </button>
                <button
                  type="button"
                  className={
                    options.targetMode === 'percent'
                      ? 'segmented__btn segmented__btn--active'
                      : 'segmented__btn'
                  }
                  aria-pressed={options.targetMode === 'percent'}
                  disabled={assignment.pointsPossible === null}
                  onClick={() => onChangeTargetMode('percent')}
                >
                  {ui.targets.unitPercent}
                </button>
              </div>
            </div>

            {equivalentText && <p className="field__equivalent">{equivalentText}</p>}

            <p id={targetScoreHelpId} className="field__help">
              {ui.targets.targetScoreHelp}
            </p>

            {showTargetError && (
              <p id={targetScoreErrorId} className="field__error" role="alert">
                {message('bad-target')}
              </p>
            )}

            {scoreWarnings.map((warning) => (
              <div key={warning.code} className="alert alert--warning" role="status">
                <AlertTriangleIcon className="alert__icon" size={16} />
                <p className="alert__body">{message(warning.code, warning.params)}</p>
              </div>
            ))}
          </div>

          {/* Target class success rate */}
          <div className="field">
            <label htmlFor={targetRateId} className="field__label">
              {ui.targets.targetRate}
            </label>
            <div className="input-with-suffix">
              <input
                id={targetRateId}
                type="text"
                inputMode="decimal"
                className={
                  showRateError
                    ? 'text-input text-input--numeric text-input--short-suffix text-input--invalid'
                    : 'text-input text-input--numeric text-input--short-suffix'
                }
                value={options.targetRate}
                onChange={(e) => updateField('targetRate', e.target.value)}
                aria-invalid={showRateError || undefined}
                aria-describedby={
                  showRateError ? `${targetRateErrorId} ${targetRateHelpId}` : targetRateHelpId
                }
              />
              <span className="input-suffix" aria-hidden="true">
                {UI_MICRO.percentUnitShort}
              </span>
            </div>
            <p id={targetRateHelpId} className="field__help">
              {ui.targets.targetRateHelp}
            </p>
            {rateWarning && (
              <p id={targetRateErrorId} className="field__error" role="alert">
                {message(rateWarning.code, rateWarning.params)}
              </p>
            )}
          </div>

          {/* Anonymize toggle (ON by default) */}
          <div className="switch-row">
            <div className="switch-row__text">
              <span id={anonymizeLabelId} className="switch-row__label">
                {ui.targets.anonymize}
              </span>
              <p id={anonymizeDescId} className="switch-row__desc">
                {ui.targets.anonymizeHelp}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={options.anonymize}
              aria-labelledby={anonymizeLabelId}
              aria-describedby={anonymizeDescId}
              className="switch-btn"
              onClick={() => updateField('anonymize', !options.anonymize)}
            >
              <span className="switch-btn__text" aria-hidden="true">
                {options.anonymize ? UI_MICRO.switchOn : UI_MICRO.switchOff}
              </span>
              <span className="switch-btn__thumb" aria-hidden="true" />
            </button>
          </div>

          {/* Blank-score policy */}
          <fieldset className="fieldset">
            <legend className="fieldset__legend">{ui.targets.blanks}</legend>
            <div className="radio-group">
              {(
                [
                  { value: 'exclude', label: ui.targets.blanksExclude },
                  { value: 'zero', label: ui.targets.blanksZero },
                ] as { value: BlankPolicy; label: string }[]
              ).map((choice) => {
                const radioId = `blank-policy-${choice.value}`;
                return (
                  <label key={choice.value} htmlFor={radioId} className="radio-card">
                    <input
                      id={radioId}
                      type="radio"
                      name="blank-policy"
                      value={choice.value}
                      checked={options.blankPolicy === choice.value}
                      onChange={() => updateField('blankPolicy', choice.value)}
                      className="radio-card__input"
                    />
                    <span className="radio-card__title">{choice.label}</span>
                  </label>
                );
              })}
            </div>
            <p className="field__help" style={{ marginTop: '0.5rem' }}>
              {ui.targets.blanksHelp}
            </p>
          </fieldset>

          {/* Optional header fields disclosure */}
          <div className="disclosure">
            <button
              type="button"
              className="disclosure__trigger"
              aria-expanded={headerFieldsOpen}
              aria-controls={headerPanelId}
              onClick={() => setHeaderFieldsOpen((open) => !open)}
            >
              <span>
                <span className="disclosure__title">
                  {ui.targets.optionalHeading}
                  {filledHeaderCount > 0 ? ` (${filledHeaderCount})` : ''}
                </span>
                <span className="disclosure__sub">{ui.targets.optionalHelp}</span>
              </span>
              <ChevronDownIcon
                size={18}
                className={
                  headerFieldsOpen
                    ? 'disclosure__chevron disclosure__chevron--open'
                    : 'disclosure__chevron'
                }
              />
            </button>

            {headerFieldsOpen && (
              <div id={headerPanelId} className="disclosure__panel">
                <div className="field">
                  <label htmlFor="header-course" className="field__label">
                    {ui.targets.fields.course}
                  </label>
                  <input
                    id="header-course"
                    type="text"
                    className="text-input"
                    value={options.headerFields.course ?? ''}
                    onChange={(e) => updateHeaderField('course', e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="header-term" className="field__label">
                    {ui.targets.fields.term}
                  </label>
                  <input
                    id="header-term"
                    type="text"
                    className="text-input"
                    value={options.headerFields.term ?? ''}
                    onChange={(e) => updateHeaderField('term', e.target.value)}
                  />
                </div>

                <div className="field disclosure__full">
                  <label htmlFor="header-outcome" className="field__label">
                    {ui.targets.fields.outcome}
                  </label>
                  <input
                    id="header-outcome"
                    type="text"
                    className="text-input"
                    value={options.headerFields.outcome ?? ''}
                    onChange={(e) => updateHeaderField('outcome', e.target.value)}
                  />
                </div>

                <div className="field disclosure__full">
                  <label htmlFor="header-instructor" className="field__label">
                    {ui.targets.fields.instructor}
                  </label>
                  <input
                    id="header-instructor"
                    type="text"
                    className="text-input"
                    value={options.headerFields.instructor ?? ''}
                    onChange={(e) => updateHeaderField('instructor', e.target.value)}
                  />
                </div>

                <div className="field disclosure__full">
                  <label htmlFor="header-notes" className="field__label">
                    {ui.targets.fields.notes}
                  </label>
                  <textarea
                    id="header-notes"
                    className="textarea-input"
                    value={options.headerFields.notes ?? ''}
                    onChange={(e) => updateHeaderField('notes', e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
