export type SplitMethod = 'equal' | 'shares' | 'percent' | 'exact';

export const SPLIT_METHODS: readonly SplitMethod[] = ['equal', 'shares', 'percent', 'exact'];

/** One participant in a split. The meaning of `value` depends on the method:
 *  equal -> ignored, shares -> whole-number weight, percent -> a percentage,
 *  exact -> a fixed amount in minor units. */
export interface SplitLine {
  memberId: number;
  value: number;
}

export interface Allocation {
  memberId: number;
  amount: number;
}

/** Net position of a member. Positive means the group owes them. */
export interface NetBalance {
  memberId: number;
  amount: number;
}

export interface Transfer {
  from: number;
  to: number;
  amount: number;
}

export interface GroupRow {
  id: number;
  name: string;
  currency: string;
  created_at: string;
}

export interface MemberRow {
  id: number;
  group_id: number;
  name: string;
}

export interface ExpenseRow {
  id: number;
  group_id: number;
  description: string;
  payer_id: number;
  amount: number;
  method: SplitMethod;
  created_at: string;
}

export interface ExpensePartRow {
  id: number;
  expense_id: number;
  member_id: number;
  value: number;
}

export interface NewExpense {
  groupId: number;
  description: string;
  payerId: number;
  method: SplitMethod;
  amount: number;
  lines: SplitLine[];
}
