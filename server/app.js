import express from 'express';
import { getSetting, setSetting, tx } from './db.js';
import { hashPin, verifyPin, newToken } from './auth.js';
import { localDate, addDays, isDate } from './dates.js';

const SESSION_DAYS = 30;
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => {
  throw new HttpError(status, message);
};

export function createApp(db) {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  const shiftTarget = () => Number(getSetting(db, 'shift_target') || 480);
  const targetOf = (e) => e.daily_target ?? shiftTarget();
  const publicUser = (u) => ({ id: u.id, name: u.name, username: u.username, role: u.role, active: !!u.active });

  // ---------- auth ----------
  const auth = (req, _res, next) => {
    const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
    if (!token) fail(401, 'يرجى تسجيل الدخول');
    const row = db
      .prepare(
        `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ? AND s.expires_at > datetime('now') AND u.active = 1`
      )
      .get(token);
    if (!row) fail(401, 'انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى');
    req.user = row;
    req.token = token;
    next();
  };
  const adminOnly = (req, _res, next) => {
    if (req.user.role !== 'admin') fail(403, 'هذه الصفحة للمدير فقط');
    next();
  };

  app.post('/api/login', (req, res) => {
    const { username, pin } = req.body || {};
    if (!username || !pin) fail(400, 'أدخل اسم المستخدم والرقم السري');
    const u = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(String(username).trim());
    if (!u || !verifyPin(pin, u.pin_hash)) fail(401, 'اسم المستخدم أو الرقم السري غير صحيح');
    const token = newToken();
    db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', ?))`).run(
      token,
      u.id,
      `+${SESSION_DAYS} days`
    );
    db.prepare(`DELETE FROM sessions WHERE expires_at <= datetime('now')`).run();
    res.json({ token, user: publicUser(u) });
  });

  app.post('/api/logout', auth, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
    res.json({ ok: true });
  });

  app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user), today: localDate() }));

  // ---------- settings ----------
  app.get('/api/settings', auth, (_req, res) => res.json({ shift_target: shiftTarget() }));
  app.put('/api/settings', auth, adminOnly, (req, res) => {
    const t = Number(req.body?.shift_target);
    if (!Number.isInteger(t) || t < 1 || t > 1440) fail(400, 'هدف الوردية يجب أن يكون رقماً صحيحاً بين 1 و 1440');
    setSetting(db, 'shift_target', t);
    res.json({ shift_target: t });
  });

  // ---------- stages ----------
  const parseStage = (body, partial = false) => {
    const out = {};
    if (!partial || body.name !== undefined) {
      const name = String(body.name ?? '').trim();
      if (!name) fail(400, 'اسم المرحلة مطلوب');
      if (name.length > 80) fail(400, 'اسم المرحلة طويل جداً');
      out.name = name;
    }
    if (!partial || body.points_per_unit !== undefined) {
      const p = Number(body.points_per_unit);
      if (!Number.isFinite(p) || p <= 0 || p > 1000) fail(400, 'النقاط لكل وحدة يجب أن تكون رقماً أكبر من صفر');
      out.points_per_unit = Math.round(p * 100) / 100;
    }
    if (body.unit_label !== undefined) {
      out.unit_label = String(body.unit_label).trim() || 'علبة';
      if (out.unit_label.length > 30) fail(400, 'اسم الوحدة طويل جداً');
    }
    if (body.description !== undefined) out.description = String(body.description || '').trim() || null;
    if (body.active !== undefined) out.active = body.active ? 1 : 0;
    return out;
  };

  const stageStats = `
    SELECT s.*, (SELECT COUNT(*) FROM entries e WHERE e.stage_id = s.id) AS entry_count
    FROM stages s`;

  app.get('/api/stages', auth, (req, res) => {
    const all = req.user.role === 'admin' && req.query.all === '1';
    const rows = db.prepare(`${stageStats} ${all ? '' : 'WHERE s.active = 1'} ORDER BY s.sort_order, s.id`).all();
    res.json(rows.map((r) => ({ ...r, active: !!r.active })));
  });

  const uniqueGuard = (fn) => {
    try {
      return fn();
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) fail(409, 'يوجد مرحلة بنفس الاسم');
      throw e;
    }
  };

  app.post('/api/stages', auth, adminOnly, (req, res) => {
    const s = parseStage(req.body || {});
    const max = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM stages').get().m;
    const r = uniqueGuard(() =>
      db
        .prepare('INSERT INTO stages (name, points_per_unit, unit_label, description, sort_order) VALUES (?, ?, ?, ?, ?)')
        .run(s.name, s.points_per_unit, s.unit_label ?? 'علبة', s.description ?? null, max + 1)
    );
    res.status(201).json(db.prepare(`${stageStats} WHERE s.id = ?`).get(r.lastInsertRowid));
  });

  app.put('/api/stages/order', auth, adminOnly, (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids)) fail(400, 'ترتيب غير صالح');
    const upd = db.prepare('UPDATE stages SET sort_order = ? WHERE id = ?');
    tx(db, () => ids.forEach((id, i) => upd.run(i + 1, Number(id))));
    res.json({ ok: true });
  });

  app.put('/api/stages/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM stages WHERE id = ?').get(id)) fail(404, 'المرحلة غير موجودة');
    const s = parseStage(req.body || {}, true);
    const keys = Object.keys(s);
    if (keys.length) {
      uniqueGuard(() =>
        db
          .prepare(`UPDATE stages SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
          .run(...keys.map((k) => s[k]), id)
      );
    }
    const row = db.prepare(`${stageStats} WHERE s.id = ?`).get(id);
    res.json({ ...row, active: !!row.active });
  });

  app.delete('/api/stages/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    const used = db.prepare('SELECT COUNT(*) AS n FROM entries WHERE stage_id = ?').get(id).n;
    if (used > 0) fail(409, 'لا يمكن حذف مرحلة عليها تسجيلات. يمكنك إيقافها بدلاً من ذلك');
    const r = db.prepare('DELETE FROM stages WHERE id = ?').run(id);
    if (!r.changes) fail(404, 'المرحلة غير موجودة');
    res.json({ ok: true });
  });


  const uniqueOr = (msg, fn) => {
    try {
      return fn();
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) fail(409, msg);
      throw e;
    }
  };
  const updateRow = (table, id, fields) => {
    const keys = Object.keys(fields);
    if (keys.length) db.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => fields[k]), id);
  };
  const parseTarget = (v) => {
    if (v === null || v === '' || v === undefined) return null;
    const t = Number(v);
    if (!Number.isInteger(t) || t < 1 || t > 1440) fail(400, 'الهدف اليومي يجب أن يكون بين 1 و 1440');
    return t;
  };

  // ---------- login accounts (admin) ----------
  app.get('/api/users', auth, adminOnly, (_req, res) => {
    res.json(db.prepare('SELECT * FROM users ORDER BY role, name').all().map(publicUser));
  });

  const parseUser = (body, partial) => {
    const out = {};
    if (!partial || body.name !== undefined) {
      out.name = String(body.name ?? '').trim();
      if (!out.name) fail(400, 'الاسم مطلوب');
    }
    if (!partial || body.username !== undefined) {
      out.username = String(body.username ?? '').trim();
      if (!/^[A-Za-z0-9_.-]{3,30}$/.test(out.username)) fail(400, 'اسم المستخدم: 3 إلى 30 حرفاً إنجليزياً أو أرقام');
    }
    if (!partial || body.pin) {
      if (!/^\d{4,8}$/.test(String(body.pin ?? ''))) fail(400, 'الرقم السري: من 4 إلى 8 أرقام');
      out.pin_hash = hashPin(body.pin);
    }
    if (body.role !== undefined) {
      if (!['admin', 'supervisor'].includes(body.role)) fail(400, 'دور غير صالح');
      out.role = body.role;
    }
    if (body.active !== undefined) out.active = body.active ? 1 : 0;
    return out;
  };

  app.post('/api/users', auth, adminOnly, (req, res) => {
    const u = parseUser(req.body || {}, false);
    const r = uniqueOr('اسم المستخدم مستخدم بالفعل', () =>
      db.prepare('INSERT INTO users (name, username, pin_hash, role) VALUES (?, ?, ?, ?)').run(u.name, u.username, u.pin_hash, u.role ?? 'supervisor')
    );
    res.status(201).json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)));
  });

  app.put('/api/users/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) fail(404, 'الحساب غير موجود');
    const u = parseUser(req.body || {}, true);
    if (id === req.user.id && (u.active === 0 || (u.role && u.role !== 'admin')))
      fail(400, 'لا يمكنك إيقاف حسابك أو إزالة صلاحية المدير عن نفسك');
    uniqueOr('اسم المستخدم مستخدم بالفعل', () => updateRow('users', id, u));
    if (u.active === 0 || u.pin_hash) db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(id, req.token);
    res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)));
  });

  // ---------- employees ----------
  const publicEmployee = (e) => ({ id: e.id, name: e.name, daily_target: e.daily_target, target: targetOf(e), active: !!e.active });

  app.get('/api/employees', auth, (req, res) => {
    const all = req.query.all === '1';
    res.json(db.prepare(`SELECT * FROM employees ${all ? '' : 'WHERE active = 1'} ORDER BY name`).all().map(publicEmployee));
  });

  app.post('/api/employees', auth, adminOnly, (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name) fail(400, 'الاسم مطلوب');
    const r = uniqueOr('يوجد موظف بنفس الاسم', () =>
      db.prepare('INSERT INTO employees (name, daily_target) VALUES (?, ?)').run(name, parseTarget(req.body?.daily_target))
    );
    res.status(201).json(publicEmployee(db.prepare('SELECT * FROM employees WHERE id = ?').get(r.lastInsertRowid)));
  });

  app.put('/api/employees/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM employees WHERE id = ?').get(id)) fail(404, 'الموظف غير موجود');
    const b = req.body || {};
    const f = {};
    if (b.name !== undefined) {
      f.name = String(b.name).trim();
      if (!f.name) fail(400, 'الاسم مطلوب');
    }
    if (b.daily_target !== undefined) f.daily_target = parseTarget(b.daily_target);
    if (b.active !== undefined) f.active = b.active ? 1 : 0;
    uniqueOr('يوجد موظف بنفس الاسم', () => updateRow('employees', id, f));
    res.json(publicEmployee(db.prepare('SELECT * FROM employees WHERE id = ?').get(id)));
  });

  // ---------- saved groups (teams) ----------
  const parseMemberIds = (ids, { min = 1 } = {}) => {
    if (!Array.isArray(ids)) fail(400, 'اختر أعضاء المجموعة');
    const uniq = [...new Set(ids.map(Number))].filter(Number.isInteger);
    if (uniq.length < min) fail(400, 'اختر عضواً واحداً على الأقل');
    if (uniq.length > 100) fail(400, 'عدد الأعضاء كبير جداً');
    const found = db
      .prepare(`SELECT id FROM employees WHERE active = 1 AND id IN (${uniq.map(() => '?').join(',')})`)
      .all(...uniq);
    if (found.length !== uniq.length) fail(400, 'أحد الموظفين المختارين غير موجود أو موقوف');
    return uniq.sort((a, b) => a - b);
  };

  const listTeams = (where = '') => {
    const teams = db.prepare(`SELECT * FROM teams ${where} ORDER BY name`).all();
    const members = db
      .prepare('SELECT tm.team_id, e.id, e.name, e.active FROM team_members tm JOIN employees e ON e.id = tm.employee_id ORDER BY e.name')
      .all();
    return teams.map((t) => ({
      id: t.id,
      name: t.name,
      active: !!t.active,
      members: members.filter((m) => m.team_id === t.id).map((m) => ({ id: m.id, name: m.name, active: !!m.active }))
    }));
  };

  app.get('/api/teams', auth, (req, res) => res.json(listTeams(req.query.all === '1' ? '' : 'WHERE active = 1')));

  const saveTeamMembers = (teamId, ids) => {
    db.prepare('DELETE FROM team_members WHERE team_id = ?').run(teamId);
    const ins = db.prepare('INSERT INTO team_members (team_id, employee_id) VALUES (?, ?)');
    ids.forEach((e) => ins.run(teamId, e));
  };

  app.post('/api/teams', auth, adminOnly, (req, res) => {
    const name = String(req.body?.name ?? '').trim();
    if (!name) fail(400, 'اسم المجموعة مطلوب');
    const ids = parseMemberIds(req.body?.employee_ids);
    const id = uniqueOr('يوجد مجموعة بنفس الاسم', () =>
      tx(db, () => {
        const r = db.prepare('INSERT INTO teams (name) VALUES (?)').run(name);
        saveTeamMembers(r.lastInsertRowid, ids);
        return r.lastInsertRowid;
      })
    );
    res.status(201).json(listTeams('WHERE id = ' + Number(id))[0]);
  });

  app.put('/api/teams/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM teams WHERE id = ?').get(id)) fail(404, 'المجموعة غير موجودة');
    const b = req.body || {};
    const f = {};
    if (b.name !== undefined) {
      f.name = String(b.name).trim();
      if (!f.name) fail(400, 'اسم المجموعة مطلوب');
    }
    if (b.active !== undefined) f.active = b.active ? 1 : 0;
    const ids = b.employee_ids !== undefined ? parseMemberIds(b.employee_ids) : null;
    uniqueOr('يوجد مجموعة بنفس الاسم', () =>
      tx(db, () => {
        updateRow('teams', id, f);
        if (ids) saveTeamMembers(id, ids);
      })
    );
    res.json(listTeams('WHERE id = ' + id)[0]);
  });

  app.delete('/api/teams/:id', auth, adminOnly, (req, res) => {
    const r = db.prepare('DELETE FROM teams WHERE id = ?').run(Number(req.params.id));
    if (!r.changes) fail(404, 'المجموعة غير موجودة');
    res.json({ ok: true });
  });

  // ---------- group entries ----------
  app.post('/api/entries', auth, (req, res) => {
    const b = req.body || {};
    const today = localDate();
    const qty = Number(b.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 1000000) fail(400, 'الكمية يجب أن تكون رقماً صحيحاً أكبر من صفر');
    const stage = db.prepare('SELECT * FROM stages WHERE id = ? AND active = 1').get(Number(b.stage_id));
    if (!stage) fail(400, 'اختر مرحلة صالحة');
    const date = b.work_date || today;
    if (!isDate(date) || date > today) fail(400, 'تاريخ غير صالح');
    const ids = parseMemberIds(b.employee_ids);
    const teamId = b.team_id ? Number(b.team_id) : null;
    if (teamId && !db.prepare('SELECT 1 FROM teams WHERE id = ?').get(teamId)) fail(400, 'المجموعة غير موجودة');

    const points = round2(qty * stage.points_per_unit);
    const share = points / ids.length; // equal split between everyone in the group
    const note = b.note ? String(b.note).trim().slice(0, 200) : null;
    const id = tx(db, () => {
      const r = db
        .prepare(
          'INSERT INTO entries (stage_id, quantity, points_per_unit, points, work_date, team_id, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(stage.id, qty, stage.points_per_unit, points, date, teamId, note, req.user.id);
      const ins = db.prepare('INSERT INTO entry_members (entry_id, employee_id, share) VALUES (?, ?, ?)');
      ids.forEach((e) => ins.run(r.lastInsertRowid, e, share));
      return r.lastInsertRowid;
    });
    res.status(201).json(loadEntries('e.id = ?', [id])[0]);
  });

  app.delete('/api/entries/:id', auth, (req, res) => {
    const e = db.prepare('SELECT * FROM entries WHERE id = ?').get(Number(req.params.id));
    if (!e) fail(404, 'التسجيل غير موجود');
    if (req.user.role !== 'admin' && e.created_by !== req.user.id) fail(403, 'يمكنك حذف تسجيلاتك فقط');
    db.prepare('DELETE FROM entries WHERE id = ?').run(e.id);
    res.json({ ok: true });
  });

  /** Entries with their members, stage and team, filtered by a WHERE clause on `e`. */
  function loadEntries(where, params) {
    const rows = db
      .prepare(
        `SELECT e.*, s.name AS stage_name, s.unit_label, t.name AS team_name, u.name AS created_by_name
         FROM entries e
         JOIN stages s ON s.id = e.stage_id
         LEFT JOIN teams t ON t.id = e.team_id
         LEFT JOIN users u ON u.id = e.created_by
         WHERE ${where} ORDER BY e.work_date, e.created_at, e.id`
      )
      .all(...params);
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const members = db
      .prepare(
        `SELECT em.entry_id, em.share, emp.id, emp.name, emp.daily_target
         FROM entry_members em JOIN employees emp ON emp.id = em.employee_id
         WHERE em.entry_id IN (${ids.map(() => '?').join(',')}) ORDER BY emp.name`
      )
      .all(...ids);
    const byEntry = new Map(ids.map((i) => [i, []]));
    for (const m of members) byEntry.get(m.entry_id).push({ id: m.id, name: m.name, daily_target: m.daily_target, share: round2(m.share) });
    return rows.map((r) => ({ ...r, members: byEntry.get(r.id) }));
  }

  /*
    How targets work for groups:
    - A group = the exact set of employees on an entry. Entries with the same set on the
      same day are one group-shift.
    - Group target = sum of each member's daily target (e.g. 3 people x 480 = 1440).
    - If someone worked in more than one group the same day, their target is split
      equally between those groups, so nobody's 480 is counted twice.
    - Each member's personal points = an equal share of every entry they were in.
  */
  function groupShifts(entries) {
    const shifts = new Map(); // `${date}|${key}` -> shift
    for (const e of entries) {
      const key = e.members.map((m) => m.id).join('-');
      const k = `${e.work_date}|${key}`;
      if (!shifts.has(k)) shifts.set(k, { date: e.work_date, key, members: e.members.map(({ id, name, daily_target }) => ({ id, name, daily_target })), entries: [], points: 0, team_ids: new Set() });
      const s = shifts.get(k);
      s.entries.push(e);
      s.points += e.points;
      s.team_ids.add(e.team_id);
    }
    // how many groups each employee was in, per day
    const groupsPerDay = new Map();
    for (const s of shifts.values()) for (const m of s.members) {
      const k = `${s.date}|${m.id}`;
      groupsPerDay.set(k, (groupsPerDay.get(k) || 0) + 1);
    }
    const teamNames = new Map(db.prepare('SELECT id, name FROM teams').all().map((t) => [t.id, t.name]));
    return [...shifts.values()].map((s) => {
      const target = s.members.reduce((a, m) => a + targetOf(m) / groupsPerDay.get(`${s.date}|${m.id}`), 0);
      const split = s.members.filter((m) => groupsPerDay.get(`${s.date}|${m.id}`) > 1).map((m) => m.id);
      const teamId = s.team_ids.size === 1 ? [...s.team_ids][0] : null;
      return {
        date: s.date,
        key: s.key,
        team_name: teamId ? teamNames.get(teamId) ?? null : null,
        members: s.members.map(({ id, name }) => ({ id, name })),
        points: round1(s.points),
        target: round1(target),
        percent: target ? Math.round((s.points / target) * 100) : 0,
        split_member_ids: split,
        entries: s.entries
      };
    });
  }

  const groupLabel = (g) => g.team_name || g.members.map((m) => m.name).join('، ');

  app.get('/api/day', auth, (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : localDate();
    const groups = groupShifts(loadEntries('e.work_date = ?', [date])).sort((a, b) => b.percent - a.percent);
    const workerIds = new Set(groups.flatMap((g) => g.members.map((m) => m.id)));
    const points = round1(groups.reduce((a, g) => a + g.points, 0));
    const target = round1(groups.reduce((a, g) => a + g.target, 0));
    res.json({
      date,
      groups,
      totals: {
        groups: groups.length,
        groups_met: groups.filter((g) => g.percent >= 100).length,
        employees: workerIds.size,
        points,
        target,
        percent: target ? Math.round((points / target) * 100) : 0
      }
    });
  });

  // ---------- reports ----------
  const parseRange = (q) => {
    const to = isDate(q.to) ? q.to : localDate();
    const from = isDate(q.from) ? q.from : to;
    if (from > to) fail(400, 'تاريخ البداية بعد تاريخ النهاية');
    if (addDays(from, 366) < to) fail(400, 'أقصى مدة للتقرير سنة واحدة');
    return { from, to };
  };

  app.get('/api/reports', auth, (req, res) => {
    const { from, to } = parseRange(req.query);
    const entries = loadEntries('e.work_date BETWEEN ? AND ?', [from, to]);
    const shifts = groupShifts(entries);

    // groups across days
    const gmap = new Map();
    for (const s of shifts) {
      if (!gmap.has(s.key)) gmap.set(s.key, { key: s.key, label: groupLabel(s), members: s.members, days: 0, days_met: 0, points: 0, target: 0 });
      const g = gmap.get(s.key);
      g.days += 1;
      g.days_met += s.percent >= 100 ? 1 : 0;
      g.points += s.points;
      g.target += s.target;
    }
    const groups = [...gmap.values()]
      .map((g) => ({ ...g, points: round1(g.points), target: round1(g.target), percent: g.target ? Math.round((g.points / g.target) * 100) : null }))
      .sort((a, b) => b.points - a.points);

    // employees: equal share of each entry, target counted once per day worked
    const emap = new Map();
    for (const e of entries) for (const m of e.members) {
      if (!emap.has(m.id)) emap.set(m.id, { id: m.id, name: m.name, daily_target: targetOf(m), points: 0, dates: new Set() });
      const x = emap.get(m.id);
      x.points += m.share;
      x.dates.add(e.work_date);
    }
    const employees = [...emap.values()]
      .map((x) => {
        const target = x.daily_target * x.dates.size;
        return { id: x.id, name: x.name, daily_target: x.daily_target, days_worked: x.dates.size, points: round1(x.points), target, percent: target ? Math.round((x.points / target) * 100) : null, avg_per_day: round1(x.points / x.dates.size) };
      })
      .sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0));

    const smap = new Map();
    for (const e of entries) {
      if (!smap.has(e.stage_id)) smap.set(e.stage_id, { stage_id: e.stage_id, stage_name: e.stage_name, unit_label: e.unit_label, quantity: 0, points: 0 });
      const s = smap.get(e.stage_id);
      s.quantity += e.quantity;
      s.points += e.points;
    }
    const stages = [...smap.values()].map((s) => ({ ...s, points: round1(s.points) })).sort((a, b) => b.points - a.points);

    res.json({ from, to, groups, employees, stages });
  });

  app.get('/api/reports/export.csv', auth, (req, res) => {
    const { from, to } = parseRange(req.query);
    const rows = loadEntries('e.work_date BETWEEN ? AND ?', [from, to]);
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['التاريخ', 'المجموعة', 'الأعضاء', 'عدد الأعضاء', 'المرحلة', 'الكمية', 'الوحدة', 'نقاط/وحدة', 'نقاط المجموعة', 'نصيب الفرد', 'سجّلها', 'ملاحظة'];
    const lines = rows.map((r) =>
      [r.work_date, r.team_name ?? '', r.members.map((m) => m.name).join(' + '), r.members.length, r.stage_name, r.quantity, r.unit_label, r.points_per_unit, r.points, round2(r.points / r.members.length), r.created_by_name, r.note]
        .map(esc)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="injaz_${from}_${to}.csv"`);
    res.send('﻿' + [header.join(','), ...lines].join('\r\n'));
  });

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'غير موجود')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'حدث خطأ غير متوقع' : err.message });
  });

  return app;
}
