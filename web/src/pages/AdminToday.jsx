import { useState } from 'react';
import { api } from '../api.js';
import { fmt, fmtDate, todayIso } from '../format.js';
import {
  Card, Dialog, EmptyState, ErrorBox, PageHeader, ProgressBar, Spinner, StatusBadge, useAsync
} from '../components/ui.jsx';
import { DateNav } from '../components/DateNav.jsx';
import { LogForm } from '../components/LogForm.jsx';
import { EntryList } from '../components/EntryList.jsx';
import { ShiftProgress } from '../components/ShiftProgress.jsx';

export default function AdminToday() {
  const [date, setDate] = useState(todayIso());
  const [selected, setSelected] = useState(null);
  const report = useAsync(() => api(`/reports?from=${date}&to=${date}`), [date]);

  const workers = (report.data?.workers || [])
    .filter((w) => w.active)
    .map((w) => ({ ...w, pct: Math.round((w.points / w.daily_target) * 100) }))
    .sort((a, b) => b.pct - a.pct);
  const met = workers.filter((w) => w.pct >= 100).length;
  const logged = workers.filter((w) => w.points > 0);
  const avg = logged.length ? Math.round(logged.reduce((a, w) => a + w.pct, 0) / logged.length) : 0;
  const total = workers.reduce((a, w) => a + w.points, 0);

  return (
    <>
      <PageHeader
        title={date === todayIso() ? 'لوحة اليوم' : 'لوحة يوم سابق'}
        subtitle={fmtDate(date)}
        actions={<DateNav value={date} onChange={setDate} />}
      />

      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi label="حققوا الهدف" value={`${fmt(met)} / ${fmt(workers.length)}`} />
        <Kpi label="سجّلوا إنتاجاً" value={fmt(logged.length)} />
        <Kpi label="متوسط الإنجاز" value={`${fmt(avg)}٪`} hint="لمن سجّل فقط" />
        <Kpi label="إجمالي النقاط" value={fmt(total)} />
      </dl>

      <Card>
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">العمال</h2>
          <p className="text-sm text-muted">اضغط على عامل لعرض تفاصيله أو التسجيل نيابةً عنه</p>
        </div>
        {report.error && <ErrorBox>{report.error}</ErrorBox>}
        {report.loading && !report.data && <Spinner label="جاري التحميل…" />}
        {report.data && !workers.length && (
          <EmptyState icon="👷" title="لا يوجد عمال">أضف العمال من صفحة «العمال».</EmptyState>
        )}
        <ul className="flex flex-col gap-2">
          {workers.map((w) => (
            <li key={w.user_id}>
              <button
                onClick={() => setSelected(w)}
                className="flex w-full flex-col gap-2 rounded-xl border border-transparent p-3 text-start transition-colors hover:border-border hover:bg-surface-2"
              >
                <div className="flex w-full flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">{w.name}</span>
                  <span className="flex items-center gap-2">
                    <span className="tabular text-sm text-muted">
                      <span className="font-bold text-text">{fmt(w.points)}</span> / {fmt(w.daily_target)}
                    </span>
                    {w.points > 0 ? <StatusBadge percent={w.pct} /> : <span className="text-xs text-muted">لم يسجل بعد</span>}
                  </span>
                </div>
                <ProgressBar points={w.points} target={w.daily_target} label={`تقدم ${w.name}`} />
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <WorkerDayDialog worker={selected} date={date} onClose={() => setSelected(null)} onChanged={report.reload} />
    </>
  );
}

function Kpi({ label, value, hint }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-surface p-4">
      <div className="brand-stripe absolute inset-x-0 top-0 h-1" aria-hidden="true" />
      <dt className="text-sm text-muted">
        {label}
        {hint && <span className="block text-xs">{hint}</span>}
      </dt>
      <dd className="tabular mt-1 text-2xl font-bold">{value}</dd>
    </div>
  );
}

function WorkerDayDialog({ worker, date, onClose, onChanged }) {
  const open = !!worker;
  const id = worker?.user_id;
  const stages = useAsync(() => (open ? api('/stages') : Promise.resolve([])), [open]);
  const day = useAsync(
    () =>
      open
        ? Promise.all([api(`/summary?user_id=${id}&date=${date}`), api(`/entries?user_id=${id}&date=${date}`)]).then(
            ([summary, entries]) => ({ summary, entries })
          )
        : Promise.resolve(null),
    [open, id, date]
  );
  const refresh = () => {
    day.reload();
    onChanged();
  };
  return (
    <Dialog open={open} onClose={onClose} title={worker ? `${worker.name} · ${fmtDate(date)}` : ''} wide>
      {day.data ? (
        <div className="grid gap-5 md:grid-cols-2">
          <div className="flex flex-col gap-5">
            <ShiftProgress summary={day.data.summary} />
            <div>
              <h3 className="mb-1 font-bold">التسجيلات ({fmt(day.data.entries.length)})</h3>
              <EntryList entries={day.data.entries} onChanged={refresh} showAuthor />
            </div>
          </div>
          <div className="rounded-2xl border border-border p-4">
            <h3 className="mb-1 font-bold">تسجيل نيابةً عن العامل</h3>
            <p className="mb-4 text-sm text-muted">يُسجَّل بتاريخ {fmtDate(date)} وباسمك كمسجِّل.</p>
            {stages.data && <LogForm stages={stages.data} userId={id} workDate={date} onSaved={refresh} />}
          </div>
        </div>
      ) : day.error ? (
        <ErrorBox>{day.error}</ErrorBox>
      ) : (
        <Spinner label="جاري التحميل…" />
      )}
    </Dialog>
  );
}
