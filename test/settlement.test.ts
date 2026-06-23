import { describe, expect, it } from 'vitest';
import { settle } from '../src/settlement.js';
import type { NetBalance } from '../src/types.js';

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Build a set of balances that sum to zero: random values plus a closing entry. */
function balancedSet(members: number): NetBalance[] {
  const balances: NetBalance[] = [];
  let running = 0;
  for (let i = 0; i < members - 1; i++) {
    const amount = randomInt(-5000, 5000);
    running += amount;
    balances.push({ memberId: i + 1, amount });
  }
  balances.push({ memberId: members, amount: -running });
  return balances;
}

function applyTransfers(balances: readonly NetBalance[], transfers: ReturnType<typeof settle>): Map<number, number> {
  const net = new Map(balances.map((b) => [b.memberId, b.amount]));
  for (const transfer of transfers) {
    net.set(transfer.from, (net.get(transfer.from) ?? 0) + transfer.amount);
    net.set(transfer.to, (net.get(transfer.to) ?? 0) - transfer.amount);
  }
  return net;
}

describe('settle', () => {
  it('zeroes every balance and stays within members-1 transfers', () => {
    for (let run = 0; run < 500; run++) {
      const members = randomInt(1, 12);
      const balances = balancedSet(members);
      const transfers = settle(balances);

      expect(transfers.length).toBeLessThanOrEqual(members - 1);
      expect(transfers.every((t) => t.amount > 0)).toBe(true);
      expect(transfers.every((t) => Number.isInteger(t.amount))).toBe(true);
      expect(transfers.every((t) => t.from !== t.to)).toBe(true);

      const net = applyTransfers(balances, transfers);
      for (const value of net.values()) {
        expect(Math.abs(value)).toBe(0);
      }
    }
  });

  it('needs no transfers when everyone is already settled', () => {
    const transfers = settle([
      { memberId: 1, amount: 0 },
      { memberId: 2, amount: 0 },
    ]);
    expect(transfers).toEqual([]);
  });

  it('handles a single debtor paying a single creditor', () => {
    const transfers = settle([
      { memberId: 1, amount: -1500 },
      { memberId: 2, amount: 1500 },
    ]);
    expect(transfers).toEqual([{ from: 1, to: 2, amount: 1500 }]);
  });

  it('routes one debtor across several creditors in at most members-1 payments', () => {
    const balances: NetBalance[] = [
      { memberId: 1, amount: -900 },
      { memberId: 2, amount: 300 },
      { memberId: 3, amount: 300 },
      { memberId: 4, amount: 300 },
    ];
    const transfers = settle(balances);
    expect(transfers.length).toBeLessThanOrEqual(3);
    const net = applyTransfers(balances, transfers);
    for (const value of net.values()) {
      expect(Math.abs(value)).toBe(0);
    }
  });

  it('points both debtors at the single largest creditor', () => {
    const balances: NetBalance[] = [
      { memberId: 1, amount: 666 },
      { memberId: 2, amount: -333 },
      { memberId: 3, amount: -333 },
    ];
    const transfers = settle(balances);
    expect(transfers).toHaveLength(2);
    expect(transfers.every((t) => t.to === 1)).toBe(true);
    const net = applyTransfers(balances, transfers);
    for (const value of net.values()) {
      expect(value).toBe(0);
    }
  });

  it('rejects balances that do not cancel out', () => {
    expect(() => settle([
      { memberId: 1, amount: 100 },
      { memberId: 2, amount: -50 },
    ])).toThrow();
  });

  it('rejects fractional balances', () => {
    expect(() => settle([
      { memberId: 1, amount: 10.5 },
      { memberId: 2, amount: -10.5 },
    ])).toThrow();
  });
});
