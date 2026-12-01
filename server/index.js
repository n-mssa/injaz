import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDb, DEFAULT_DB_PATH } from './db.js';
import { createApp } from './app.js';
import { seed, DEMO_USERS } from './seed.js';

const PORT = Number(process.env.PORT || 3001);
const db = openDb();

const count = (sql) => db.prepare(sql).get().n;
const onlyDemo =
  count("SELECT COUNT(*) AS n FROM employees WHERE name NOT LIKE '%تجريبي%'") === 0 &&
  count('SELECT COUNT(*) AS n FROM entries') === 0;
if (count('SELECT COUNT(*) AS n FROM users') === 0 || (onlyDemo && count('SELECT COUNT(*) AS n FROM teams') === 0)) {
  // First run, or an upgraded demo database: load the demo employees, groups and history.
  seed(db);
  console.log('Loaded demo data. Demo logins:');
  for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(10)} ${u.username.padEnd(10)} PIN ${u.pin}`);
}

const app = createApp(db);

// Serve the built web app (after `npm run build`).
const dist = resolve('dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Injaz API on http://localhost:${PORT}  (db: ${DEFAULT_DB_PATH})`);
});
