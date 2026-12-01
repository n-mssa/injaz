import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../server/db.js';
import { createApp } from '../server/app.js';
import { seed } from '../server/seed.js';
import { localDate } from '../server/dates.js';

let server, base, admin, sup, emps, stages, teams;
before(async () => {
  const db = openDb(':memory:');
  seed(db, { withHistory: false });
  server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  admin = await login('admin', '1234');
  sup = await login('supervisor', '5555');
  emps = (await call('GET', '/api/employees', { token: admin })).data;
  stages = (await call('GET', '/api/stages', { token: admin })).data;
  teams = (await call('GET', '/api/teams', { token: admin })).data;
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
async function login(username, pin) {
  return (await call('POST', '/api/login', { body: { username, pin } })).data.token;
}
const emp = (prefix) => emps.find((e) => e.name.startsWith(prefix));
const stage = (name) => stages.find((s) => s.name === name);
const today = localDate();

test('rejects a wrong PIN', async () => {
  assert.equal((await call('POST', '/api/login', { body: { username: 'admin', pin: '0000' } })).status, 401);
});

test('group entry: points are split equally and the group target is the sum of member targets', async () => {
  const teamA = teams.find((t) => t.name === 'مجموعة أ');
  const ids = teamA.members.map((m) => m.id);
  assert.equal(ids.length, 3);
  // 3 people, تغرية (4 pts) x 300 boxes = 1200 points
  const r = await call('POST', '/api/entries', {
    token: sup,
    body: { stage_id: stage('تغرية').id, quantity: 300, employee_ids: ids, team_id: teamA.id }
  });
  assert.equal(r.status, 201);
  assert.equal(r.data.points, 1200);
  assert.deepEqual(r.data.members.map((m) => m.share), [400, 400, 400]);

  const day = (await call('GET', `/api/day?date=${today}`, { token: sup })).data;
  const g = day.groups.find((x) => x.team_name === 'مجموعة أ');
  assert.equal(g.points, 1200);
  assert.equal(g.target, 1440); // 3 x 480
  assert.equal(g.percent, 83);
});

test('same members on another stage join the same group-shift', async () => {
  const teamA = teams.find((t) => t.name === 'مجموعة أ');
  await call('POST', '/api/entries', {
    token: sup,
    body: { stage_id: stage('تكسير علبة').id, quantity: 240, employee_ids: teamA.members.map((m) => m.id), team_id: teamA.id }
  });
  const day = (await call('GET', `/api/day?date=${today}`, { token: sup })).data;
  const g = day.groups.find((x) => x.team_name === 'مجموعة أ');
  assert.equal(g.entries.length, 2);
  assert.equal(g.points, 1440);
  assert.equal(g.percent, 100);
});

test('ad-hoc group with a part-timer; someone in two groups has their target split', async () => {
  const mona = emp('منى'); // part-time, 240
  const khaled = emp('خالد');
  const ahmed = emp('أحمد'); // already in مجموعة أ today
  const r = await call('POST', '/api/entries', {
    token: admin,
    body: { stage_id: stage('سيليكون يدوي').id, quantity: 100, employee_ids: [mona.id, khaled.id, ahmed.id] }
  });
  assert.equal(r.status, 201);
  const day = (await call('GET', `/api/day?date=${today}`, { token: admin })).data;
  const adhoc = day.groups.find((g) => !g.team_name);
  // mona 240 + khaled 480 + ahmed 480/2 (he is in two groups today)
  assert.equal(adhoc.target, 960);
  assert.deepEqual(adhoc.split_member_ids, [ahmed.id]);
  const a = day.groups.find((g) => g.team_name === 'مجموعة أ');
  assert.equal(a.target, 1200); // 480 + 480 + 480/2
});

test('reports: per group, per employee equal share, per stage', async () => {
  const rep = (await call('GET', `/api/reports?from=${today}&to=${today}`, { token: sup })).data;
  assert.equal(rep.groups.length, 2);
  const ahmed = rep.employees.find((e) => e.name.startsWith('أحمد'));
  // 400 + 80 + 200/3
  assert.equal(ahmed.points, 546.7);
  assert.equal(ahmed.target, 480);
  const csv = await call('GET', `/api/reports/export.csv?from=${today}&to=${today}`, { token: sup });
  assert.equal(csv.status, 200);
  assert.match(csv.data, /مجموعة أ/);
});

test('validation and permissions', async () => {
  const s = stage('تغرية').id;
  assert.equal((await call('POST', '/api/entries', { token: sup, body: { stage_id: s, quantity: 5, employee_ids: [] } })).status, 400);
  assert.equal((await call('POST', '/api/entries', { token: sup, body: { stage_id: s, quantity: 5, employee_ids: [99999] } })).status, 400);
  assert.equal((await call('POST', '/api/entries', { token: sup, body: { stage_id: s, quantity: 5, employee_ids: [emps[0].id], work_date: '2999-01-01' } })).status, 400);
  // supervisors log and view, but cannot change setup
  assert.equal((await call('POST', '/api/stages', { token: sup, body: { name: 'x', points_per_unit: 1 } })).status, 403);
  assert.equal((await call('POST', '/api/employees', { token: sup, body: { name: 'x' } })).status, 403);
  assert.equal((await call('GET', '/api/users', { token: sup })).status, 403);
});

test('editing a stage does not change points already logged', async () => {
  const before = (await call('GET', `/api/day?date=${today}`, { token: admin })).data.totals.points;
  await call('PUT', `/api/stages/${stage('تغرية').id}`, { token: admin, body: { points_per_unit: 10 } });
  const after = (await call('GET', `/api/day?date=${today}`, { token: admin })).data.totals.points;
  assert.equal(after, before);
});

test('admin manages saved groups', async () => {
  const r = await call('POST', '/api/teams', { token: admin, body: { name: 'مجموعة د', employee_ids: [emps[0].id, emps[1].id] } });
  assert.equal(r.status, 201);
  assert.equal(r.data.members.length, 2);
  const u = await call('PUT', `/api/teams/${r.data.id}`, { token: admin, body: { employee_ids: [emps[2].id] } });
  assert.equal(u.data.members.length, 1);
  assert.equal((await call('DELETE', `/api/teams/${r.data.id}`, { token: admin })).status, 200);
});

test('upgrades a v1 (per-person) database and keeps stages and admins', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'injaz-')), 'old.db');
  const old = new DatabaseSync(path);
  old.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, username TEXT, pin_hash TEXT, role TEXT, daily_target INTEGER, active INTEGER DEFAULT 1, created_at TEXT);
    CREATE TABLE stages (id INTEGER PRIMARY KEY, name TEXT UNIQUE, points_per_unit REAL, unit_label TEXT, description TEXT, sort_order INTEGER, active INTEGER DEFAULT 1, created_at TEXT, updated_at TEXT);
    CREATE TABLE entries (id INTEGER PRIMARY KEY, user_id INTEGER, stage_id INTEGER, quantity INTEGER, points_per_unit REAL, points REAL, work_date TEXT, note TEXT, created_by INTEGER, created_at TEXT);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER, expires_at TEXT);
    INSERT INTO settings VALUES ('shift_target', '450');
    INSERT INTO users VALUES (1, 'Boss', 'admin', 'x:y', 'admin', NULL, 1, NULL), (2, 'Worker A', 'wa', 'x:y', 'worker', 240, 1, NULL);
    INSERT INTO stages VALUES (1, 'تغرية', 4, 'علبة', NULL, 1, 1, NULL, NULL);
    INSERT INTO entries VALUES (1, 2, 1, 10, 4, 40, '2026-11-30', NULL, 2, NULL);
  `);
  old.close();
  const db = openDb(path);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM stages').get().n, 1);
  assert.equal(db.prepare("SELECT value FROM settings WHERE key='shift_target'").get().value, '450');
  assert.equal(db.prepare('SELECT username FROM users').all().map((u) => u.username).join(), 'admin');
  assert.deepEqual({ ...db.prepare('SELECT name, daily_target FROM employees').get() }, { name: 'Worker A', daily_target: 240 });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM entries').get().n, 0);
});
