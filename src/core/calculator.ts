import Decimal from 'decimal.js';
import type { CalculateReport } from '../shared/modules';
import type { BlankPolicy, MergedClass, Report, Student } from '../shared/types';
import type { CalculationFailure } from './codes';
import { decimalLiteral } from './decimal-literal';

interface CountedScore {
  student: Student;
  score: Decimal;
}

function readDecimal(raw: string | null): Decimal | null {
  const value = raw?.trim();
  if (!value || !decimalLiteral.test(value)) return null;
  const decimal = new Decimal(value);
  return decimal.isFinite() ? decimal : null;
}

function collectScores(cls: MergedClass, assignmentKey: string, blankPolicy: BlankPolicy) {
  const scoresByStudent = new Map(
    cls.scores.filter(score => score.assignmentKey === assignmentKey).map(score => [score.canvasId, score]),
  );
  const countedScores: CountedScore[] = [];
  let excused = 0;
  let blank = 0;
  let nonNumeric = 0;
  for (const student of cls.students) {
    const cell = scoresByStudent.get(student.canvasId);
    // A missing cell means this assignment did not exist in the student's export.
    if (!cell) continue;
    switch (cell.status) {
      case 'blank':
        blank++;
        if (blankPolicy === 'zero') countedScores.push({ student, score: new Decimal(0) });
        break;
      case 'excused':
        excused++;
        break;
      case 'nonNumeric':
        nonNumeric++;
        break;
      case 'scored': {
        const score = readDecimal(cell.value);
        if (score === null) nonNumeric++;
        else countedScores.push({ student, score });
        break;
      }
    }
  }
  return { countedScores, excused, blank, nonNumeric };
}

function showSectionColumn(students: Student[], counted: CountedScore[], anonymize: boolean): boolean {
  const sections = new Map<string, number>();
  for (const { section } of students) {
    if (section !== null) sections.set(section, 0);
  }
  if (sections.size < 2) return false;
  if (!anonymize) return true;
  for (const { student: { section } } of counted) {
    if (section === null) return false;
    sections.set(section, (sections.get(section) ?? 0) + 1);
  }
  return [...sections.values()].every(count => count >= 5);
}

function countingRules(blankPolicy: BlankPolicy, excused: number, blank: number, nonNumeric: number): string {
  if (blankPolicy === 'zero') {
    return `Blank scores are counted as 0 (${blank} blank). Left out: ${excused} excused, ${nonNumeric} non-numeric.`;
  }
  return `Blank scores are not counted. Left out: ${excused} excused, ${blank} blank, ${nonNumeric} non-numeric.`;
}

function reportFileName(title: string, date: string): string {
  const printableTitle = Array.from(title).filter(char => char.charCodeAt(0) > 0x1f).join('');
  const safeTitle = printableTitle.replace(/\s*[<>:"/\\|?*]\s*/gu, ' - ').replace(/\s+/gu, ' ').trim();
  const stem = Array.from(safeTitle).slice(0, 56).join('').replace(/[. -]+$/u, '').replace(/^[. -]+/u, '');
  return stem ? `${stem} - ${date}.pdf` : `${date}.pdf`;
}

const compareNames = new Intl.Collator('en', { sensitivity: 'base' }).compare;

export const calculateReport: CalculateReport = (cls, options, today): Report | CalculationFailure => {
  const { assignmentKey, anonymize, blankPolicy, targetMode } = options;
  const assignment = cls.assignments.find(({ key }) => key === assignmentKey);
  if (!assignment) return { code: 'unknown-assignment', params: { assignmentKey } };
  const targetValue = readDecimal(options.targetValue);
  const rate = readDecimal(options.targetRate);
  if (targetValue === null || rate === null || rate.lt(0) || rate.gt(100)) {
    return { code: 'bad-target', params: {} };
  }

  const { countedScores, excused, blank, nonNumeric } = collectScores(cls, assignmentKey, blankPolicy);
  const counted = countedScores.length;
  if (counted === 0) return { code: 'no-counted-students', params: { nonNumeric } };
  const possible = readDecimal(assignment.pointsPossible);
  if (possible === null || possible.lte(0)) {
    return { code: 'no-points-possible', params: { assignment: assignment.name } };
  }

  // Reserve enough significant digits for the exact percent-to-points product
  // and the cross-multiplied rate comparison, even for long input decimals.
  const ExactDecimal = Decimal.clone({
    precision: Math.max(40, possible.sd() + targetValue.sd(), rate.sd() + String(counted).length + 10),
    rounding: Decimal.ROUND_HALF_UP,
  });
  const arithmeticPoints = new ExactDecimal(possible);
  const target = new ExactDecimal(targetValue);
  const targetPoints = targetMode === 'points' ? target : target.times(arithmeticPoints).div(100);
  const targetPercent = targetMode === 'percent'
    ? target
    : target.times(100).div(arithmeticPoints).toDecimalPlaces(1);
  const targetScorePoints = targetPoints.toFixed();
  const targetScorePercent = targetPercent.toFixed();
  const pointsPossible = possible.toFixed();
  const showSection = showSectionColumn(cls.students, countedScores, anonymize);

  countedScores.sort((a, b) => anonymize
    ? b.score.cmp(a.score)
    : compareNames(a.student.sortName, b.student.sortName));
  let met = 0;
  const rows = countedScores.map(({ student, score }, index) => {
    const meetsTarget = score.gte(targetPoints);
    if (meetsTarget) met++;
    return {
      label: anonymize ? `Student ${index + 1}` : student.displayName,
      section: showSection ? student.section : null,
      score: score.toFixed(),
      percent: `${new ExactDecimal(score).times(100).div(arithmeticPoints).toFixed(1)}%`,
      met: meetsTarget,
    };
  });

  const numerator = new ExactDecimal(met).times(100);
  const targetNumerator = new ExactDecimal(rate).times(counted);
  const targetMet = numerator.gte(targetNumerator);
  const targetRate = rate.toFixed();
  const successRateDisplay = numerator.div(counted).toFixed(1);
  const difference = numerator.minus(targetNumerator).abs().div(counted).toFixed(1);
  const delta = !targetMet && difference === '0.0'
    ? 'less than 0.1 points below'
    : `${targetMet ? '+' : '-'}${difference} ${difference === '1.0' ? 'point' : 'points'}`;
  const title = assignment.name;
  return {
    title,
    headerFields: { ...options.headerFields },
    pointsPossible,
    targetScorePoints,
    targetScorePercent,
    targetScoreText: `Target score: ${targetScorePoints} of ${pointsPossible} ${possible.eq(1) ? 'point' : 'points'} (${targetScorePercent}%)`,
    counted, met, excused, blank, nonNumeric,
    successRateDisplay,
    successRateText: `${successRateDisplay}% (${met} of ${counted} ${counted === 1 ? 'student' : 'students'})`,
    targetRate,
    targetMet,
    resultText: `${targetMet ? 'Target met' : 'Target not met'}: ${successRateDisplay}% vs target ${targetRate}% (${delta})`,
    countingRulesText: countingRules(blankPolicy, excused, blank, nonNumeric),
    showSection,
    anonymized: anonymize,
    rows,
    sourceFiles: cls.files.map(file => file.fileName),
    generatedDate: today,
    fileName: reportFileName(title, today),
  };
};
