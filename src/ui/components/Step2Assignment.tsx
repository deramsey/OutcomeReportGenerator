import { type RefObject, useMemo, useState } from 'react';
import type { AssignmentOption } from '../../app/controller';
import { ui } from '../../shared/messages';
import { CheckIcon, SearchIcon, XIcon } from '../icons';
import { UI_MICRO } from '../text';

export interface Step2AssignmentProps {
  assignments: AssignmentOption[];
  selectedAssignmentKey: string;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onSelectAssignment: (assignmentKey: string) => void;
  onBack: () => void;
  onContinue: () => void;
}

export function Step2Assignment({
  assignments,
  selectedAssignmentKey,
  headingRef,
  onSelectAssignment,
  onBack,
  onContinue,
}: Step2AssignmentProps) {
  const [query, setQuery] = useState('');

  // Keep Canvas gradebook order while filtering by name.
  const filteredAssignments = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return assignments;
    return assignments.filter((item) => item.name.toLowerCase().includes(trimmed));
  }, [assignments, query]);

  const hasSelection = assignments.some((a) => a.key === selectedAssignmentKey);

  return (
    <section className="step-container" aria-labelledby="step-2-heading">
      <div className="card">
        <div className="card__header">
          <h2 id="step-2-heading" ref={headingRef} tabIndex={-1} className="card__title">
            2. {ui.assignment.heading}
          </h2>
          <p className="card__description">{ui.assignment.help}</p>
        </div>

        {assignments.length === 0 ? (
          <div className="empty-state">{UI_MICRO.noAssignmentsFound}</div>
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
                    aria-label={UI_MICRO.clearSearch}
                    onClick={() => setQuery('')}
                  >
                    <XIcon size={16} />
                  </button>
                )}
              </div>

              <p className="search-bar__count" role="status" aria-live="polite">
                {ui.assignment.results(filteredAssignments.length)}
              </p>
            </div>

            {filteredAssignments.length === 0 ? (
              <div className="empty-state">{ui.assignment.noResults}</div>
            ) : (
              <ul className="assignment-list" aria-label={ui.assignment.columns.name}>
                {filteredAssignments.map((assignment) => {
                  const isSelected = assignment.key === selectedAssignmentKey;

                  return (
                    <li key={assignment.key}>
                      <button
                        type="button"
                        className={
                          isSelected
                            ? 'assignment-option assignment-option--selected'
                            : 'assignment-option'
                        }
                        aria-pressed={isSelected}
                        onClick={() => onSelectAssignment(assignment.key)}
                      >
                        <span className="assignment-option__main">
                          <span className="assignment-option__name">{assignment.name}</span>
                        </span>

                        <span className="assignment-option__meta">
                          <span>
                            {ui.assignment.columns.points}:{' '}
                            {assignment.pointsPossible ?? '—'}
                          </span>
                          <span>
                            {ui.assignment.columns.scored}: {assignment.scoredCount}
                          </span>
                          {isSelected && (
                            <span className="status-pill status-pill--sm status-pill--met">
                              <CheckIcon size={13} strokeWidth={2.5} />
                              <span>{UI_MICRO.selected}</span>
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}

        <div className="card__footer">
          <button type="button" className="btn btn--secondary" onClick={onBack}>
            {ui.back}: {ui.steps.upload}
          </button>

          {hasSelection && (
            <button type="button" className="btn btn--primary" onClick={onContinue}>
              {ui.next}: {ui.steps.targets}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
