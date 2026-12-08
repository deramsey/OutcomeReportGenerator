// Pure decimal-string validation and comparison helpers for UI input feedback.
// IMPORTANT: Never uses JavaScript floating-point numbers (`Number`, `parseFloat`) for scores or rates.
// All arithmetic (points <-> percent, success rates, target checks) lives in the shared calculator.

const DECIMAL_PATTERN = /^\s*([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))\s*$/;

interface NormalizedDecimal {
  negative: boolean;
  intPart: string;
  fracPart: string;
}

export function isValidDecimalString(raw: string): boolean {
  return DECIMAL_PATTERN.test(raw);
}

function normalizeDecimal(raw: string): NormalizedDecimal | null {
  const match = DECIMAL_PATTERN.exec(raw);
  if (!match) return null;

  const sign = match[1] ?? '+';
  const rawInt = match[2] ?? '0';
  const rawFrac = match[3] ?? match[4] ?? '';

  const intPart = rawInt.replace(/^0+/, '') || '0';
  const fracPart = rawFrac.replace(/0+$/, '');
  const isZero = intPart === '0' && fracPart === '';

  return {
    negative: !isZero && sign === '-',
    intPart,
    fracPart,
  };
}

/**
 * Exact comparison of two decimal strings without floating-point conversion.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b, or null if either string is not a valid decimal.
 */
export function compareDecimalStrings(a: string, b: string): -1 | 0 | 1 | null {
  const na = normalizeDecimal(a);
  const nb = normalizeDecimal(b);
  if (!na || !nb) return null;

  if (na.negative !== nb.negative) {
    return na.negative ? -1 : 1;
  }

  const magCmp = compareUnsigned(na, nb);
  if (magCmp === 0) return 0;
  return na.negative ? (magCmp === 1 ? -1 : 1) : magCmp;
}

function compareUnsigned(a: NormalizedDecimal, b: NormalizedDecimal): -1 | 0 | 1 {
  if (a.intPart.length !== b.intPart.length) {
    return a.intPart.length < b.intPart.length ? -1 : 1;
  }
  if (a.intPart !== b.intPart) {
    return a.intPart < b.intPart ? -1 : 1;
  }

  const maxFrac = Math.max(a.fracPart.length, b.fracPart.length);
  const fa = a.fracPart.padEnd(maxFrac, '0');
  const fb = b.fracPart.padEnd(maxFrac, '0');
  if (fa === fb) return 0;
  return fa < fb ? -1 : 1;
}

/**
 * Clamps a decimal string to the [0, 100] range purely via string comparison,
 * suitable for CSS percentage widths (e.g. progress bar fill and target marker).
 */
export function clampPercentString(raw: string): string {
  const normalized = normalizeDecimal(raw);
  if (!normalized) return '0';
  if (normalized.negative) return '0';

  const cmp100 = compareDecimalStrings(raw, '100');
  if (cmp100 === null) return '0';
  if (cmp100 > 0) return '100';

  return normalized.fracPart.length > 0
    ? `${normalized.intPart}.${normalized.fracPart}`
    : normalized.intPart;
}
