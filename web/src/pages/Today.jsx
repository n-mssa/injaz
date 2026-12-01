import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { fmt, fmtDate, fmtTime, pointsWord, todayIso } from '../format.js';
import {
  Button, Card, ConfirmDialog, EmptyState, ErrorBox, PageHeader, ProgressBar, Spinner, StatusBadge, useAsync, useToast
} from '../components/ui.jsx';
import { DateNav } from '../components/DateNav.jsx';
import { GroupLogForm } from '../components/GroupLogForm.jsx';

export default function Today() {
  const [date, setDate] = useState(todayIso());
  const [prefill, setPrefill] = useState(null);
  const day = useAsync(() => api(`/day?date=${date}`), [date]);
  const setup = useAsync(
    () => Promise.all([api('/employees'), api('/teams'), api('/stages')]).then(([employees, teams, stages]) => ({ employees, teams, stages })),
    []
  );
  const t = day.data?.totals;

  return (
    <>
      <PageHeader
        title={date === todayIso() ? 'لوحة اليوم' : 'لوحة يوم سابق'}
        subtitle={fmtDate(date)}
        actions={<DateNav value={date} onChange={setDate} />}
      />

      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="مجموعات حققت الهدف" value={t ? `${fmt(t.groups_met)} / ${fmt(t.groups)}` : '…'} />
        <Kpi label="عمال اشتغلوا" value={t ? fmt(t.employees) : '…'} />
        <Kpi label="الإنجاز الكلي" value={t ? `${fmt(t.percent)}٪` : '…'} hint={t ? `${fmt(t.points)} من ${fmt(t.target)}` : ''} />
        <Kpi label="إجمالي النقاط" value={t ? fmt(t.points) : '…'} />
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-[1.05fr_1fr]">
        <Card>
          <h2 className="mb-4 text-lg font-bold">تسجيل إنتاج مجموعة</h2>
          {setup.data ? (
            <GroupLogForm {...setup.data} workDate={date} prefill={prefill} onSaved={day.reload} />
          ) : setup.error ? (
            <ErrorBox>{setup.error}</ErrorBox>
          ) : (
            <Spinner label="جاري التحميل…" />
          )}
        </Card>

        <section aria-labelledby="groups-h" className="flex flex-col gap-4">
          <h2 id="groups-h" className="text-lg font-bold">
            المجموعات {day.data ? `(${fmt(day.data.groups.length)})` : ''}
          </h2>
          {day.error && <ErrorBox>{day.error}</ErrorBox>}
          {day.loading && !day.data && <Spinner label="جاري التحميل…" />}
          {day.data && !day.data.groups.length && (
            <Card>
              <EmptyState icon="👥" title="لا يوجد إنتاج مسجل لهذا اليوم">
                اختر العمال الذين عملوا معاً، ثم المرحلة والكمية، واضغط «تسجيل».
              </EmptyState>
            </Card>
          )}
          {day.data?.groups.map((g) => (
            <GroupCard
              key={g.key}
              group={g}
              onChanged={day.reload}
              onAdd={() => setPrefill({ ids: g.members.map((m) => m.id), teamId: g.team_name ? g.entries[0].team_id : null, nonce: Date.now() })}
            />
          ))}
        </section>
      </div>
    </>
  );
}

function Kpi({ label, value, hint }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-surface p-4">
      <div className="brand-stripe absolute inset-x-0 top-0 h-1" aria-hidden="true" />
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="tabular mt-1 text-2xl font-bold">{value}</dd>
      {hint && <dd className="tabular text-xs text-muted">{hint}</dd>}
    </div>
  );
}

function GroupCard({ group: g, onChanged, onAdd }) {
  const toast = useToast();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const title = g.team_name || 'مجموعة مخصصة';

  const remove = async () => {
    setBusy(true);
    try {
      await api(`/entries/${pending.id}`, { method: 'DELETE' });
      toast('تم حذف التسجيل');
      onChanged();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  return (
    <Card as="article" className={`p-4 sm:p-5 ${g.percent >= 100 ? 'celebrate' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">{title}</h3>
          <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="الأعضاء">
            {g.members.map((m) => (
              <li key={m.id} className="rounded-full bg-slate-soft px-2.5 py-0.5 text-xs font-semibold text-slate">
                {m.name}
                {g.split_member_ids.includes(m.id) && <span title="عمل في أكثر من مجموعة اليوم، فهدفه مقسوم بينها"> ½</span>}
              </li>
            ))}
          </ul>
        </div>
        <div className="text-end">
          <p className="tabular text-sm text-muted">
            <span className="text-xl font-bold text-text">{fmt(g.points)}</span> / {fmt(g.target)}
          </p>
          <div className="mt-1 flex items-center justify-end gap-2">
            <span className="tabular text-sm font-bold">{fmt(g.percent)}٪</span>
            <StatusBadge percent={g.percent} />
          </div>
        </div>
      </div>

      <div className="mt-3">
        <ProgressBar points={g.points} target={g.target} label={`تقدم ${title}`} />
        <p className="mt-1.5 text-xs text-muted">
          الهدف = {fmt(g.members.length)} {g.members.length >= 3 && g.members.length <= 10 ? 'عمال' : 'عامل'} × هدف كل منهم
          {g.split_member_ids.length > 0 && ' (½ = يعمل في مجموعتين اليوم)'}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? 'إخفاء' : 'عرض'} التسجيلات ({fmt(g.entries.length)})
        </Button>
        <Button variant="outline" size="sm" onClick={onAdd}>
          ＋ تسجيل لهذه المجموعة
        </Button>
      </div>

      {open && (
        <ul className="mt-3 divide-y divide-border border-t border-border">
          {g.entries.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{e.stage_name}</p>
                <p className="text-sm text-muted">
                  <span className="tabular">{fmt(e.quantity)}</span> {e.unit_label} × <span className="tabular">{fmt(e.points_per_unit)}</span> ·{' '}
                  {fmtTime(e.created_at)}
                  {e.created_by_name ? ` · ${e.created_by_name}` : ''}
                </p>
              </div>
              <p className="tabular shrink-0 font-bold">
                {fmt(e.points)} <span className="text-sm font-normal text-muted">{pointsWord(e.points)}</span>
              </p>
              {(user.role === 'admin' || e.created_by === user.id) && (
                <Button variant="danger-ghost" size="icon" onClick={() => setPending(e)} aria-label={`حذف تسجيل ${e.stage_name}`}>
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!pending}
        title="حذف التسجيل؟"
        message={pending ? `سيتم حذف ${fmt(pending.quantity)} ${pending.unit_label} ${pending.stage_name} (${fmt(pending.points)} ${pointsWord(pending.points)}) من ${title}.` : ''}
        confirmLabel="حذف"
        danger
        loading={busy}
        onConfirm={remove}
        onCancel={() => setPending(null)}
      />
    </Card>
  );
}
