import Decimal from 'decimal.js';
import type { Assignment, CalcError, MergedClass, ReportOptions } from '../shared/types';
import { decimalLiteral } from './decimal-literal';

export type ReportSelection = Pick<ReportOptions, 'assignmentKeys' | 'useTotal'>;

export interface SelectedItem {
  assignment: Assignment;
  points: Decimal;
}

export function readDecimal(raw: string | null): Decimal | null {
  const value = raw?.trim();
  if (!value || !decimalLiteral.test(value)) return null;
  const decimal = new Decimal(value);
  return decimal.isFinite() ? decimal : null;
}

export function resolveReportSelection(cls: MergedClass | null, selection: ReportSelection) {
  const keys = [...new Set(selection.useTotal ? ['total'] : selection.assignmentKeys)];
  const items: SelectedItem[] = [];
  const unknown = (assignmentKey: string): CalcError => ({ code: 'unknown-assignment', params: { assignmentKey } });
  if (keys.length === 0) return unknown('');
  for (const key of keys) {
    const assignment = cls?.assignments.find(assignment => assignment.key === key);
    if (!assignment || (assignment.kind === 'total') !== selection.useTotal) return unknown(key);
    const points = readDecimal(assignment.pointsPossible);
    if (!points || points.lte(0)) {
      return { code: 'no-points-possible', params: { assignment: assignment.name } } satisfies CalcError;
    }
    items.push({ assignment, points });
  }

  const mixed = items.some(item => !item.points.eq(items[0].points));
  const percentOnly = mixed || (items.length === 1 && items[0].assignment.kind !== 'assignment');
  return { items, mixed, percentOnly, basis: mixed ? new Decimal(100) : items[0].points };
}
