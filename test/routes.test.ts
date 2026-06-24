import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Database from 'better-sqlite3';
import { Store } from '../src/db.js';
import { createApp } from '../src/server.js';

let server: Server;
let base: string;
let store: Store;

beforeAll(async () => {
  store = new Store(new Database(':memory:'));
  const app = createApp(store);
  await new Promise<void>((resolve) => {
    server = app.listen(0, resolve);
  });
  const address = server.address() as AddressInfo;
  base = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  store.close();
});

function form(fields: Array<[string, string]>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of fields) {
    params.append(key, value);
  }
  return params;
}

async function post(path: string, fields: Array<[string, string]>): Promise<Response> {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: form(fields).toString(),
    redirect: 'manual',
  });
}

describe('web flow', () => {
  it('creates a group, adds members and an expense, and shows balances', async () => {
    const created = await post('/groups', [['name', 'Trip'], ['currency', 'EUR']]);
    expect(created.status).toBe(302);
    const location = created.headers.get('location') ?? '';
    expect(location).toMatch(/^\/groups\/\d+$/);
    const groupId = Number(location.split('/').pop());

    const ada = store.addMember(groupId, 'Ada');
    const bo = store.addMember(groupId, 'Bo');

    const expense = await post(`/groups/${groupId}/expenses`, [
      ['description', 'Dinner'],
      ['amount', '30.00'],
      ['payerId', String(ada)],
      ['method', 'equal'],
      ['members', String(ada)],
      ['members', String(bo)],
    ]);
    expect(expense.status).toBe(302);

    const page = await fetch(`${base}/groups/${groupId}`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Dinner');
    expect(html).toContain('Ada');
    // Ada paid 30 and owes 15, so the group owes her 15.00.
    expect(html).toContain('15.00');

    const settle = await fetch(`${base}/groups/${groupId}/settle`);
    expect(settle.status).toBe(200);
    const settleHtml = await settle.text();
    expect(settleHtml).toContain('Bo');
    expect(settleHtml).toContain('Ada');
  });

  it('rejects an unbalanced exact split with a 400', async () => {
    const created = await post('/groups', [['name', 'Flat'], ['currency', 'USD']]);
    const groupId = Number((created.headers.get('location') ?? '').split('/').pop());
    const one = store.addMember(groupId, 'One');
    const two = store.addMember(groupId, 'Two');

    const bad = await post(`/groups/${groupId}/expenses`, [
      ['description', 'Rent'],
      ['amount', '100.00'],
      ['payerId', String(one)],
      ['method', 'exact'],
      ['members', String(one)],
      ['members', String(two)],
      [`value_${one}`, '40.00'],
      [`value_${two}`, '40.00'],
    ]);
    expect(bad.status).toBe(400);
  });

  it('records a percent split and reports each balance', async () => {
    const created = await post('/groups', [['name', 'House'], ['currency', 'GBP']]);
    const groupId = Number((created.headers.get('location') ?? '').split('/').pop());
    const cal = store.addMember(groupId, 'Cal');
    const dev = store.addMember(groupId, 'Dev');

    const expense = await post(`/groups/${groupId}/expenses`, [
      ['description', 'Groceries'],
      ['amount', '50.00'],
      ['payerId', String(cal)],
      ['method', 'percent'],
      ['members', String(cal)],
      ['members', String(dev)],
      [`value_${cal}`, '25'],
      [`value_${dev}`, '75'],
    ]);
    expect(expense.status).toBe(302);

    const page = await fetch(`${base}/groups/${groupId}`);
    const html = await page.text();
    // Cal paid 50 and owes 25% (12.50), so the group owes Cal 37.50.
    expect(html).toContain('37.50');
  });

  it('records a shares split and reports each balance', async () => {
    const created = await post('/groups', [['name', 'Cabin'], ['currency', 'USD']]);
    const groupId = Number((created.headers.get('location') ?? '').split('/').pop());
    const eve = store.addMember(groupId, 'Eve');
    const fox = store.addMember(groupId, 'Fox');

    const expense = await post(`/groups/${groupId}/expenses`, [
      ['description', 'Cabin'],
      ['amount', '90.00'],
      ['payerId', String(eve)],
      ['method', 'shares'],
      ['members', String(eve)],
      ['members', String(fox)],
      [`value_${eve}`, '2'],
      [`value_${fox}`, '1'],
    ]);
    expect(expense.status).toBe(302);

    const page = await fetch(`${base}/groups/${groupId}`);
    const html = await page.text();
    // Eve owes two thirds of 90 (60.00) but paid all 90, so the group owes her 30.00.
    expect(html).toContain('30.00');
  });

  it('rejects an unknown split method with a 400', async () => {
    const created = await post('/groups', [['name', 'Method'], ['currency', 'USD']]);
    const groupId = Number((created.headers.get('location') ?? '').split('/').pop());
    const gil = store.addMember(groupId, 'Gil');

    const res = await post(`/groups/${groupId}/expenses`, [
      ['description', 'Odd'],
      ['amount', '10.00'],
      ['payerId', String(gil)],
      ['method', 'sideways'],
      ['members', String(gil)],
    ]);
    expect(res.status).toBe(400);
  });

  it('rejects an expense whose payer is not a member', async () => {
    const created = await post('/groups', [['name', 'Ghost'], ['currency', 'USD']]);
    const groupId = Number((created.headers.get('location') ?? '').split('/').pop());
    const han = store.addMember(groupId, 'Han');

    const res = await post(`/groups/${groupId}/expenses`, [
      ['description', 'Ghost'],
      ['amount', '10.00'],
      ['payerId', '999999'],
      ['method', 'equal'],
      ['members', String(han)],
    ]);
    expect(res.status).toBe(400);
  });

  it('re-renders the group list with a 400 when a group name is blank', async () => {
    const res = await post('/groups', [['name', '   '], ['currency', 'USD']]);
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('group name is required');
  });

  it('rejects an expense that lists the same member twice', async () => {
    const created = await post('/groups', [['name', 'Dup'], ['currency', 'USD']]);
    const groupId = Number((created.headers.get('location') ?? '').split('/').pop());
    const ann = store.addMember(groupId, 'Ann');
    const ben = store.addMember(groupId, 'Ben');

    const res = await post(`/groups/${groupId}/expenses`, [
      ['description', 'Taxi'],
      ['amount', '20.00'],
      ['payerId', String(ann)],
      ['method', 'equal'],
      ['members', String(ann)],
      ['members', String(ann)],
      ['members', String(ben)],
    ]);
    expect(res.status).toBe(400);
  });

  it('rejects a blank member name with a 400', async () => {
    const created = await post('/groups', [['name', 'Solo'], ['currency', 'USD']]);
    const groupId = Number((created.headers.get('location') ?? '').split('/').pop());
    const res = await post(`/groups/${groupId}/members`, [['name', '   ']]);
    expect(res.status).toBe(400);
  });

  it('returns 404 for a group that does not exist', async () => {
    const missing = await fetch(`${base}/groups/999999`);
    expect(missing.status).toBe(404);
  });
});
