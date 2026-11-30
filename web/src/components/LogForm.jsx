import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { digitsOnly, fmt, fmtMinutes, pointsWord } from '../format.js';
import { Button, EmptyState, ErrorBox, useToast } from './ui.jsx';

const QUICK = [1, 5, 10, 50];

/** Pick a stage, enter how many units were finished, see the points before saving. */
export function LogForm({ stages, userId, workDate, onSaved }) {
  const toast = useToast();
  const [stageId, setStageId] = useState(null);
  const [qty, setQty] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const qtyRef = useRef(null);

  useEffect(() => {
    if (stageId && !stages.some((s) => s.id === stageId)) setStageId(null);
  }, [stages, stageId]);

  const stage = stages.find((s) => s.id === stageId);
  const n = Number(qty) || 0;
  const points = stage ? Math.round(n * stage.points_per_unit * 100) / 100 : 0;

  const pick = (id) => {
    setStageId(id);
    setError('');
    setTimeout(() => qtyRef.current?.focus(), 0);
  };
  const bump = (d) => setQty(String(Math.max(0, n + d)));

  const submit = async (e) => {
    e.preventDefault();
    if (!stage) return setError('اختر المرحلة أولاً');
    if (n < 1) return setError('أدخل الكمية');
    setSaving(true);
    setError('');
    try {
      await api('/entries', {
        method: 'POST',
        body: { stage_id: stage.id, quantity: n, user_id: userId, work_date: workDate }
      });
      toast(`تم تسجيل ${fmt(n)} ${stage.unit_label} ${stage.name} (+${fmt(points)} ${pointsWord(points)})`);
      setQty('');
      onSaved?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (!stages.length)
    return (
      <EmptyState icon="🧩" title="لا توجد مراحل بعد">
        يجب على المدير إضافة المراحل ونقاطها أولاً.
      </EmptyState>
    );

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <fieldset>
        <legend className="mb-3 font-semibold">1. اختر المرحلة</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup">
          {stages.map((s) => {
            const on = s.id === stageId;
            return (
              <label
                key={s.id}
                className={`relative flex min-h-20 cursor-pointer flex-col justify-center gap-1 rounded-2xl border-2 p-3 transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring ${
                  on ? 'border-primary bg-primary-soft' : 'border-border bg-surface hover:border-primary/50'
                }`}
              >
                <input
                  type="radio"
                  name="stage"
                  className="sr-only"
                  checked={on}
                  onChange={() => pick(s.id)}
                />
                <span className="text-lg font-bold leading-snug">{s.name}</span>
                <span className="text-sm text-muted">
                  <span className="tabular font-semibold text-text">{fmt(s.points_per_unit)}</span>{' '}
                  {pointsWord(s.points_per_unit)} / {s.unit_label}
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

      <div>
        <label htmlFor="qty" className="mb-3 block font-semibold">
          2. الكمية المنجزة{stage ? ` (${stage.unit_label})` : ''}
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
            onChange={(e) => setQty(digitsOnly(e.target.value).slice(0, 6))}
            placeholder="0"
            className="tabular min-h-14 w-full min-w-0 rounded-xl border border-border bg-surface text-center text-2xl font-bold focus:border-primary focus:outline-none focus:ring-3 focus:ring-primary/25"
          />
          <Button type="button" variant="secondary" size="icon" className="size-14 text-2xl" onClick={() => bump(1)} aria-label="زيادة واحد">
            +
          </Button>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {QUICK.slice(1).map((d) => (
            <Button key={d} type="button" variant="outline" size="sm" onClick={() => bump(d)}>
              +{d}
            </Button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="carton rounded-2xl bg-surface-2 p-4">
        {stage && n > 0 ? (
          <p className="text-center">
            <span className="tabular text-muted">
              {fmt(n)} × {fmt(stage.points_per_unit)} =
            </span>{' '}
            <span className="tabular text-2xl font-bold text-primary">{fmt(points)}</span>{' '}
            <span className="font-semibold">{pointsWord(points)}</span>
            <span className="block text-sm text-muted">≈ {fmtMinutes(points)} عمل</span>
          </p>
        ) : (
          <p className="text-center text-sm text-muted">اختر المرحلة وأدخل الكمية لرؤية النقاط</p>
        )}
      </div>

      <ErrorBox>{error}</ErrorBox>
      <Button type="submit" size="lg" loading={saving} disabled={!stage || n < 1}>
        تسجيل
      </Button>
    </form>
  );
}
