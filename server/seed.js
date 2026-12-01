// Demo data only. No real production users here.
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { openDb, DEFAULT_DB_PATH, tx } from './db.js';
import { hashPin } from './auth.js';
import { localDate, addDays } from './dates.js';

export const DEMO_USERS = [
  { name: 'مدير تجريبي', username: 'admin', pin: '1234', role: 'admin' },
  { name: 'مشرف تجريبي', username: 'supervisor', pin: '5555', role: 'supervisor' }
];

export const DEMO_EMPLOYEES = [
  'أحمد', 'محمد', 'سارة', 'منى', 'خالد', 'ليلى', 'يوسف', 'هدى'
].map((n, i) => ({ name: `${n} (تجريبي)`, daily_target: i === 3 ? 240 : null }));

// index lists into DEMO_EMPLOYEES
export const DEMO_TEAMS = [
  { name: 'مجموعة أ', members: [0, 1, 2] },
  { name: 'مجموعة ب', members: [3, 4, 5] },
  { name: 'مجموعة ج', members: [6, 7] }
];

// Points per unit are placeholders except تغرية = 4 (from the brief). Edit them in the admin page.
export const DEMO_STAGES = [
  { name: 'سيليكون يدوي', points_per_unit: 2, unit_label: 'علبة' },
  { name: 'تغرية', points_per_unit: 4, unit_label: 'علبة' },
  { name: 'تكسير علبة', points_per_unit: 1, unit_label: 'علبة' }
];

export function seed(db, { withHistory = true } = {}) {
  tx(db, () => {
    const insUser = db.prepare('INSERT OR IGNORE INTO users (name, username, pin_hash, role) VALUES (?, ?, ?, ?)');
    for (const u of DEMO_USERS) insUser.run(u.name, u.username, hashPin(u.pin), u.role);

    const insEmp = db.prepare('INSERT OR IGNORE INTO employees (name, daily_target) VALUES (?, ?)');
    for (const e of DEMO_EMPLOYEES) insEmp.run(e.name, e.daily_target);
    const empId = (i) => db.prepare('SELECT id FROM employees WHERE name = ?').get(DEMO_EMPLOYEES[i].name).id;

    const insTeam = db.prepare('INSERT OR IGNORE INTO teams (name) VALUES (?)');
    const insTM = db.prepare('INSERT OR IGNORE INTO team_members (team_id, employee_id) VALUES (?, ?)');
    for (const t of DEMO_TEAMS) {
      insTeam.run(t.name);
      const tid = db.prepare('SELECT id FROM teams WHERE name = ?').get(t.name).id;
      t.members.forEach((m) => insTM.run(tid, empId(m)));
    }

    if (!db.prepare('SELECT COUNT(*) AS n FROM stages').get().n) {
      const insStage = db.prepare('INSERT INTO stages (name, points_per_unit, unit_label, sort_order) VALUES (?, ?, ?, ?)');
      DEMO_STAGES.forEach((s, i) => insStage.run(s.name, s.points_per_unit, s.unit_label, i + 1));
    }

    if (!withHistory) return;
    // A few past shifts so the reports have something to show.
    const stages = db.prepare('SELECT id, points_per_unit FROM stages WHERE active = 1').all();
    const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id").get();
    const insEntry = db.prepare(
      'INSERT INTO entries (stage_id, quantity, points_per_unit, points, work_date, team_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const insMember = db.prepare('INSERT INTO entry_members (entry_id, employee_id, share) VALUES (?, ?, ?)');
    let r = 11; // deterministic pseudo-random
    const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
    const today = localDate();
    for (let back = 6; back >= 1; back--) {
      const date = addDays(today, -back);
      for (const t of DEMO_TEAMS) {
        const tid = db.prepare('SELECT id FROM teams WHERE name = ?').get(t.name).id;
        const ids = t.members.map(empId);
        const target = t.members.reduce((a, m) => a + (DEMO_EMPLOYEES[m].daily_target ?? 480), 0);
        const goal = target * (0.75 + rand() * 0.4);
        for (const s of stages) {
          const qty = Math.max(1, Math.round(goal / stages.length / s.points_per_unit));
          const pts = qty * s.points_per_unit;
          const e = insEntry.run(s.id, qty, s.points_per_unit, pts, date, tid, admin.id);
          ids.forEach((id) => insMember.run(e.lastInsertRowid, id, pts / ids.length));
        }
      }
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.includes('--reset')) rmSync(DEFAULT_DB_PATH, { force: true });
  const db = openDb();
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) {
    console.log('Database already has data. Use "npm run seed" to reset it to demo data.');
  } else {
    seed(db);
    console.log(`Demo data written to ${DEFAULT_DB_PATH}`);
    for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(10)} ${u.username.padEnd(10)} PIN ${u.pin}`);
  }
}
