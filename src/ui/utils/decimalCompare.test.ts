import { describe, expect, it } from 'vitest';
import {
  clampPercentString,
  compareDecimalStrings,
  isValidDecimalString,
} from './decimalCompare';

describe('decimalCompare', () => {
  it('validates decimal strings cleanly', () => {
    expect(isValidDecimalString('0')).toBe(true);
    expect(isValidDecimalString('70')).toBe(true);
    expect(isValidDecimalString('21.5')).toBe(true);
    expect(isValidDecimalString('-3.25')).toBe(true);
    expect(isValidDecimalString('.5')).toBe(true);
    expect(isValidDecimalString(' 100.00 ')).toBe(true);

    expect(isValidDecimalString('')).toBe(false);
    expect(isValidDecimalString('abc')).toBe(false);
    expect(isValidDecimalString('70%')).toBe(false);
    expect(isValidDecimalString('1.2.3')).toBe(false);
  });

  it('compares decimal strings accurately without float rounding', () => {
    expect(compareDecimalStrings('0', '0.00')).toBe(0);
    expect(compareDecimalStrings('-0', '0')).toBe(0);
    expect(compareDecimalStrings('21', '21.0')).toBe(0);
    expect(compareDecimalStrings('20.99999999999999999', '21')).toBe(-1);
    expect(compareDecimalStrings('21.00000000000000001', '21')).toBe(1);
    expect(compareDecimalStrings('-0.1', '0')).toBe(-1);
    expect(compareDecimalStrings('-5', '-2')).toBe(-1);
    expect(compareDecimalStrings('100', '99.9')).toBe(1);
    expect(compareDecimalStrings('bad', '10')).toBe(null);
  });

  it('clamps percentage strings to [0, 100]', () => {
    expect(clampPercentString('-10')).toBe('0');
    expect(clampPercentString('0')).toBe('0');
    expect(clampPercentString('78.4')).toBe('78.4');
    expect(clampPercentString('100.0')).toBe('100');
    expect(clampPercentString('125.5')).toBe('100');
    expect(clampPercentString('invalid')).toBe('0');
  });
});
