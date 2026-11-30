// SQLite storage using Node's built-in driver (no native install needed).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const DEFAULT_DB_PATH = resolve(process.env.INJAZ_DB || 'data/injaz.db');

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
  role         TEXT NOT NULL CHECK (role IN ('admin','worker')),
  daily_target INTEGER,            -- NULL = use the shift target from settings
  active       INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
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

-- Each entry keeps a snapshot of the points-per-unit at the time it was logged,
-- so editing a stage later never rewrites past shifts.
CREATE TABLE IF NOT EXISTS entries (
  id              INTEGER PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id),
  stage_id        INTEGER NOT NULL REFERENCES stages(id),
  quantity        INTEGER NOT NULL CHECK (quantity > 0),
  points_per_unit REAL NOT NULL,
  points          REAL NOT NULL,
  work_date       TEXT NOT NULL,     -- YYYY-MM-DD (shift date)
  note            TEXT,
  created_by      INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_entries_user_date ON entries(user_id, work_date);
CREATE INDEX IF NOT EXISTS idx_entries_date ON entries(work_date);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
`;

export function openDb(path = DEFAULT_DB_PATH) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(SCHEMA);
  db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('shift_target', '480')`).run();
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
