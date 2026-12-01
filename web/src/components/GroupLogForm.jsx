import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { digitsOnly, fmt, fmtDate, fmtMinutes, pointsWord, todayIso } from '../format.js';
import { Button, EmptyState, ErrorBox, Input, useToast } from './ui.jsx';

const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Manager logs one production record for a group:
 * who worked (pick a saved group or tap people) -> which stage -> how many units.
 * `prefill` = { ids, teamId, nonce } lets a group card load its members here.
 */
export function GroupLogForm({ employees, teams, stages, workDate, prefill, onSaved }) {
  const toast = useToast();
  const [ids, setIds] = useState([]);
  const [teamId, setTeamId] = useState(null);
  const [stageId, setStageId] = useState(null);
  const [qty, setQty] = useState('');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const qtyRef = useRef(null);
  const topRef = useRef(null);

  useEffect(() => {
    if (!prefill) return;
    setIds(prefill.ids);
    setTeamId(prefill.teamId ?? null);
    setError('');
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [prefill]);

  const team = teams.find((t) => t.id === teamId);
  // Editing the members of a saved group turns it into a custom group
  useEffect(() => {
    if (team && !sameSet(team.members.map((m) => m.id), ids)) setTeamId(null);
  }, [ids, team]);

  const stage = stages.find((s) => s.id === stageId);
  const n = Number(qty) || 0;
  const points = stage ? Math.round(n * stage.points_per_unit * 100) / 100 : 0;
  const share = ids.length ? points / ids.length : 0;
  const shown = useMemo(() => {
    const q = query.trim();
    return q ? employees.filter((e) => e.name.includes(q)) : employees;
  }, [employees, query]);

  const toggle = (id) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const pickTeam = (t) => {
    const activeIds = t.members.filter((m) => m.active).map((m) => m.id);
    setIds(activeIds);
    setTeamId(t.id);
    setError('');
  };
  const pickStage = (id) => {
    setStageId(id);
    setTimeout(() => qtyRef.current?.focus(), 0);
  };
  const bump = (d) => setQty(String(Math.max(0, n + d)));

  const submit = async (e) => {
    e.preventDefault();
    if (!ids.length) return setError('اختر العمال الذين عملوا');
    if (!stage) return setError('اختر المرحلة');
    if (n < 1) return setError('أدخل الكمية');
    setSaving(true);
    setError('');
    try {
      await api('/entries', {
        method: 'POST',
        body: { employee_ids: ids, team_id: teamId, stage_id: stage.id, quantity: n, work_date: workDate }
      });
      toast(`تم تسجيل ${fmt(n)} ${stage.unit_label} ${stage.name} (+${fmt(points)} ${pointsWord(points)})`);
      // Keep the group selected: the next record is usually the same people on another stage.
      setQty('');
      setStageId(null);
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!stages.length || !employees.length)
    return (
      <EmptyState icon="🧩" title={!stages.length ? 'لا توجد مراحل بعد' : 'لا يوجد عمال بعد'}>
        يجب على المدير إضافة {!stages.length ? 'المراحل ونقاطها' : 'العمال'} أولاً.
      </EmptyState>
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate ref={topRef}>
      {workDate !== todayIso() && (
        <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">
          التسجيل بتاريخ {fmtDate(workDate)}
        </p>
      )}

      {/* 1. who */}
      <fieldset>
        <legend className="mb-3 flex w-full items-center justify-between gap-2 font-semibold">
          <span>1. من عمل؟</span>
          {ids.length > 0 && (
            <span className="flex items-center gap-2 text-sm font-normal">
              <span className="rounded-full bg-primary-soft px-2.5 py-0.5 font-semibold text-primary">
                {team ? team.name : 'مجموعة مخصصة'} · {fmt(ids.length)}
              </span>
              <button type="button" className="min-h-9 px-1 text-muted underline-offset-2 hover:underline" onClick={() => { setIds([]); setTeamId(null); }}>
                مسح
              </button>
            </span>
          )}
        </legend>

        {teams.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="المجموعات المحفوظة">
            {teams.map((t) => {
              const on = t.id === teamId;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pickTeam(t)}
                  className={`min-h-11 rounded-xl border-2 px-3 text-sm font-bold transition-colors ${
                    on ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface hover:border-primary/50'
                  }`}
                >
                  {t.name} <span className="font-normal opacity-80">· {fmt(t.members.length)}</span>
                </button>
              );
            })}
          </div>
        )}

        {employees.length > 12 && (
          <Input
            type="search"
            aria-label="بحث عن عامل"
            placeholder="ابحث بالاسم…"
            className="mb-3"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        <div className="flex flex-wrap gap-2">
          {shown.map((e) => {
            const on = ids.includes(e.id);
            return (
              <label
                key={e.id}
                className={`flex min-h-11 cursor-pointer select-none items-center gap-2 rounded-full border px-3 text-sm font-semibold transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring ${
                  on ? 'border-slate bg-slate-soft text-slate' : 'border-border bg-surface text-text hover:bg-surface-2'
                }`}
              >
                <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(e.id)} />
                <span
                  aria-hidden="true"
                  className={`grid size-5 place-items-center rounded-full text-[11px] ${on ? 'bg-slate text-white' : 'border border-border'}`}
                >
                  {on ? '✓' : ''}
                </span>
                {e.name}
              </label>
            );
          })}
          {!shown.length && <p className="text-sm text-muted">لا يوجد عامل بهذا الاسم</p>}
        </div>
      </fieldset>

      {/* 2. stage */}
      <fieldset>
        <legend className="mb-3 font-semibold">2. المرحلة</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {stages.map((s) => {
            const on = s.id === stageId;
            return (
              <label
                key={s.id}
                className={`relative flex min-h-20 cursor-pointer flex-col justify-center gap-1 rounded-2xl border-2 p-3 transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring ${
                  on ? 'border-primary bg-primary-soft' : 'border-border bg-surface hover:border-primary/50'
                }`}
              >
                <input type="radio" name="stage" className="sr-only" checked={on} onChange={() => pickStage(s.id)} />
                <span className="text-lg font-bold leading-snug">{s.name}</span>
                <span className="text-sm text-muted">
                  <span className="tabular font-semibold text-text">{fmt(s.points_per_unit)}</span> {pointsWord(s.points_per_unit)} /{' '}
                  {s.unit_label}
                </span>
                {on && (
                  <span aria-hidden="true" className="absolute end-3 top-3 grid size-6 place-items-center rounded-full bg-primary text-sm text-on-primary">
                    ✓
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* 3. quantity */}
      <div>
        <label htmlFor="qty" className="mb-3 block font-semibold">
          3. الكمية التي أنجزتها المجموعة{stage ? ` (${stage.unit_label})` : ''}
        </label>
        <div className="flex items-stretch gap-2">
          <Button type="button" variant="secondary" size="icon" className="size-14 text-2xl" onClick={() => bump(-1)} aria-label="إنقاص واحد" disabled={n <= 0}>
            −
          </Button>
          <input
            id="qty"
            ref={qtyRef}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            dir="ltr"
            value={qty}
            onChange={(e) => setQty(digitsOnly(e.target.value).slice(0, 7))}
            placeholder="0"
            className="tabular min-h-14 w-full min-w-0 rounded-xl border border-border bg-surface text-center text-2xl font-bold focus:border-primary focus:outline-none focus:ring-3 focus:ring-primary/25"
          />
          <Button type="button" variant="secondary" size="icon" className="size-14 text-2xl" onClick={() => bump(1)} aria-label="زيادة واحد">
            +
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {[10, 50, 100].map((d) => (
            <Button key={d} type="button" variant="outline" size="sm" onClick={() => bump(d)}>
              +{d}
            </Button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="carton rounded-2xl bg-surface-2 p-4 text-center">
        {stage && n > 0 && ids.length > 0 ? (
          <>
            <p>
              <span className="tabular text-muted">
                {fmt(n)} × {fmt(stage.points_per_unit)} =
              </span>{' '}
              <span className="tabular text-2xl font-bold text-primary">{fmt(points)}</span>{' '}
              <span className="font-semibold">{pointsWord(points)} للمجموعة</span>
            </p>
            <p className="mt-1 text-sm text-muted">
              ≈ {fmtMinutes(points)} عمل · نصيب كل فرد <b className="tabular text-text">{fmt(share)}</b> من {fmt(ids.length)}
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">اختر العمال والمرحلة وأدخل الكمية لرؤية النقاط</p>
        )}
      </div>

      <ErrorBox>{error}</ErrorBox>
      <Button type="submit" size="lg" loading={saving} disabled={!ids.length || !stage || n < 1}>
        تسجيل
      </Button>
    </form>
  );
}
