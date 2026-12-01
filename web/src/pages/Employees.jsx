import { useState } from 'react';
import { api } from '../api.js';
import { digitsOnly, fmt } from '../format.js';
import {
  Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner, useAsync, useToast
} from '../components/ui.jsx';
import { Switch } from '../components/Switch.jsx';

export default function Employees() {
  const toast = useToast();
  const employees = useAsync(() => api('/employees?all=1'), []);
  const teams = useAsync(() => api('/teams?all=1'), []);
  const [editEmp, setEditEmp] = useState(null);
  const [editTeam, setEditTeam] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const emps = employees.data || [];
  const reloadAll = () => {
    employees.reload();
    teams.reload();
  };

  const toggleEmp = async (e) => {
    try {
      await api(`/employees/${e.id}`, { method: 'PUT', body: { active: !e.active } });
      toast(e.active ? `تم إيقاف ${e.name}` : `تم تفعيل ${e.name}`);
      reloadAll();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const removeTeam = async () => {
    setBusy(true);
    try {
      await api(`/teams/${deleting.id}`, { method: 'DELETE' });
      toast(`تم حذف ${deleting.name}`);
      teams.reload();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  return (
    <>
      <PageHeader
        title="العمال والمجموعات"
        subtitle="العمال لا يحتاجون حساب دخول. المدير أو المشرف يسجّل إنتاج المجموعة."
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        {/* Saved groups */}
        <Card className="p-0 sm:p-0">
          <div className="flex items-center justify-between gap-2 p-4 sm:px-6">
            <div>
              <h2 className="text-lg font-bold">المجموعات المحفوظة</h2>
              <p className="text-sm text-muted">اختصار لاختيار نفس الأشخاص بضغطة. يمكن دائماً تسجيل مجموعة مختلفة.</p>
            </div>
            <Button size="sm" onClick={() => setEditTeam({})}>＋ مجموعة</Button>
          </div>
          {teams.error && <div className="p-4"><ErrorBox>{teams.error}</ErrorBox></div>}
          {teams.loading && !teams.data && <div className="p-6"><Spinner /></div>}
          {teams.data && !teams.data.length && <EmptyState icon="👥" title="لا توجد مجموعات محفوظة" />}
          <ul className="divide-y divide-border border-t border-border">
            {(teams.data || []).map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 p-4 sm:px-6">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{t.name}</p>
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {t.members.map((m) => (
                      <li key={m.id} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${m.active ? 'bg-slate-soft text-slate' : 'bg-surface-2 text-muted line-through'}`}>
                        {m.name}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={() => setEditTeam(t)}>تعديل</Button>
                  <Button variant="danger-ghost" size="sm" onClick={() => setDeleting(t)}>حذف</Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>

        {/* Employees */}
        <Card className="p-0 sm:p-0">
          <div className="flex items-center justify-between gap-2 p-4 sm:px-6">
            <div>
              <h2 className="text-lg font-bold">العمال ({fmt(emps.filter((e) => e.active).length)})</h2>
              <p className="text-sm text-muted">الهدف اليومي لكل عامل يُجمع في هدف مجموعته.</p>
            </div>
            <Button size="sm" onClick={() => setEditEmp({})}>＋ عامل</Button>
          </div>
          {employees.error && <div className="p-4"><ErrorBox>{employees.error}</ErrorBox></div>}
          {employees.loading && !employees.data && <div className="p-6"><Spinner /></div>}
          {employees.data && !emps.length && <EmptyState icon="👷" title="لا يوجد عمال" />}
          <ul className="divide-y divide-border border-t border-border">
            {emps.map((e) => (
              <li key={e.id} className={`flex items-center gap-3 px-4 py-3 sm:px-6 ${e.active ? '' : 'opacity-60'}`}>
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary" aria-hidden="true">
                  {e.name.trim()[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {e.name}
                    {!e.active && <Badge tone="danger">موقوف</Badge>}
                  </p>
                  <p className="text-sm text-muted">
                    الهدف اليومي <span className="tabular">{fmt(e.target)}</span> نقطة{e.daily_target ? ' (خاص)' : ''}
                  </p>
                </div>
                <Switch checked={e.active} onChange={() => toggleEmp(e)} label={`تفعيل ${e.name}`} />
                <Button variant="ghost" size="sm" onClick={() => setEditEmp(e)}>تعديل</Button>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Dialog open={!!editEmp} onClose={() => setEditEmp(null)} title={editEmp?.id ? `تعديل ${editEmp.name}` : 'عامل جديد'}>
        {editEmp && (
          <EmployeeForm
            key={editEmp.id ?? 'new'}
            employee={editEmp}
            onCancel={() => setEditEmp(null)}
            onSaved={(m) => {
              toast(m);
              setEditEmp(null);
              reloadAll();
            }}
          />
        )}
      </Dialog>
      <Dialog open={!!editTeam} onClose={() => setEditTeam(null)} title={editTeam?.id ? `تعديل ${editTeam.name}` : 'مجموعة جديدة'}>
        {editTeam && (
          <TeamForm
            key={editTeam.id ?? 'new'}
            team={editTeam}
            employees={emps.filter((e) => e.active)}
            onCancel={() => setEditTeam(null)}
            onSaved={(m) => {
              toast(m);
              setEditTeam(null);
              teams.reload();
            }}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        title="حذف المجموعة؟"
        message={deleting ? `سيتم حذف «${deleting.name}» من المجموعات المحفوظة. التسجيلات السابقة لا تتأثر.` : ''}
        confirmLabel="حذف"
        danger
        loading={busy}
        onConfirm={removeTeam}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

function EmployeeForm({ employee, onCancel, onSaved }) {
  const [name, setName] = useState(employee.name ?? '');
  const [target, setTarget] = useState(employee.daily_target ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const body = { name, daily_target: target === '' ? null : Number(target) };
    try {
      if (employee.id) await api(`/employees/${employee.id}`, { method: 'PUT', body });
      else await api('/employees', { method: 'POST', body });
      onSaved(employee.id ? 'تم حفظ التعديلات' : `تمت إضافة ${name.trim()}`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="الاسم">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
      <Field label="هدف يومي خاص" hint="اتركه فارغاً لاستخدام هدف الوردية العام (مثلاً لعامل بدوام جزئي: 240)">
        {(a) => (
          <Input {...a} type="text" inputMode="numeric" autoComplete="off" dir="ltr" className="tabular w-40 text-center"
            value={target} onChange={(e) => setTarget(digitsOnly(e.target.value))} placeholder="480" />
        )}
      </Field>
      <ErrorBox>{error}</ErrorBox>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>إلغاء</Button>
        <Button type="submit" loading={saving} disabled={!name.trim()}>{employee.id ? 'حفظ' : 'إضافة'}</Button>
      </div>
    </form>
  );
}

function TeamForm({ team, employees, onCancel, onSaved }) {
  const [name, setName] = useState(team.name ?? '');
  const [ids, setIds] = useState(team.members?.filter((m) => m.active).map((m) => m.id) ?? []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const toggle = (id) => setIds((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const body = { name, employee_ids: ids };
    try {
      if (team.id) await api(`/teams/${team.id}`, { method: 'PUT', body });
      else await api('/teams', { method: 'POST', body });
      onSaved(team.id ? 'تم حفظ المجموعة' : `تمت إضافة ${name.trim()}`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="اسم المجموعة">
        {(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: خط التغرية" autoFocus />}
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">الأعضاء ({fmt(ids.length)})</legend>
        <div className="flex flex-wrap gap-2">
          {employees.map((e) => {
            const on = ids.includes(e.id);
            return (
              <label key={e.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-semibold has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-ring ${on ? 'border-slate bg-slate-soft text-slate' : 'border-border hover:bg-surface-2'}`}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(e.id)} />
                <span aria-hidden="true">{on ? '✓' : '+'}</span>
                {e.name}
              </label>
            );
          })}
        </div>
      </fieldset>
      <ErrorBox>{error}</ErrorBox>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>إلغاء</Button>
        <Button type="submit" loading={saving} disabled={!name.trim() || !ids.length}>{team.id ? 'حفظ' : 'إضافة'}</Button>
      </div>
    </form>
  );
}
