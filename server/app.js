import express from 'express';
import { getSetting, setSetting, tx } from './db.js';
import { hashPin, verifyPin, newToken } from './auth.js';
import { localDate, addDays, isDate } from './dates.js';

const SESSION_DAYS = 30;
const round1 = (n) => Math.round(n * 10) / 10;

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
  const targetFor = (u) => u.daily_target ?? shiftTarget();
  const publicUser = (u) => ({
    id: u.id,
    name: u.name,
    username: u.username,
    role: u.role,
    daily_target: u.daily_target,
    target: targetFor(u),
    active: !!u.active
  });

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

  // ---------- users (admin) ----------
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
      if (!/^[A-Za-z0-9_.-]{3,30}$/.test(out.username))
        fail(400, 'اسم المستخدم: 3 إلى 30 حرفاً إنجليزياً أو أرقام');
    }
    if (!partial || body.pin) {
      if (!/^\d{4,8}$/.test(String(body.pin ?? ''))) fail(400, 'الرقم السري: من 4 إلى 8 أرقام');
      out.pin_hash = hashPin(body.pin);
    }
    if (body.role !== undefined) {
      if (!['admin', 'worker'].includes(body.role)) fail(400, 'دور غير صالح');
      out.role = body.role;
    }
    if (body.daily_target !== undefined) {
      if (body.daily_target === null || body.daily_target === '') out.daily_target = null;
      else {
        const t = Number(body.daily_target);
        if (!Number.isInteger(t) || t < 1 || t > 1440) fail(400, 'الهدف اليومي يجب أن يكون بين 1 و 1440');
        out.daily_target = t;
      }
    }
    if (body.active !== undefined) out.active = body.active ? 1 : 0;
    return out;
  };

  const userUnique = (fn) => {
    try {
      return fn();
    } catch (e) {
      if (String(e.message).includes('UNIQUE')) fail(409, 'اسم المستخدم مستخدم بالفعل');
      throw e;
    }
  };

  app.post('/api/users', auth, adminOnly, (req, res) => {
    const u = parseUser(req.body || {}, false);
    const r = userUnique(() =>
      db
        .prepare('INSERT INTO users (name, username, pin_hash, role, daily_target) VALUES (?, ?, ?, ?, ?)')
        .run(u.name, u.username, u.pin_hash, u.role ?? 'worker', u.daily_target ?? null)
    );
    res.status(201).json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)));
  });

  app.put('/api/users/:id', auth, adminOnly, (req, res) => {
    const id = Number(req.params.id);
    if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(id)) fail(404, 'المستخدم غير موجود');
    const u = parseUser(req.body || {}, true);
    if (id === req.user.id && (u.active === 0 || u.role === 'worker'))
      fail(400, 'لا يمكنك إيقاف حسابك أو إزالة صلاحية المدير عن نفسك');
    const keys = Object.keys(u);
    if (keys.length)
      userUnique(() =>
        db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => u[k]), id)
      );
    if (u.active === 0 || u.pin_hash) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    res.json(publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)));
  });

  // ---------- entries ----------
  const entrySelect = `
    SELECT e.id, e.user_id, u.name AS user_name, e.stage_id, s.name AS stage_name, s.unit_label,
           e.quantity, e.points_per_unit, e.points, e.work_date, e.note, e.created_at,
           e.created_by, cb.name AS created_by_name
    FROM entries e
    JOIN users u ON u.id = e.user_id
    JOIN stages s ON s.id = e.stage_id
    LEFT JOIN users cb ON cb.id = e.created_by`;

  app.get('/api/entries', auth, (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : localDate();
    const isAdmin = req.user.role === 'admin';
    const userId = isAdmin && req.query.user_id ? Number(req.query.user_id) : req.user.id;
    const rows = db
      .prepare(`${entrySelect} WHERE e.user_id = ? AND e.work_date = ? ORDER BY e.created_at DESC, e.id DESC`)
      .all(userId, date);
    res.json(rows);
  });

  app.post('/api/entries', auth, (req, res) => {
    const b = req.body || {};
    const isAdmin = req.user.role === 'admin';
    const today = localDate();
    const qty = Number(b.quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100000) fail(400, 'الكمية يجب أن تكون رقماً صحيحاً أكبر من صفر');
    const stage = db.prepare('SELECT * FROM stages WHERE id = ? AND active = 1').get(Number(b.stage_id));
    if (!stage) fail(400, 'اختر مرحلة صالحة');

    let userId = req.user.id;
    let date = today;
    if (isAdmin) {
      if (b.user_id) userId = Number(b.user_id);
      if (b.work_date) {
        if (!isDate(b.work_date) || b.work_date > today) fail(400, 'تاريخ غير صالح');
        date = b.work_date;
      }
    } else if (b.work_date && b.work_date !== today) {
      fail(403, 'يمكن للعامل التسجيل لليوم الحالي فقط');
    }
    const target = db.prepare('SELECT * FROM users WHERE id = ? AND active = 1').get(userId);
    if (!target) fail(400, 'العامل غير موجود');

    const points = Math.round(qty * stage.points_per_unit * 100) / 100;
    const note = b.note ? String(b.note).trim().slice(0, 200) : null;
    const r = db
      .prepare(
        'INSERT INTO entries (user_id, stage_id, quantity, points_per_unit, points, work_date, note, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(userId, stage.id, qty, stage.points_per_unit, points, date, note, req.user.id);
    res.status(201).json(db.prepare(`${entrySelect} WHERE e.id = ?`).get(r.lastInsertRowid));
  });

  app.delete('/api/entries/:id', auth, (req, res) => {
    const e = db.prepare('SELECT * FROM entries WHERE id = ?').get(Number(req.params.id));
    if (!e) fail(404, 'التسجيل غير موجود');
    if (req.user.role !== 'admin' && (e.user_id !== req.user.id || e.work_date !== localDate()))
      fail(403, 'يمكنك حذف تسجيلاتك لليوم الحالي فقط');
    db.prepare('DELETE FROM entries WHERE id = ?').run(e.id);
    res.json({ ok: true });
  });

  // ---------- summaries & reports ----------
  const daySummary = (user, date) => {
    const byStage = db
      .prepare(
        `SELECT s.id AS stage_id, s.name AS stage_name, s.unit_label,
                SUM(e.quantity) AS quantity, SUM(e.points) AS points
         FROM entries e JOIN stages s ON s.id = e.stage_id
         WHERE e.user_id = ? AND e.work_date = ?
         GROUP BY s.id ORDER BY points DESC`
      )
      .all(user.id, date);
    const points = round1(byStage.reduce((a, r) => a + r.points, 0));
    const target = targetFor(user);
    return {
      date,
      target,
      points,
      remaining: Math.max(0, round1(target - points)),
      percent: target ? Math.round((points / target) * 100) : 0,
      by_stage: byStage.map((r) => ({ ...r, points: round1(r.points) }))
    };
  };

  app.get('/api/summary', auth, (req, res) => {
    const date = isDate(req.query.date) ? req.query.date : localDate();
    let user = req.user;
    if (req.user.role === 'admin' && req.query.user_id) {
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(req.query.user_id));
      if (!user) fail(404, 'المستخدم غير موجود');
    }
    res.json(daySummary(user, date));
  });

  // Per-worker totals between two dates (inclusive). Target counts only days the worker logged work,
  // so days off don't drag their efficiency down.
  const rangeReport = (from, to) => {
    const workers = db.prepare("SELECT * FROM users WHERE role = 'worker' ORDER BY name").all();
    const totals = db
      .prepare(
        `SELECT user_id, work_date, SUM(points) AS points, SUM(quantity) AS quantity
         FROM entries WHERE work_date BETWEEN ? AND ? GROUP BY user_id, work_date`
      )
      .all(from, to);
    const rows = workers.map((w) => {
      const days = totals.filter((t) => t.user_id === w.id);
      const points = round1(days.reduce((a, d) => a + d.points, 0));
      const target = targetFor(w) * days.length;
      const daysMet = days.filter((d) => d.points >= targetFor(w)).length;
      return {
        user_id: w.id,
        name: w.name,
        active: !!w.active,
        daily_target: targetFor(w),
        days_worked: days.length,
        days_met: daysMet,
        points,
        target,
        percent: target ? Math.round((points / target) * 100) : null,
        avg_per_day: days.length ? round1(points / days.length) : 0
      };
    });
    const stages = db
      .prepare(
        `SELECT s.id AS stage_id, s.name AS stage_name, s.unit_label,
                SUM(e.quantity) AS quantity, SUM(e.points) AS points
         FROM entries e JOIN stages s ON s.id = e.stage_id
         WHERE e.work_date BETWEEN ? AND ? GROUP BY s.id ORDER BY points DESC`
      )
      .all(from, to)
      .map((r) => ({ ...r, points: round1(r.points) }));
    return { from, to, workers: rows, stages };
  };

  const parseRange = (q) => {
    const to = isDate(q.to) ? q.to : localDate();
    const from = isDate(q.from) ? q.from : to;
    if (from > to) fail(400, 'تاريخ البداية بعد تاريخ النهاية');
    if (addDays(from, 366) < to) fail(400, 'أقصى مدة للتقرير سنة واحدة');
    return { from, to };
  };

  app.get('/api/reports', auth, adminOnly, (req, res) => {
    const { from, to } = parseRange(req.query);
    res.json(rangeReport(from, to));
  });

  app.get('/api/reports/export.csv', auth, adminOnly, (req, res) => {
    const { from, to } = parseRange(req.query);
    const rows = db
      .prepare(`${entrySelect} WHERE e.work_date BETWEEN ? AND ? ORDER BY e.work_date, u.name, e.id`)
      .all(from, to);
    const esc = (v) => {
      const s = v == null ? '' : String(v);
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['التاريخ', 'العامل', 'المرحلة', 'الكمية', 'الوحدة', 'نقاط/وحدة', 'النقاط', 'سجّلها', 'ملاحظة'];
    const lines = rows.map((r) =>
      [r.work_date, r.user_name, r.stage_name, r.quantity, r.unit_label, r.points_per_unit, r.points, r.created_by_name, r.note]
        .map(esc)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="injaz_${from}_${to}.csv"`);
    // BOM so Excel opens Arabic text correctly.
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
