import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { seed } from '../server/seed.js';
import { localDate } from '../server/dates.js';

let server, base;
before(async () => {
  const db = openDb(':memory:');
  seed(db, { withHistory: false });
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function call(method, path, { token, body } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}
const login = async (username, pin) => (await call('POST', '/api/login', { body: { username, pin } })).data.token;

test('rejects a wrong PIN', async () => {
  const r = await call('POST', '/api/login', { body: { username: 'admin', pin: '0000' } });
  assert.equal(r.status, 401);
});

test('worker logs boxes and points are computed against the 480 target', async () => {
  const t = await login('ahmed', '1111');
  const stages = (await call('GET', '/api/stages', { token: t })).data;
  const taghreya = stages.find((s) => s.name === 'تغرية');
  assert.equal(taghreya.points_per_unit, 4);

  const r = await call('POST', '/api/entries', { token: t, body: { stage_id: taghreya.id, quantity: 30 } });
  assert.equal(r.status, 201);
  assert.equal(r.data.points, 120);

  const s = (await call('GET', '/api/summary', { token: t })).data;
  assert.equal(s.target, 480);
  assert.equal(s.points, 120);
  assert.equal(s.remaining, 360);
  assert.equal(s.percent, 25);
});

test('editing a stage does not change points already logged', async () => {
  const admin = await login('admin', '1234');
  const w = await login('sara', '3333');
  const stage = (await call('GET', '/api/stages', { token: w })).data.find((s) => s.name === 'تكسير علبة');
  await call('POST', '/api/entries', { token: w, body: { stage_id: stage.id, quantity: 10 } });
  await call('PUT', `/api/stages/${stage.id}`, { token: admin, body: { points_per_unit: 5 } });
  const s = (await call('GET', '/api/summary', { token: w })).data;
  assert.equal(s.points, 10);
});

test('workers cannot reach admin endpoints or log for other days', async () => {
  const w = await login('mohamed', '2222');
  assert.equal((await call('POST', '/api/stages', { token: w, body: { name: 'x', points_per_unit: 1 } })).status, 403);
  assert.equal((await call('GET', '/api/reports', { token: w })).status, 403);
  const stage = (await call('GET', '/api/stages', { token: w })).data[0];
  const r = await call('POST', '/api/entries', { token: w, body: { stage_id: stage.id, quantity: 1, work_date: '2020-01-01' } });
  assert.equal(r.status, 403);
});

test('admin adds a new stage, workers see it; stage with entries cannot be deleted', async () => {
  const admin = await login('admin', '1234');
  const created = await call('POST', '/api/stages', {
    token: admin,
    body: { name: 'تغليف', points_per_unit: 1.5, unit_label: 'كرتونة' }
  });
  assert.equal(created.status, 201);
  const dup = await call('POST', '/api/stages', { token: admin, body: { name: 'تغليف', points_per_unit: 2 } });
  assert.equal(dup.status, 409);

  const w = await login('mona', '4444');
  const r = await call('POST', '/api/entries', { token: w, body: { stage_id: created.data.id, quantity: 4 } });
  assert.equal(r.data.points, 6);
  const s = (await call('GET', '/api/summary', { token: w })).data;
  assert.equal(s.target, 240); // per-worker target override
  assert.equal((await call('DELETE', `/api/stages/${created.data.id}`, { token: admin })).status, 409);
});

test('report and CSV export', async () => {
  const admin = await login('admin', '1234');
  const today = localDate();
  const rep = (await call('GET', `/api/reports?from=${today}&to=${today}`, { token: admin })).data;
  const ahmed = rep.workers.find((x) => x.name.startsWith('أحمد'));
  assert.equal(ahmed.points, 120);
  assert.equal(ahmed.percent, 25);
  const csv = await call('GET', `/api/reports/export.csv?from=${today}&to=${today}`, { token: admin });
  assert.equal(csv.status, 200);
  assert.match(csv.data, /تغرية/);
});
