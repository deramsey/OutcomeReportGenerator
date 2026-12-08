import Decimal from 'decimal.js';
import type { BlankPolicy, MergedClass, Score, Student } from '../shared/types';
import { readDecimal, type SelectedItem } from './report-selection';

interface CountedScore {
  student: Student;
  numerator: Decimal;
  terms: number;
  usedOverride: boolean;
}

interface SelectedCell {
  score: Score;
  value: Decimal | null;
}

function decimalSpan(value: Decimal | null): number {
  return value ? Math.max(0, value.e + 1) + value.dp() : 0;
}

function scoreWeights(items: SelectedItem[], mixed: boolean, D: typeof Decimal) {
  if (!mixed) return { scale: new D(1), weights: new Map(items.map(item => [item.assignment.key, new D(1)])) };
  // Weight mixed-basis scores by a common denominator, without dividing any of
  // the individual scores. This keeps later comparisons exact.
  const bases = [...new Map(items.map(item => [item.points.toFixed(), item.points])).values()];
  const scale = bases.reduce((product, points) => product.times(points), new D(1));
  const weightByBasis = new Map(bases.map((basis, index) => [
    basis.toFixed(),
    bases.reduce((weight, points, i) => i === index ? weight : weight.times(points), new D(100)),
  ]));
  return {
    scale,
    weights: new Map(items.map(item => [item.assignment.key, weightByBasis.get(item.points.toFixed())!])),
  };
}

export function collectReportScores(
  cls: MergedClass,
  items: SelectedItem[],
  mixed: boolean,
  blankPolicy: BlankPolicy,
  target: Decimal | null,
  rate: Decimal | null,
) {
  const selected = new Set(items.map(item => item.assignment.key));
  const cellsByStudent = new Map<string, SelectedCell[]>();
  let integerPlaces = 0;
  let decimalPlaces = 0;
  for (const score of cls.scores) {
    if (!selected.has(score.assignmentKey)) continue;
    const value = score.status === 'scored' ? readDecimal(score.value) : null;
    if (value) {
      integerPlaces = Math.max(integerPlaces, value.e + 1);
      decimalPlaces = Math.max(decimalPlaces, value.dp());
    }
    const cell = { score, value };
    const cells = cellsByStudent.get(score.canvasId);
    if (cells) cells.push(cell);
    else cellsByStudent.set(score.canvasId, [cell]);
  }

  const factorWidth = items.reduce((width, item) => width + decimalSpan(item.points), 0);
  const countWidth = String(cls.students.length).length + String(items.length).length;
  const D = Decimal.clone({
    precision: Math.max(40, factorWidth + integerPlaces + decimalPlaces +
      decimalSpan(target) + decimalSpan(rate) + countWidth * 4 + 12),
    rounding: Decimal.ROUND_HALF_UP,
  });
  const { scale, weights } = scoreWeights(items, mixed, D);
  const rows: CountedScore[] = [];
  let blank = 0;
  let excused = 0;
  let nonNumeric = 0;
  for (const student of cls.students) {
    const cells = cellsByStudent.get(student.canvasId);
    if (!cells) continue;
    let numerator = new D(0);
    let terms = 0;
    let usedOverride = false;
    let hasBlank = false;
    let hasExcused = false;
    for (const { score, value } of cells) {
      if (value !== null) {
        numerator = numerator.plus(weights.get(score.assignmentKey)!.times(value));
        terms++;
        usedOverride ||= score.usedOverride === true;
      } else if (score.status === 'blank') {
        hasBlank = true;
        if (blankPolicy === 'zero') terms++;
      } else if (score.status === 'excused') {
        hasExcused = true;
      }
    }
    if (terms > 0) rows.push({ student, numerator, terms, usedOverride });
    // For a single item, keep counting blanks included under the zero policy.
    if (hasBlank && (terms === 0 || items.length === 1)) blank++;
    else if (terms === 0 && hasExcused) excused++;
    else if (terms === 0) nonNumeric++;
  }
  return { D, scale, rows, blank, excused, nonNumeric };
}

export function compareScores(left: CountedScore, right: CountedScore): number {
  return left.numerator.times(right.terms).cmp(right.numerator.times(left.terms));
}

export function describeClass(scores: CountedScore[], scale: Decimal, basis: Decimal, D: typeof Decimal) {
  const byCount = new Map<number, Decimal>();
  for (const { numerator, terms } of scores) {
    byCount.set(terms, (byCount.get(terms) ?? new D(0)).plus(numerator));
  }
  // A student's divisor is the number of items they could use. Combine the
  // groups with a common integer factor for the class mean as well.
  const StatsDecimal = D.clone({
    precision: D.precision + [...byCount.keys()].reduce((digits, count) => digits + String(count).length, 0),
  });
  const factor = [...byCount.keys()].reduce((product, count) => product.times(count), new StatsDecimal(1));
  const sum = [...byCount].reduce(
    (total, [count, numerator]) => total.plus(factor.div(count).times(numerator)),
    new StatsDecimal(0),
  );
  const classDivisor = factor.times(scale).times(scores.length);
  const mid = Math.floor(scores.length / 2);
  const scoreValue = ({ numerator, terms }: CountedScore) => numerator.div(scale.times(terms));
  const firstMiddle = scores[mid - 1];
  const secondMiddle = scores[mid];
  const median = scores.length % 2 === 0
    ? firstMiddle.numerator.times(secondMiddle.terms).plus(secondMiddle.numerator.times(firstMiddle.terms))
      .div(scale.times(firstMiddle.terms).times(secondMiddle.terms).times(2))
    : scoreValue(secondMiddle);
  return {
    stats: {
      mean: sum.div(classDivisor).toFixed(1),
      median: median.toFixed(1),
      high: scoreValue(scores[0]).toFixed(1),
      low: scoreValue(scores[scores.length - 1]).toFixed(1),
    },
    percent: sum.times(100).div(classDivisor.times(basis)).toFixed(1),
  };
}
