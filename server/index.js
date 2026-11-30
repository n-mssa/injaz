import express from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openDb, DEFAULT_DB_PATH } from './db.js';
import { createApp } from './app.js';
import { seed, DEMO_USERS } from './seed.js';

const PORT = Number(process.env.PORT || 3001);
const db = openDb();

if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
  seed(db);
  console.log('First run: loaded demo data. Demo logins:');
  for (const u of DEMO_USERS) console.log(`  ${u.role.padEnd(6)} ${u.username.padEnd(8)} PIN ${u.pin}`);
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
