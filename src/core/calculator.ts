import Decimal from 'decimal.js';
import type { CalculateReport } from '../shared/modules';
import { message } from '../shared/messages';
import type { Student } from '../shared/types';
import { collectReportScores, compareScores, describeClass } from './report-scores';
import { readDecimal, resolveReportSelection } from './report-selection';

function showSectionColumn(students: Student[], counted: { student: Student }[], anonymize: boolean): boolean {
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

function reportFileName(title: string, date: string): string {
  const printableTitle = Array.from(title).filter(char => char.charCodeAt(0) > 0x1f).join('');
  const safeTitle = printableTitle.replace(/\s*[<>:"/\\|?*]\s*/gu, ' - ').replace(/\s+/gu, ' ').trim();
  const stem = Array.from(safeTitle).slice(0, 56).join('').replace(/[. -]+$/u, '').replace(/^[. -]+/u, '');
  return stem ? `${stem} - ${date}.pdf` : `${date}.pdf`;
}

const compareNames = new Intl.Collator('en', { sensitivity: 'base' }).compare;

function describeTarget(
  points: Decimal,
  percent: Decimal,
  basis: Decimal,
  rate: Decimal,
  met: number,
  counted: number,
  D: typeof Decimal,
) {
  const numerator = new D(met).times(100);
  const targetNumerator = new D(rate).times(counted);
  const targetMet = numerator.gte(targetNumerator);
  const targetRate = rate.toFixed();
  const successRateDisplay = numerator.div(counted).toFixed(1);
  const difference = numerator.minus(targetNumerator).abs().div(counted).toFixed(1);
  const delta = !targetMet && difference === '0.0'
    ? 'less than 0.1 points below'
    : `${targetMet ? '+' : '-'}${difference} ${difference === '1.0' ? 'point' : 'points'}`;
  const targetScorePoints = points.toFixed();
  const targetScorePercent = percent.toFixed();
  return {
    targetScorePoints,
    targetScorePercent,
    targetScoreText: `Target score: ${targetScorePoints} of ${basis.toFixed()} ${basis.eq(1) ? 'point' : 'points'} (${targetScorePercent}%)`,
    successRateDisplay,
    successRateText: `${successRateDisplay}% (${met} of ${counted} ${counted === 1 ? 'student' : 'students'})`,
    targetRate,
    targetMet,
    resultText: `${targetMet ? 'Target met' : 'Target not met'}: ${successRateDisplay}% vs target ${targetRate}% (${delta})`,
  };
}

export const calculateReport: CalculateReport = (cls, options, today) => {
  const { useTotal, targetEnabled, anonymize, blankPolicy } = options;
  const selection = resolveReportSelection(cls, options);
  if ('code' in selection) return selection;
  const { items, basis, mixed, percentOnly } = selection;
  const target = targetEnabled ? readDecimal(options.targetValue) : null;
  const rate = targetEnabled ? readDecimal(options.targetRate) : null;
  if (targetEnabled && (target === null || rate === null || rate.lt(0) || rate.gt(100))) {
    return { code: 'bad-target', params: {} };
  }

  const scoreSource = useTotal ? 'total' : items.length > 1 ? 'average' : 'single';
  const scores = collectReportScores(cls, items, mixed, blankPolicy, target, rate);
  const { D, scale, blank, excused, nonNumeric } = scores;
  const counted = scores.rows.length;
  if (counted === 0) return { code: 'no-counted-students', params: { nonNumeric } };

  const ranked = [...scores.rows].sort((a, b) => compareScores(b, a));
  const classSummary = describeClass(ranked, scale, basis, D);
  const displayed = anonymize ? ranked : scores.rows.sort((a, b) => compareNames(a.student.sortName, b.student.sortName));
  const showSection = showSectionColumn(cls.students, displayed, anonymize);
  const inPoints = options.targetMode === 'points' && !percentOnly;
  const targetValue = target === null ? null : new D(target);
  const points = targetValue === null || inPoints ? targetValue : targetValue.times(basis).div(100);
  const percent = inPoints && targetValue !== null
    ? targetValue.times(100).div(basis).toDecimalPlaces(1)
    : targetValue;
  const threshold = points?.times(scale);
  let met = 0;
  let overridesUsed = 0;
  const rows = displayed.map(({ student, numerator, terms, usedOverride }, index) => {
    const metTarget = threshold === undefined ? null : numerator.gte(threshold.times(terms));
    if (metTarget) met++;
    if (useTotal && usedOverride) overridesUsed++;
    const divisor = scale.times(terms);
    const score = numerator.div(divisor);
    return {
      label: anonymize ? `Student ${index + 1}` : student.displayName,
      section: showSection ? student.section : null,
      score: scoreSource === 'average' ? score.toDecimalPlaces(1).toFixed() : score.toFixed(),
      percent: `${numerator.times(100).div(divisor.times(basis)).toFixed(1)}%`,
      met: metTarget,
      ...(useTotal ? { usedOverride } : {}),
    };
  });
  const targetSummary = points !== null && percent !== null && rate !== null
    ? describeTarget(points, percent, basis, rate, met, counted, D)
    : {
        targetScorePoints: '',
        targetScorePercent: '',
        targetScoreText: '',
        successRateDisplay: '',
        successRateText: '',
        targetRate: '',
        targetMet: null,
        resultText: message('report-class-average', { percent: classSummary.percent, count: counted }),
      };
  const title = scoreSource === 'average'
    ? message('report-average-title', { count: items.length })
    : items[0].assignment.name;
  const countingCode = scoreSource === 'average' ? 'report-average-counting' : 'report-counting';
  return {
    title,
    scoreSource,
    components: items.map(({ assignment, points }) => ({
      name: assignment.name, kind: assignment.kind, pointsPossible: points.toFixed(),
    })),
    overridesUsed,
    pointsBasis: basis.toFixed(),
    targetEnabled,
    classStats: classSummary.stats,
    headerFields: { ...options.headerFields },
    pointsPossible: basis.toFixed(),
    ...targetSummary,
    counted, met, excused, blank, nonNumeric,
    countingRulesText: message(`${countingCode}-${blankPolicy}`, { excused, blank, nonNumeric }),
    showSection,
    anonymized: anonymize,
    rows,
    sourceFiles: cls.files.map(file => file.fileName),
    generatedDate: today,
    fileName: reportFileName(title, today),
  };
};
