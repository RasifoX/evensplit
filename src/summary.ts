import type { Store } from './db.js';
import { settle } from './settlement.js';
import { splitExpense } from './splitter.js';
import type { MemberRow, NetBalance, Transfer } from './types.js';

export interface MemberBalance {
  member: MemberRow;
  paid: number;
  owed: number;
  /** paid minus owed; positive means the group owes this member. */
  net: number;
}

export interface GroupSummary {
  balances: MemberBalance[];
  transfers: Transfer[];
}

/** Replay every expense in a group to get running balances and the payments to settle. */
export function summarize(store: Store, groupId: number): GroupSummary {
  const members = store.listMembers(groupId);
  const paid = new Map<number, number>(members.map((member) => [member.id, 0]));
  const owed = new Map<number, number>(members.map((member) => [member.id, 0]));

  for (const expense of store.listExpenses(groupId)) {
    const lines = store.getParts(expense.id).map((part) => ({
      memberId: part.member_id,
      value: part.value,
    }));
    paid.set(expense.payer_id, (paid.get(expense.payer_id) ?? 0) + expense.amount);
    for (const allocation of splitExpense(expense.amount, expense.method, lines)) {
      owed.set(allocation.memberId, (owed.get(allocation.memberId) ?? 0) + allocation.amount);
    }
  }

  const balances: MemberBalance[] = members.map((member) => {
    const memberPaid = paid.get(member.id) ?? 0;
    const memberOwed = owed.get(member.id) ?? 0;
    return { member, paid: memberPaid, owed: memberOwed, net: memberPaid - memberOwed };
  });

  const nets: NetBalance[] = balances.map((balance) => ({
    memberId: balance.member.id,
    amount: balance.net,
  }));

  return { balances, transfers: settle(nets) };
}
