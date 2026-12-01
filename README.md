# إنجاز · Injaz

Manual work tracking by points. **1 point = 1 minute of expected work**, so an 8-hour shift targets **480 points**.
Work is done **in groups**. A manager or supervisor logs each production record by picking the employees who worked
together, the stage (سيليكون يدوي، تغرية، تكسير علبة …) and how many units the group finished. The app adds up the group's
points and compares them with the group's target.

Arabic-first, right-to-left, Alexandria font, warm coral + slate theme from the National Factory logo (Injaz logo as the app mark), works on phones, tablets and desktop, light and dark mode.

> Demo data only. The database is seeded with demo accounts (marked تجريبي). No real users are included.

## Requirements

- Node.js **22.13 or newer** (uses Node's built-in SQLite, so there is nothing native to compile).

## Run it

```bash
npm install
npm run build     # build the web app once
npm start         # http://localhost:3001
```

On Windows you can just double-click **`start-windows.bat`**: it installs, builds, starts the server and opens the browser.

For development with live reload: `npm run dev` and open http://localhost:5173.

Other phones/tablets on the same Wi-Fi can open `http://<this-PC's-IP>:3001` (find the IP with `ipconfig`).
Windows may ask to allow Node through the firewall the first time.

### Demo accounts

| Role       | Username     | PIN  | Can do                                         |
|------------|--------------|------|------------------------------------------------|
| Admin      | `admin`      | 1234 | everything                                     |
| Supervisor | `supervisor` | 5555 | log group production, see the board and reports |

Employees don't log in. The demo has 8 employees (marked تجريبي) in three saved groups (مجموعة أ، ب، ج);
منى is part-time with her own target of 240.

`npm run seed` wipes the database and reloads the demo data. The data lives in `data/injaz.db` (set `INJAZ_DB` to move it).

## How it works

### Group points and targets

- Entry points = `quantity × points per unit` (decimals allowed, e.g. 1.5 per box).
- A **group** is the exact set of employees on an entry. Several entries by the same people on the same day
  (e.g. تغرية then تكسير علبة) add up as one group-shift.
- **Group target = sum of its members' daily targets.** Three people on an 8-hour shift = 3 × 480 = 1440 points.
- If someone worked in two groups the same day, their target is split between them (shown as ½), so it is never counted twice.
- For the per-person report, each member gets an **equal share** of every entry they were in.
- Changing a stage's points only affects **new** entries.

### Pages

| Page | Who | What it does |
|---|---|---|
| **لوحة اليوم** (Today) | admin, supervisor | Log production: pick a saved group or tap the people → stage → quantity. The points and each person's share show before saving. Below: every group's points vs. target for the day; open a group to see or delete its entries, or "＋ تسجيل لهذه المجموعة" to log again for the same people. Past days via the arrows/date picker. |
| **المراحل والنقاط** (Stages) | admin | Add, edit, reorder, enable/disable stages and their points per unit. |
| **العمال والمجموعات** (Employees & groups) | admin | Employees (name, optional personal target) and saved groups (shortcuts for the usual crews). |
| **التقارير** (Reports) | admin, supervisor | Any date range: per group, per employee (equal share), per stage. CSV export for Excel. |
| **الإعدادات** (Settings) | admin | Shift length (8 h = 480 points per person) and login accounts (admin / supervisor). |

Upgrading from the first version (per-person logging) happens automatically on start: stages, settings and admin
logins are kept, worker logins become employees, and the old per-person demo entries are removed.

## Project layout

```
server/        Express API + SQLite (node:sqlite)
  app.js       all API routes
  db.js        schema
  seed.js      demo data
web/src/       React + Tailwind v4 UI
  components/  ui.jsx (design-system components), GroupLogForm, DateNav, Switch
  pages/       Login, Today, Stages, Employees, Reports, Settings
test/          API tests (npm test)
```

### UI guidelines applied

Based on the `claude-code-ui-agents` prompt collection: semantic design tokens in one place (`web/src/styles.css`),
component variants instead of one-off class overrides, an 8px spacing scale, mobile-first layouts with a bottom tab bar on phones,
44px+ touch targets, labelled form fields with errors announced to screen readers, ARIA progress bars, native `<dialog>` for focus trapping,
visible keyboard focus, `prefers-reduced-motion` and `prefers-color-scheme` support, and logical (start/end) CSS so RTL is correct.

## Before real use

- Replace the demo accounts and employees with real ones (and remove the demo buttons in `web/src/pages/Login.jsx`). Change the admin PIN.
- Set the real points per stage (only تغرية = 4 came from the brief; the others are placeholders).
- Back up `data/injaz.db` regularly.
- Theme colors live in one place: `web/src/styles.css` (light and dark).
