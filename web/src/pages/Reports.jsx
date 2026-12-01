import { useState } from 'react';
import { api, downloadCsv } from '../api.js';
import { fmt, shiftDays, todayIso } from '../format.js';
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner, StatusBadge, useAsync, useToast } from '../components/ui.jsx';

const presets = () => {
  const t = todayIso();
  return [
    { key: 'today', label: 'اليوم', from: t, to: t },
    { key: '7', label: 'آخر 7 أيام', from: shiftDays(t, -6), to: t },
    { key: 'month', label: 'هذا الشهر', from: t.slice(0, 8) + '01', to: t },
    { key: '30', label: 'آخر 30 يوماً', from: shiftDays(t, -29), to: t }
  ];
};

export default function AdminReports() {
  const toast = useToast();
  const [range, setRange] = useState(presets()[1]);
  const [exporting, setExporting] = useState(false);
  const report = useAsync(() => api(`/reports?from=${range.from}&to=${range.to}`), [range.from, range.to]);
  const groups = report.data?.groups || [];
  const employees = report.data?.employees || [];
  const stages = report.data?.stages || [];
  const maxStage = Math.max(1, ...stages.map((s) => s.points));

  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadCsv(`/reports/export.csv?from=${range.from}&to=${range.to}`, `injaz_${range.from}_${range.to}.csv`);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="التقارير"
        subtitle="الهدف يُحسب على الأيام التي عمل فيها كل شخص فقط، فلا تُحسب أيام الإجازة ضده."
        actions={<Button variant="outline" onClick={exportCsv} loading={exporting}>تنزيل Excel (CSV)</Button>}
      />

      <Card className="mb-6">
        <div className="flex flex-wrap items-end gap-3">
          <div role="group" aria-label="فترة سريعة" className="flex flex-wrap gap-2">
            {presets().map((p) => (
              <Button key={p.key} size="sm" variant={range.key === p.key ? 'primary' : 'secondary'} aria-pressed={range.key === p.key}
                onClick={() => setRange(p)}>
                {p.label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-3">
            <Field label="من">
              {(a) => <Input {...a} type="date" className="w-auto" value={range.from} max={range.to}
                onChange={(e) => e.target.value && setRange({ ...range, key: 'custom', from: e.target.value })} />}
            </Field>
            <Field label="إلى">
              {(a) => <Input {...a} type="date" className="w-auto" value={range.to} min={range.from} max={todayIso()}
                onChange={(e) => e.target.value && setRange({ ...range, key: 'custom', to: e.target.value })} />}
            </Field>
          </div>
        </div>
      </Card>

      {report.error && <ErrorBox>{report.error}</ErrorBox>}
      {report.loading && !report.data && <Spinner label="جاري التحميل…" />}

      {report.data && (
        <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
          <div className="flex flex-col gap-6">
            <ReportTable
              title="أداء المجموعات"
              caption={`أداء المجموعات من ${range.from} إلى ${range.to}`}
              empty="لا يوجد إنتاج في هذه الفترة"
              heads={['المجموعة', 'أيام العمل', 'أيام تحقيق الهدف', 'النقاط', 'الهدف', 'الإنجاز']}
              rows={groups.map((g) => ({
                key: g.key,
                cells: [
                  <span key="n">
                    <span className="block font-semibold">{g.label}</span>
                    <span className="block text-xs font-normal text-muted">{g.members.map((m) => m.name).join('، ')}</span>
                  </span>,
                  fmt(g.days), fmt(g.days_met), <b key="p">{fmt(g.points)}</b>, fmt(g.target)
                ],
                percent: g.percent
              }))}
            />
            <ReportTable
              title="نصيب كل عامل"
              note="نقاط العامل = نصيب متساوٍ من إنتاج كل مجموعة عمل فيها."
              caption="نصيب كل عامل"
              empty="لا توجد بيانات"
              heads={['العامل', 'أيام العمل', 'النقاط', 'الهدف', 'متوسط اليوم', 'الإنجاز']}
              rows={employees.map((e) => ({
                key: e.id,
                cells: [<span key="n" className="font-semibold">{e.name}</span>, fmt(e.days_worked), <b key="p">{fmt(e.points)}</b>, fmt(e.target), fmt(e.avg_per_day)],
                percent: e.percent
              }))}
            />
          </div>

          <Card>
            <h2 className="mb-4 text-lg font-bold">الإنتاج حسب المرحلة</h2>
            {!stages.length ? (
              <EmptyState icon="🧩" title="لا توجد بيانات" />
            ) : (
              <ul className="flex flex-col gap-4">
                {stages.map((s) => (
                  <li key={s.stage_id}>
                    <div className="mb-1 flex justify-between gap-2 text-sm">
                      <span className="font-semibold">{s.stage_name}</span>
                      <span className="tabular text-muted">
                        {fmt(s.quantity)} {s.unit_label} · <b className="text-text">{fmt(s.points)}</b> نقطة
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-surface-2" aria-hidden="true">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${(s.points / maxStage) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function ReportTable({ title, note, caption, empty, heads, rows }) {
  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      <div className="p-4 sm:px-6">
        <h2 className="text-lg font-bold">{title}</h2>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {!rows.length ? (
        <EmptyState icon="📈" title={empty} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-start text-sm">
            <caption className="sr-only">{caption}</caption>
            <thead className="bg-surface-2 text-muted">
              <tr>
                {heads.map((h) => (
                  <th key={h} scope="col" className="px-4 py-3 text-start font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.key}>
                  {r.cells.map((c, i) =>
                    i === 0 ? (
                      <th key={i} scope="row" className="px-4 py-3 text-start font-normal">{c}</th>
                    ) : (
                      <td key={i} className="tabular whitespace-nowrap px-4 py-3">{c}</td>
                    )
                  )}
                  <td className="px-4 py-3">
                    {r.percent == null ? (
                      <span className="text-muted">—</span>
                    ) : (
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        <span className="tabular font-bold">{fmt(r.percent)}٪</span>
                        <StatusBadge percent={r.percent} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
