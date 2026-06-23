import { ValidationError } from './errors.js';
import type { NetBalance, Transfer } from './types.js';

interface Position {
  memberId: number;
  amount: number;
}

/**
 * Reduce a set of net balances to a short list of payments that settles everyone.
 * Each round the biggest creditor is paid by the biggest debtor, which clears at
 * least one member per payment, so the result never exceeds members-1 transfers and
 * applying it leaves every balance at zero.
 */
export function settle(balances: readonly NetBalance[]): Transfer[] {
  const ledger: Position[] = [];
  let sum = 0;
  for (const entry of balances) {
    if (!Number.isInteger(entry.amount)) {
      throw new ValidationError('balances must be integer minor units');
    }
    sum += entry.amount;
    if (entry.amount !== 0) {
      ledger.push({ memberId: entry.memberId, amount: entry.amount });
    }
  }
  if (sum !== 0) {
    throw new ValidationError(`net balances must cancel out, they are off by ${sum}`);
  }

  const transfers: Transfer[] = [];
  for (;;) {
    const creditor = pickExtreme(ledger, 1);
    const debtor = pickExtreme(ledger, -1);
    if (!creditor || !debtor) break;
    const pay = Math.min(creditor.amount, -debtor.amount);
    transfers.push({ from: debtor.memberId, to: creditor.memberId, amount: pay });
    creditor.amount -= pay;
    debtor.amount += pay;
  }
  return transfers;
}

/** The most positive (sign 1) or most negative (sign -1) open position, if any. */
function pickExtreme(ledger: readonly Position[], sign: 1 | -1): Position | undefined {
  let best: Position | undefined;
  for (const item of ledger) {
    const open = sign === 1 ? item.amount > 0 : item.amount < 0;
    if (open && (!best || item.amount * sign > best.amount * sign)) {
      best = item;
    }
  }
  return best;
}
