// Demo data only. No real production users here.
import { rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { openDb, DEFAULT_DB_PATH, tx } from './db.js';
import { hashPin } from './auth.js';
import { localDate, addDays } from './dates.js';

export const DEMO_USERS = [
  { name: 'مدير تجريبي', username: 'admin', pin: '1234', role: 'admin' },
  { name: 'أحمد (تجريبي)', username: 'ahmed', pin: '1111', role: 'worker' },
  { name: 'محمد (تجريبي)', username: 'mohamed', pin: '2222', role: 'worker' },
  { name: 'سارة (تجريبي)', username: 'sara', pin: '3333', role: 'worker' },
  { name: 'منى (تجريبي)', username: 'mona', pin: '4444', role: 'worker', daily_target: 240 }
];

// Points per unit are placeholders except تغرية = 4 (from the brief). Edit them in the admin page.
export const DEMO_STAGES = [
  { name: 'سيليكون يدوي', points_per_unit: 2, unit_label: 'علبة' },
  { name: 'تغرية', points_per_unit: 4, unit_label: 'علبة' },
  { name: 'تكسير علبة', points_per_unit: 1, unit_label: 'علبة' }
];

export function seed(db, { withHistory = true } = {}) {
  tx(db, () => {
    const insUser = db.prepare(
      'INSERT INTO users (name, username, pin_hash, role, daily_target) VALUES (?, ?, ?, ?, ?)'
    );
    for (const u of DEMO_USERS) insUser.run(u.name, u.username, hashPin(u.pin), u.role, u.daily_target ?? null);

    const insStage = db.prepare(
      'INSERT INTO stages (name, points_per_unit, unit_label, sort_order) VALUES (?, ?, ?, ?)'
    );
    DEMO_STAGES.forEach((s, i) => insStage.run(s.name, s.points_per_unit, s.unit_label, i + 1));

    if (!withHistory) return;
    // A few past shifts so the reports have something to show.
    const workers = db.prepare("SELECT id, daily_target FROM users WHERE role = 'worker'").all();
    const stages = db.prepare('SELECT id, points_per_unit FROM stages').all();
    const insEntry = db.prepare(
      'INSERT INTO entries (user_id, stage_id, quantity, points_per_unit, points, work_date, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    let r = 7; // deterministic pseudo-random
    const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
    const today = localDate();
    for (let back = 6; back >= 1; back--) {
      const date = addDays(today, -back);
      for (const w of workers) {
        let goal = (w.daily_target ?? 480) * (0.7 + rand() * 0.45);
        for (const s of stages) {
          const qty = Math.max(1, Math.round((goal / stages.length) / s.points_per_unit));
          insEntry.run(w.id, s.id, qty, s.points_per_unit, qty * s.points_per_unit, date, w.id);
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
    for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(6)} ${u.username.padEnd(8)} PIN ${u.pin}`);
  }
}
