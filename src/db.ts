import Database from 'better-sqlite3';
import type { Database as SqliteDatabase } from 'better-sqlite3';
import { NotFoundError, ValidationError } from './errors.js';
import { splitExpense } from './splitter.js';
import type {
  ExpensePartRow,
  ExpenseRow,
  GroupRow,
  MemberRow,
  NewExpense,
} from './types.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  payer_id INTEGER NOT NULL REFERENCES members(id),
  amount INTEGER NOT NULL,
  method TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_parts (
  id INTEGER PRIMARY KEY,
  expense_id INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id INTEGER NOT NULL REFERENCES members(id),
  value REAL NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_members_group ON members(group_id);
CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_parts_expense ON expense_parts(expense_id);
`;

export class Store {
  private readonly db: SqliteDatabase;

  constructor(db: SqliteDatabase) {
    this.db = db;
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(SCHEMA);
  }

  static open(path: string): Store {
    return new Store(new Database(path));
  }

  close(): void {
    this.db.close();
  }

  createGroup(name: string, currency: string): number {
    const cleanName = name.trim();
    if (!cleanName) {
      throw new ValidationError('group name is required');
    }
    const code = currency.trim().toUpperCase() || 'USD';
    const info = this.db
      .prepare('INSERT INTO groups (name, currency) VALUES (?, ?)')
      .run(cleanName, code);
    return Number(info.lastInsertRowid);
  }

  listGroups(): GroupRow[] {
    return this.db
      .prepare('SELECT * FROM groups ORDER BY created_at DESC, id DESC')
      .all() as GroupRow[];
  }

  getGroup(id: number): GroupRow {
    const row = this.db.prepare('SELECT * FROM groups WHERE id = ?').get(id) as GroupRow | undefined;
    if (!row) {
      throw new NotFoundError(`group ${id} does not exist`);
    }
    return row;
  }

  addMember(groupId: number, name: string): number {
    this.getGroup(groupId);
    const cleanName = name.trim();
    if (!cleanName) {
      throw new ValidationError('member name is required');
    }
    const info = this.db
      .prepare('INSERT INTO members (group_id, name) VALUES (?, ?)')
      .run(groupId, cleanName);
    return Number(info.lastInsertRowid);
  }

  listMembers(groupId: number): MemberRow[] {
    return this.db
      .prepare('SELECT * FROM members WHERE group_id = ? ORDER BY id')
      .all(groupId) as MemberRow[];
  }

  listExpenses(groupId: number): ExpenseRow[] {
    return this.db
      .prepare('SELECT * FROM expenses WHERE group_id = ? ORDER BY id')
      .all(groupId) as ExpenseRow[];
  }

  getParts(expenseId: number): ExpensePartRow[] {
    return this.db
      .prepare('SELECT * FROM expense_parts WHERE expense_id = ? ORDER BY id')
      .all(expenseId) as ExpensePartRow[];
  }

  addExpense(input: NewExpense): number {
    this.getGroup(input.groupId);
    const description = input.description.trim();
    if (!description) {
      throw new ValidationError('expense description is required');
    }
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new ValidationError('expense amount must be a positive number');
    }
    if (input.lines.length === 0) {
      throw new ValidationError('choose at least one member to split between');
    }

    const memberIds = new Set(this.listMembers(input.groupId).map((member) => member.id));
    if (!memberIds.has(input.payerId)) {
      throw new ValidationError('payer must be a member of the group');
    }
    const seen = new Set<number>();
    for (const line of input.lines) {
      if (!memberIds.has(line.memberId)) {
        throw new ValidationError('every split line must reference a group member');
      }
      if (seen.has(line.memberId)) {
        throw new ValidationError('each member can appear in a split only once');
      }
      seen.add(line.memberId);
    }

    // Validate the split before touching the database so a bad expense (percentages
    // that miss 100, exact amounts that miss the total) is rejected, not stored.
    splitExpense(input.amount, input.method, input.lines);

    const insertExpense = this.db.prepare(
      'INSERT INTO expenses (group_id, description, payer_id, amount, method) VALUES (?, ?, ?, ?, ?)',
    );
    const insertPart = this.db.prepare(
      'INSERT INTO expense_parts (expense_id, member_id, value) VALUES (?, ?, ?)',
    );

    const write = this.db.transaction((): number => {
      const info = insertExpense.run(
        input.groupId,
        description,
        input.payerId,
        input.amount,
        input.method,
      );
      const expenseId = Number(info.lastInsertRowid);
      for (const line of input.lines) {
        insertPart.run(expenseId, line.memberId, line.value);
      }
      return expenseId;
    });

    return write();
  }
}
