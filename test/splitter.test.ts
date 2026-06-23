import { describe, expect, it } from 'vitest';
import { apportion, splitExpense } from '../src/splitter.js';
import type { SplitLine } from '../src/types.js';

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function lines(values: readonly number[]): SplitLine[] {
  return values.map((value, i) => ({ memberId: i + 1, value }));
}

describe('apportion', () => {
  it('keeps an equal split within one unit across members', () => {
    const parts = apportion(100, [1, 1, 1]);
    expect(sum(parts)).toBe(100);
    const spread = Math.max(...parts) - Math.min(...parts);
    expect(spread).toBeLessThanOrEqual(1);
  });

  it('never loses or invents units for random equal splits', () => {
    for (let run = 0; run < 500; run++) {
      const total = randomInt(0, 1_000_000);
      const members = randomInt(1, 12);
      const parts = apportion(total, Array.from({ length: members }, () => 1));
      expect(parts).toHaveLength(members);
      expect(sum(parts)).toBe(total);
      expect(parts.every((p) => Number.isInteger(p) && p >= 0)).toBe(true);
    }
  });

  it('never loses or invents units for random weighted splits', () => {
    for (let run = 0; run < 500; run++) {
      const total = randomInt(0, 500_000);
      const members = randomInt(1, 10);
      const weights = Array.from({ length: members }, () => randomInt(0, 9));
      if (sum(weights) === 0) {
        weights[randomInt(0, members - 1)] = 1;
      }
      const parts = apportion(total, weights);
      expect(sum(parts)).toBe(total);
      // Members with zero weight never receive anything.
      parts.forEach((part, i) => {
        if (weights[i] === 0) {
          expect(part).toBe(0);
        }
      });
    }
  });

  it('rejects a zero total weight', () => {
    expect(() => apportion(100, [0, 0])).toThrow();
  });

  it('rejects a non-integer total', () => {
    expect(() => apportion(10.5, [1, 1])).toThrow();
  });

  it('rejects a negative total', () => {
    expect(() => apportion(-10, [1, 1])).toThrow();
  });

  it('hands leftover units to the largest remainders first', () => {
    expect(apportion(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(apportion(10, [1, 1, 1])).toEqual([4, 3, 3]);
    expect(apportion(7, [1, 2])).toEqual([2, 5]);
  });
});

describe('splitExpense', () => {
  it('splits equally and sums to the total', () => {
    for (let run = 0; run < 300; run++) {
      const total = randomInt(1, 200_000);
      const members = randomInt(1, 8);
      const result = splitExpense(total, 'equal', lines(Array.from({ length: members }, () => 1)));
      expect(sum(result.map((r) => r.amount))).toBe(total);
    }
  });

  it('splits by shares and sums to the total', () => {
    for (let run = 0; run < 300; run++) {
      const total = randomInt(1, 200_000);
      const shares = Array.from({ length: randomInt(1, 8) }, () => randomInt(1, 6));
      const result = splitExpense(total, 'shares', lines(shares));
      expect(sum(result.map((r) => r.amount))).toBe(total);
    }
  });

  it('splits by percentages that add to 100 and sums to the total', () => {
    for (let run = 0; run < 300; run++) {
      const total = randomInt(1, 200_000);
      // Split 100 into three whole percentages so the input is valid.
      const a = randomInt(0, 100);
      const b = randomInt(0, 100 - a);
      const c = 100 - a - b;
      const result = splitExpense(total, 'percent', lines([a, b, c]));
      expect(sum(result.map((r) => r.amount))).toBe(total);
    }
  });

  it('passes exact amounts through untouched', () => {
    const result = splitExpense(1000, 'exact', lines([250, 250, 500]));
    expect(result.map((r) => r.amount)).toEqual([250, 250, 500]);
  });

  it('ignores the value column for equal splits', () => {
    const withValues = splitExpense(900, 'equal', lines([5, 999, 0]));
    const withoutValues = splitExpense(900, 'equal', lines([1, 1, 1]));
    expect(withValues.map((r) => r.amount)).toEqual(withoutValues.map((r) => r.amount));
    expect(sum(withValues.map((r) => r.amount))).toBe(900);
  });

  it('rejects percentages that miss 100', () => {
    expect(() => splitExpense(1000, 'percent', lines([50, 40]))).toThrow();
  });

  it('rejects exact amounts that miss the total', () => {
    expect(() => splitExpense(1000, 'exact', lines([250, 250]))).toThrow();
  });

  it('rejects fractional shares', () => {
    expect(() => splitExpense(1000, 'shares', lines([1.5, 1]))).toThrow();
  });

  it('passes random exact splits through untouched and covers the total', () => {
    for (let run = 0; run < 300; run++) {
      const members = randomInt(1, 8);
      const amounts = Array.from({ length: members }, () => randomInt(0, 50_000));
      const total = sum(amounts);
      const result = splitExpense(total, 'exact', lines(amounts));
      expect(result.map((r) => r.amount)).toEqual(amounts);
    }
  });

  it('covers the total with fractional percentages', () => {
    const result = splitExpense(10_000, 'percent', lines([33.33, 33.33, 33.34]));
    expect(sum(result.map((r) => r.amount))).toBe(10_000);
  });

  it('keeps each allocation attached to its member', () => {
    const input: SplitLine[] = [
      { memberId: 7, value: 1 },
      { memberId: 3, value: 1 },
      { memberId: 5, value: 1 },
    ];
    const result = splitExpense(90, 'equal', input);
    expect(result.map((r) => r.memberId)).toEqual([7, 3, 5]);
    expect(sum(result.map((r) => r.amount))).toBe(90);
  });

  it('rejects negative values across every weighted method', () => {
    expect(() => splitExpense(100, 'shares', lines([-1, 2]))).toThrow();
    expect(() => splitExpense(100, 'percent', lines([-10, 110]))).toThrow();
    expect(() => splitExpense(100, 'exact', lines([-50, 150]))).toThrow();
  });

  it('rejects an empty participant list', () => {
    expect(() => splitExpense(100, 'equal', [])).toThrow();
  });
});
