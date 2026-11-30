# إنجاز · Injaz

Manual work tracking by points. **1 point = 1 minute of expected work**, so an 8-hour shift targets **480 points**.
The admin defines production stages (سيليكون يدوي، تغرية، تكسير علبة …) and how many points one unit/box is worth.
Workers log how many units they finished per stage, and the app shows their points against the shift target.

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

| Role   | Username  | PIN  | Note                         |
|--------|-----------|------|------------------------------|
| Admin  | `admin`   | 1234 |                              |
| Worker | `ahmed`   | 1111 |                              |
| Worker | `mohamed` | 2222 |                              |
| Worker | `sara`    | 3333 |                              |
| Worker | `mona`    | 4444 | part-time, own target of 240 |

`npm run seed` wipes the database and reloads the demo data. The data lives in `data/injaz.db` (set `INJAZ_DB` to move it).

## How it works

| Page (admin) | What it does |
|---|---|
| **لوحة اليوم** (Today) | Every worker's points vs. target for a day, with KPIs. Click a worker to see their entries, delete mistakes, or log on their behalf (for workers without a phone). Browse past days with the arrows/date picker. |
| **المراحل والنقاط** (Stages) | Add, edit, reorder, enable/disable stages. Set points per unit and the unit name (علبة، قطعة، كرتونة…). Shows roughly how many units fill a shift. |
| **العمال** (Workers) | Create accounts (username + 4–8 digit PIN), reset PINs, set a personal daily target for part-timers, deactivate accounts. |
| **التقارير** (Reports) | Any date range: points, target, efficiency %, days the target was met, per-stage totals. Download as CSV that opens in Excel with Arabic intact. |
| **الإعدادات** (Settings) | Shift length in hours → target points (8 h = 480). |

Workers see one screen: a progress ring toward their target, a log form (pick stage → enter quantity → see points before saving), and today's entries they can delete if they made a mistake.

Rules worth knowing:

- Points are `quantity × points per unit`. Decimals are allowed (e.g. 1.5 points per box).
- Changing a stage's points only affects **new** entries; past entries keep the value they were logged with.
- A stage that has entries can't be deleted, only disabled (it disappears from the worker screen).
- Workers can only log and delete for **today**. Admins can log for any past day.
- In reports, the target counts only the days a worker logged work, so days off don't drag their % down.
- Arabic-Indic digits (٠١٢٣…) typed on an Arabic keyboard are accepted everywhere.

## Project layout

```
server/        Express API + SQLite (node:sqlite)
  app.js       all API routes
  db.js        schema
  seed.js      demo data
web/src/       React + Tailwind v4 UI
  components/  ui.jsx (design-system components), LogForm, EntryList, ShiftProgress …
  pages/       Login, WorkerHome, Admin*
test/          API tests (npm test)
```

### UI guidelines applied

Based on the `claude-code-ui-agents` prompt collection: semantic design tokens in one place (`web/src/styles.css`),
component variants instead of one-off class overrides, an 8px spacing scale, mobile-first layouts with a bottom tab bar on phones,
44px+ touch targets, labelled form fields with errors announced to screen readers, ARIA progress bars, native `<dialog>` for focus trapping,
visible keyboard focus, `prefers-reduced-motion` and `prefers-color-scheme` support, and logical (start/end) CSS so RTL is correct.

## Before real use

- Replace the demo accounts with real ones (and remove the demo buttons in `web/src/pages/Login.jsx`).
- Set the real points per stage (only تغرية = 4 came from the brief; the others are placeholders).
- Back up `data/injaz.db` regularly.
- Theme colors live in one place: `web/src/styles.css` (light and dark).
