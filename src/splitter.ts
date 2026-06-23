import { ValidationError } from './errors.js';
import type { Allocation, SplitLine, SplitMethod } from './types.js';

/**
 * Divide `total` minor units across the given weights using the largest-remainder
 * method. Every part is a whole number and the parts always add back up to `total`,
 * so no cents are invented or lost. Weights may be fractional (percentages) or whole
 * (shares); only their ratios matter.
 */
export function apportion(total: number, weights: readonly number[]): number[] {
  if (!Number.isInteger(total) || total < 0) {
    throw new ValidationError('total must be a non-negative integer number of minor units');
  }
  if (weights.length === 0) {
    throw new ValidationError('need at least one participant to split across');
  }

  let weightSum = 0;
  for (const weight of weights) {
    if (!Number.isFinite(weight) || weight < 0) {
      throw new ValidationError('weights must be finite and non-negative');
    }
    weightSum += weight;
  }
  if (weightSum <= 0) {
    throw new ValidationError('weights must add up to a positive value');
  }

  const parts = new Array<number>(weights.length);
  const remainder = new Array<number>(weights.length);
  let assigned = 0;
  for (let i = 0; i < weights.length; i++) {
    const exact = (total * (weights[i] as number)) / weightSum;
    const floor = Math.floor(exact);
    parts[i] = floor;
    remainder[i] = exact - floor;
    assigned += floor;
  }

  // Whatever is left after flooring is a small whole number of units (< participants).
  // Hand them out to the largest fractional remainders first, ties broken by larger
  // weight then lower index so the result is deterministic.
  let leftover = total - assigned;
  const order = [...parts.keys()].sort((a, b) => {
    const byRemainder = (remainder[b] as number) - (remainder[a] as number);
    if (byRemainder !== 0) return byRemainder;
    const byWeight = (weights[b] as number) - (weights[a] as number);
    if (byWeight !== 0) return byWeight;
    return a - b;
  });
  for (let k = 0; k < order.length && leftover > 0; k++) {
    const idx = order[k] as number;
    parts[idx] = (parts[idx] as number) + 1;
    leftover -= 1;
  }

  return parts;
}

/** Turn an expense total and a split method into the amount each member owes. */
export function splitExpense(total: number, method: SplitMethod, lines: readonly SplitLine[]): Allocation[] {
  if (lines.length === 0) {
    throw new ValidationError('an expense needs at least one participant');
  }

  switch (method) {
    case 'equal':
      return attach(lines, apportion(total, lines.map(() => 1)));

    case 'shares': {
      for (const line of lines) {
        if (!Number.isInteger(line.value) || line.value < 0) {
          throw new ValidationError('shares must be non-negative whole numbers');
        }
      }
      return attach(lines, apportion(total, lines.map((line) => line.value)));
    }

    case 'percent': {
      let sum = 0;
      for (const line of lines) {
        if (!Number.isFinite(line.value) || line.value < 0) {
          throw new ValidationError('percentages must be non-negative');
        }
        sum += line.value;
      }
      if (Math.abs(sum - 100) > 1e-6) {
        throw new ValidationError(`percentages must add up to 100 (got ${sum})`);
      }
      return attach(lines, apportion(total, lines.map((line) => line.value)));
    }

    case 'exact': {
      let sum = 0;
      for (const line of lines) {
        if (!Number.isInteger(line.value) || line.value < 0) {
          throw new ValidationError('exact amounts must be non-negative whole minor units');
        }
        sum += line.value;
      }
      if (sum !== total) {
        throw new ValidationError(`exact amounts must add up to the total (${total}), got ${sum}`);
      }
      return lines.map((line) => ({ memberId: line.memberId, amount: line.value }));
    }

    default: {
      const unreachable: never = method;
      throw new ValidationError(`unknown split method: ${String(unreachable)}`);
    }
  }
}

function attach(lines: readonly SplitLine[], amounts: readonly number[]): Allocation[] {
  return lines.map((line, i) => ({ memberId: line.memberId, amount: amounts[i] as number }));
}
