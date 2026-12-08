import { type RefObject, useMemo, useState } from 'react';
import { ui } from '../../shared/messages';
import type { AssignmentKind } from '../../shared/types';
import { InfoIcon, SearchIcon, XIcon } from '../icons';

export interface SelectableItem {
  key: string;
  kind: AssignmentKind;
  name: string;
  pointsPossible: string | null;
  scoredCount: number;
}

export interface Step2AssignmentProps {
  items: SelectableItem[];
  useTotal: boolean;
  selectedKeys: string[];
  headingRef: RefObject<HTMLHeadingElement | null>;
  onChangeUseTotal: (useTotal: boolean) => void;
  onToggleItem: (key: string) => void;
  onClearSelection: () => void;
  onBack: () => void;
  onContinue: () => void;
}

export function Step2Assignment({
  items,
  useTotal,
  selectedKeys,
  headingRef,
  onChangeUseTotal,
  onToggleItem,
  onClearSelection,
  onBack,
  onContinue,
}: Step2AssignmentProps) {
  const [query, setQuery] = useState('');

  const totalItem = useMemo(() => items.find((item) => item.kind === 'total') ?? null, [items]);
  const pickableItems = useMemo(
    () => items.filter((item) => item.kind !== 'total'),
    [items],
  );

  // Keep Canvas gradebook order while filtering by name.
  const filteredItems = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return pickableItems;
    return pickableItems.filter((item) => item.name.toLowerCase().includes(trimmed));
  }, [pickableItems, query]);

  const assignmentsGroup = useMemo(
    () => filteredItems.filter((item) => item.kind === 'assignment'),
    [filteredItems],
  );
  const categoriesGroup = useMemo(
    () => filteredItems.filter((item) => item.kind === 'category'),
    [filteredItems],
  );

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const validSelectedCount = useMemo(
    () => pickableItems.filter((item) => selectedSet.has(item.key)).length,
    [pickableItems, selectedSet],
  );

  const canContinue = useTotal ? totalItem !== null : validSelectedCount > 0;

  function renderItemList(groupItems: SelectableItem[], headingId: string) {
    return (
      <ul className="assignment-list" aria-labelledby={headingId}>
        {groupItems.map((item) => {
          const isSelected = selectedSet.has(item.key);
          const inputId = `select-item-${item.key}`;

          return (
            <li key={item.key}>
              <label
                htmlFor={inputId}
                className={
                  isSelected ? 'check-option check-option--selected' : 'check-option'
                }
              >
                <span className="check-option__left">
                  <input
                    id={inputId}
                    type="checkbox"
                    className="check-option__checkbox"
                    checked={isSelected}
                    onChange={() => onToggleItem(item.key)}
                  />
                  <span className="assignment-option__name">{item.name}</span>
                </span>

                <span className="assignment-option__meta">
                  <span>
                    {item.kind === 'category'
                      ? ui.assignment.categoryPointsLabel
                      : `${ui.assignment.columns.points}: ${item.pointsPossible ?? '—'}`}
                  </span>
                  <span>
                    {ui.assignment.columns.scored}: {item.scoredCount}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="step-container" aria-labelledby="step-2-heading">
      <div className="card">
        <div className="card__header">
          <h2 id="step-2-heading" ref={headingRef} tabIndex={-1} className="card__title">
            2. {ui.assignment.v2Heading}
          </h2>
          <p className="card__description">{ui.assignment.v2Help}</p>
        </div>

        {/* Source mode toggle: Choose assignments (default ON) vs Course total grade */}
        <div className="source-mode-card">
          <div className="source-mode-card__top">
            <span className="field__label" id="score-source-label">
              {ui.assignment.sourceLegend}
            </span>
            <div
              className="segmented"
              role="group"
              aria-labelledby="score-source-label"
            >
              <button
                type="button"
                className={
                  !useTotal
                    ? 'segmented__btn segmented__btn--active'
                    : 'segmented__btn'
                }
                aria-pressed={!useTotal}
                onClick={() => onChangeUseTotal(false)}
              >
                {ui.assignment.modeChooseItems}
              </button>
              <button
                type="button"
                className={
                  useTotal
                    ? 'segmented__btn segmented__btn--active'
                    : 'segmented__btn'
                }
                aria-pressed={useTotal}
                disabled={totalItem === null}
                onClick={() => onChangeUseTotal(true)}
              >
                {ui.assignment.modeUseTotal}
              </button>
            </div>
          </div>

          <p className="source-mode-card__hint">
            {totalItem === null
              ? ui.assignment.modeTotalUnavailable
              : ui.assignment.modeUseTotalHelp}
          </p>
        </div>

        {useTotal ? (
          <div className="alert alert--info" role="status">
            <InfoIcon className="alert__icon" size={18} />
            <div className="alert__body">
              <p className="alert__title">{ui.assignment.totalSelectedNote}</p>
              {totalItem && (
                <p className="alert__detail tabular-nums">
                  {ui.assignment.columns.scored}: {totalItem.scoredCount}
                </p>
              )}
            </div>
          </div>
        ) : pickableItems.length === 0 ? (
          <div className="empty-state">{ui.aria.noAssignmentsFound}</div>
        ) : (
          <>
            <div className="search-bar">
              <div className="search-input-wrap">
                <label htmlFor="assignment-search" className="sr-only">
                  {ui.assignment.searchLabel}
                </label>
                <SearchIcon className="search-input-wrap__icon" size={18} />
                <input
                  id="assignment-search"
                  type="search"
                  className="search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={ui.assignment.searchPlaceholder}
                  autoComplete="off"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    className="search-input-wrap__clear"
                    aria-label={ui.aria.clearSearch}
                    onClick={() => setQuery('')}
                  >
                    <XIcon size={16} />
                  </button>
                )}
              </div>

              <p className="search-bar__count" role="status" aria-live="polite">
                {ui.assignment.resultsItems(filteredItems.length)}
              </p>
            </div>

            <div className="selection-toolbar">
              <span className="selection-toolbar__count" role="status" aria-live="polite">
                {ui.assignment.selectedCount(validSelectedCount)}
              </span>

              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={onClearSelection}
                disabled={validSelectedCount === 0}
              >
                {ui.assignment.clearSelection}
              </button>
            </div>

            {validSelectedCount >= 2 && (
              <div className="alert alert--info" role="status" style={{ marginBottom: '1rem' }}>
                <InfoIcon className="alert__icon" size={18} />
                <p className="alert__body">{ui.assignment.averageNote(validSelectedCount)}</p>
              </div>
            )}

            {filteredItems.length === 0 ? (
              <div className="empty-state">{ui.assignment.noResults}</div>
            ) : (
              <div>
                {assignmentsGroup.length > 0 && (
                  <div className="assignment-group">
                    <h3 id="group-assignments-heading" className="assignment-group__heading">
                      {ui.assignment.groupAssignments}
                    </h3>
                    {renderItemList(assignmentsGroup, 'group-assignments-heading')}
                  </div>
                )}

                {categoriesGroup.length > 0 && (
                  <div className="assignment-group">
                    <h3 id="group-categories-heading" className="assignment-group__heading">
                      {ui.assignment.groupCategories}
                    </h3>
                    {renderItemList(categoriesGroup, 'group-categories-heading')}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        <div className="card__footer">
          <button type="button" className="btn btn--secondary" onClick={onBack}>
            {ui.back}: {ui.steps.upload}
          </button>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
            {!canContinue && (
              <span className="field__help">{ui.assignment.selectAtLeastOne}</span>
            )}
            <button
              type="button"
              className="btn btn--primary"
              onClick={onContinue}
              disabled={!canContinue}
            >
              {ui.next}: {ui.steps.targets}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
