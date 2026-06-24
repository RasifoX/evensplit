import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import type { Store } from './db.js';
import { NotFoundError, ValidationError } from './errors.js';
import { parseMoney } from './money.js';
import { summarize } from './summary.js';
import { SPLIT_METHODS } from './types.js';
import type { MemberRow, SplitLine, SplitMethod } from './types.js';

export function createRouter(store: Store): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.render('index', { title: 'evensplit', groups: store.listGroups() });
  });

  router.post('/groups', (req, res) => {
    const body = req.body as Record<string, unknown>;
    try {
      const id = store.createGroup(String(body.name ?? ''), String(body.currency ?? 'USD'));
      res.redirect(`/groups/${id}`);
    } catch (err) {
      if (err instanceof ValidationError) {
        res.status(400).render('index', {
          title: 'evensplit',
          groups: store.listGroups(),
          error: err.message,
        });
        return;
      }
      throw err;
    }
  });

  router.get('/groups/:id', (req, res) => {
    renderGroup(res, store, parseId(req.params.id));
  });

  router.post('/groups/:id/members', (req, res) => {
    const groupId = parseId(req.params.id);
    const body = req.body as Record<string, unknown>;
    try {
      store.addMember(groupId, String(body.name ?? ''));
      res.redirect(`/groups/${groupId}`);
    } catch (err) {
      if (err instanceof ValidationError) {
        renderGroup(res, store, groupId, { error: err.message }, 400);
        return;
      }
      throw err;
    }
  });

  router.post('/groups/:id/expenses', (req, res) => {
    const groupId = parseId(req.params.id);
    const body = req.body as Record<string, unknown>;
    try {
      const method = parseMethod(body.method);
      store.addExpense({
        groupId,
        description: String(body.description ?? ''),
        payerId: Number(body.payerId),
        method,
        amount: parseMoney(String(body.amount ?? '')),
        lines: buildLines(body, method),
      });
      res.redirect(`/groups/${groupId}`);
    } catch (err) {
      if (err instanceof ValidationError) {
        renderGroup(res, store, groupId, { error: err.message }, 400);
        return;
      }
      throw err;
    }
  });

  router.get('/groups/:id/settle', (req, res) => {
    const groupId = parseId(req.params.id);
    const group = store.getGroup(groupId);
    const members = store.listMembers(groupId);
    res.render('settle', {
      title: `Settle ${group.name}`,
      group,
      summary: summarize(store, groupId),
      memberName: nameLookup(members),
    });
  });

  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof NotFoundError) {
      res.status(404).render('error', { title: 'Not found', status: 404, message: err.message });
      return;
    }
    if (err instanceof ValidationError) {
      res.status(400).render('error', { title: 'Bad request', status: 400, message: err.message });
      return;
    }
    console.error(err);
    res.status(500).render('error', {
      title: 'Server error',
      status: 500,
      message: 'Something went wrong.',
    });
  });

  return router;
}

function renderGroup(
  res: Response,
  store: Store,
  groupId: number,
  extra: Record<string, unknown> = {},
  status = 200,
): void {
  const group = store.getGroup(groupId);
  const members = store.listMembers(groupId);
  const lookup = nameLookup(members);
  const expenses = store.listExpenses(groupId).map((expense) => ({
    ...expense,
    payerName: lookup(expense.payer_id),
  }));

  res.status(status).render('group', {
    title: `${group.name} - evensplit`,
    group,
    members,
    expenses,
    summary: summarize(store, groupId),
    methods: SPLIT_METHODS,
    memberName: lookup,
    error: null,
    ...extra,
  });
}

function buildLines(body: Record<string, unknown>, method: SplitMethod): SplitLine[] {
  const selected = toArray(body.members)
    .map((raw) => Number(raw))
    .filter((id) => Number.isInteger(id) && id > 0);

  return selected.map((memberId) => {
    const raw = body[`value_${memberId}`];
    let value = 1;
    if (method === 'shares') {
      value = parseWholeNumber(raw, 'share');
    } else if (method === 'percent') {
      value = parseNonNegative(raw, 'percentage');
    } else if (method === 'exact') {
      value = parseMoney(String(raw ?? ''));
    }
    return { memberId, value };
  });
}

function nameLookup(members: readonly MemberRow[]): (id: number) => string {
  const byId = new Map(members.map((member) => [member.id, member.name]));
  return (id) => byId.get(id) ?? 'unknown';
}

function toArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (value === undefined || value === null) return [];
  return [String(value)];
}

function parseId(raw: string | undefined): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new NotFoundError('that page does not exist');
  }
  return id;
}

function parseMethod(raw: unknown): SplitMethod {
  const value = String(raw);
  if ((SPLIT_METHODS as readonly string[]).includes(value)) {
    return value as SplitMethod;
  }
  throw new ValidationError(`unknown split method: ${value}`);
}

function parseWholeNumber(raw: unknown, label: string): number {
  const value = Number(String(raw).trim());
  if (!Number.isInteger(value) || value < 0) {
    throw new ValidationError(`${label} must be a whole number of zero or more`);
  }
  return value;
}

function parseNonNegative(raw: unknown, label: string): number {
  const value = Number(String(raw).trim());
  if (!Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${label} must be zero or more`);
  }
  return value;
}
