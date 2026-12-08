import { ui } from '../../shared/messages';
import { AlertTriangleIcon, CheckIcon } from '../icons';
import { UI_MICRO } from '../text';
import type { StepId } from '../types';

export interface StepNavProps {
  currentStep: StepId;
  maxUnlockedStep: StepId;
  step1NeedsAttention: boolean;
  onSelectStep: (step: StepId) => void;
}

const STEP_LIST: { id: StepId; title: string; shortTitle: string }[] = [
  { id: 1, title: ui.steps.upload, shortTitle: ui.steps.upload },
  { id: 2, title: ui.steps.assignment, shortTitle: 'Assignment' },
  { id: 3, title: ui.steps.targets, shortTitle: 'Targets' },
  { id: 4, title: ui.steps.preview, shortTitle: 'Preview' },
];

export function StepNav({
  currentStep,
  maxUnlockedStep,
  step1NeedsAttention,
  onSelectStep,
}: StepNavProps) {
  return (
    <nav className="stepper" aria-label={UI_MICRO.stepperNavLabel}>
      <ol className="stepper__list">
        {STEP_LIST.map((step, index) => {
          const isCurrent = currentStep === step.id;
          const isLocked = step.id > maxUnlockedStep;
          const isCompleted = !isCurrent && !isLocked && step.id < currentStep;
          const needsAttention = step.id === 1 && step1NeedsAttention;

          const buttonClasses = ['stepper__button'];
          if (isCurrent) buttonClasses.push('stepper__button--current');
          else if (needsAttention) buttonClasses.push('stepper__button--attention');
          else if (isCompleted) buttonClasses.push('stepper__button--completed');

          const statusText = needsAttention
            ? UI_MICRO.stepStatus.attention
            : isCurrent
              ? UI_MICRO.stepStatus.current
              : isCompleted
                ? UI_MICRO.stepStatus.completed
                : UI_MICRO.stepStatus.locked;

          return (
            <li key={step.id} className="stepper__item">
              <button
                type="button"
                className={buttonClasses.join(' ')}
                disabled={isLocked}
                aria-disabled={isLocked || undefined}
                aria-current={isCurrent ? 'step' : undefined}
                onClick={() => onSelectStep(step.id)}
              >
                <span className="stepper__badge" aria-hidden="true">
                  {needsAttention ? (
                    <AlertTriangleIcon size={14} />
                  ) : isCompleted ? (
                    <CheckIcon size={14} strokeWidth={2.5} />
                  ) : (
                    step.id
                  )}
                </span>
                <span className="stepper__label">
                  <span className="stepper__label--full">{step.title}</span>
                  <span className="stepper__label--short">{step.shortTitle}</span>
                  <span className="sr-only">
                    {' '}
                    ({ui.stepLabel(step.id, 4, step.title)}, {statusText})
                  </span>
                </span>
              </button>

              {index < STEP_LIST.length - 1 && (
                <span
                  aria-hidden="true"
                  className={
                    step.id < maxUnlockedStep
                      ? 'stepper__connector stepper__connector--done'
                      : 'stepper__connector'
                  }
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
