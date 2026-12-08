// UI-local step and helper types.
// Controller and domain types come directly from `src/app/controller.ts` and `src/shared/types.ts`.

import type { CalcError, Report } from '../shared/types';

export type StepId = 1 | 2 | 3 | 4;

export function isCalcError(value: Report | CalcError | null): value is CalcError {
  return value !== null && 'code' in value && !('rows' in value);
}
