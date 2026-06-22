import { describe, expect, it } from 'vitest';
import { formatMoney, parseMoney } from '../src/money.js';

describe('parseMoney', () => {
  it('reads whole and fractional amounts as minor units', () => {
    expect(parseMoney('12')).toBe(1200);
    expect(parseMoney('12.5')).toBe(1250);
    expect(parseMoney('12.34')).toBe(1234);
    expect(parseMoney('0.09')).toBe(9);
    expect(parseMoney('  7.00  ')).toBe(700);
  });

  it('reads zero and values with leading zeros', () => {
    expect(parseMoney('0')).toBe(0);
    expect(parseMoney('0.00')).toBe(0);
    expect(parseMoney('007.50')).toBe(750);
  });

  it('rejects junk, signs and stray separators', () => {
    for (const bad of ['', 'abc', '-5', '1.2.3', '.5', '5.', '1,50', '1e3']) {
      expect(() => parseMoney(bad)).toThrow();
    }
  });

  it('rejects more decimal places than the currency allows', () => {
    expect(() => parseMoney('1.234')).toThrow();
    expect(parseMoney('1.234', 3)).toBe(1234);
  });

  it('rejects amounts past the safe integer range', () => {
    expect(() => parseMoney('99999999999999999999')).toThrow();
  });

  it('round-trips through formatMoney', () => {
    for (const value of ['0.00', '1.05', '99.99', '1000.00']) {
      expect(formatMoney(parseMoney(value))).toBe(value);
    }
  });

  it('round-trips with a custom number of decimals', () => {
    expect(formatMoney(parseMoney('1.234', 3), 3)).toBe('1.234');
    expect(formatMoney(parseMoney('42', 0), 0)).toBe('42');
  });
});

describe('formatMoney', () => {
  it('pads fractional digits and keeps the sign', () => {
    expect(formatMoney(1234)).toBe('12.34');
    expect(formatMoney(5)).toBe('0.05');
    expect(formatMoney(0)).toBe('0.00');
    expect(formatMoney(-1500)).toBe('-15.00');
  });

  it('drops the decimal point when the currency has no minor units', () => {
    expect(formatMoney(1200, 0)).toBe('1200');
    expect(formatMoney(-1200, 0)).toBe('-1200');
  });
});
