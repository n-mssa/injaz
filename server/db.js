// SQLite storage using Node's built-in driver (no native install needed).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const DEFAULT_DB_PATH = resolve(process.env.INJAZ_DB || 'data/injaz.db');
export const SCHEMA_VERSION = 2;

/*
  v2: work is logged per GROUP.
  - users      = people who log in (admin, supervisor)
  - employees  = factory workers (no login); each has a daily target in points
  - teams      = saved groups, a shortcut for picking the usual members
  - entries    = one production record: stage + quantity, done by a set of employees
  - entry_members = who was in the group; `share` = their equal part of the points
*/
const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id           INTEGER PRIMARY KEY,
  name         TEXT NOT NULL,
  username     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pin_hash     TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('admin','supervisor')),
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS employees (
  id           INTEGER PRIMARY KEY,
  name         TEXT NOT NULL UNIQUE,
  daily_target INTEGER,            -- NULL = use the shift target from settings
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS teams (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id     INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  PRIMARY KEY (team_id, employee_id)
);

CREATE TABLE IF NOT EXISTS stages (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  points_per_unit REAL NOT NULL CHECK (points_per_unit > 0),
  unit_label      TEXT NOT NULL DEFAULT 'علبة',
  description     TEXT,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  active          INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- points_per_unit is a snapshot, so editing a stage later never rewrites past shifts.
CREATE TABLE IF NOT EXISTS entries (
  id              INTEGER PRIMARY KEY,
  stage_id        INTEGER NOT NULL REFERENCES stages(id),
  quantity        INTEGER NOT NULL CHECK (quantity > 0),
  points_per_unit REAL NOT NULL,
  points          REAL NOT NULL,
  work_date       TEXT NOT NULL,     -- YYYY-MM-DD (shift date)
  team_id         INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  note            TEXT,
  created_by      INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(work_date);

CREATE TABLE IF NOT EXISTS entry_members (
  entry_id    INTEGER NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  share       REAL NOT NULL,
  PRIMARY KEY (entry_id, employee_id)
);
CREATE INDEX IF NOT EXISTS idx_entry_members_emp ON entry_members(employee_id);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
`;

const columns = (db, table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);

/**
 * v1 (per-person logging) -> v2 (group logging).
 * Keeps settings and stages. Worker logins become employees (names + targets kept),
 * admin logins stay. Old per-person entries are dropped: they were demo data.
 */
function migrateV1(db) {
  const hasOld = columns(db, 'entries').includes('user_id');
  if (!hasOld) return;
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    const old = db.prepare('SELECT * FROM users').all();
    db.exec(`
      DROP TABLE IF EXISTS sessions;
      DROP TABLE IF EXISTS entries;
      DROP TABLE IF EXISTS users;
    `);
    db.exec(SCHEMA);
    const insUser = db.prepare('INSERT INTO users (id, name, username, pin_hash, role, active) VALUES (?, ?, ?, ?, ?, ?)');
    const insEmp = db.prepare('INSERT OR IGNORE INTO employees (name, daily_target, active) VALUES (?, ?, ?)');
    for (const u of old) {
      if (u.role === 'admin') insUser.run(u.id, u.name, u.username, u.pin_hash, 'admin', u.active);
      else insEmp.run(u.name, u.daily_target, u.active);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  console.log('Upgraded database to group logging (v2). Stages and settings kept; old demo entries removed.');
}

export function openDb(path = DEFAULT_DB_PATH) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  if (columns(db, 'entries').length) migrateV1(db);
  db.exec(SCHEMA);
  db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('shift_target', '480')`).run();
  setSetting(db, 'schema_version', SCHEMA_VERSION);
  return db;
}

export function getSetting(db, key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value;
}

export function setSetting(db, key, value) {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}

export function tx(db, fn) {
  db.exec('BEGIN');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
