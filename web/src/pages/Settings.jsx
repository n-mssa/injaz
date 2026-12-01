import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { decimalOnly, digitsOnly, fmtMinutes } from '../format.js';
import { useAuth } from '../App.jsx';
import { Badge, Button, Card, Dialog, ErrorBox, Field, Input, PageHeader, Select, Spinner, useAsync, useToast } from '../components/ui.jsx';
import { Switch } from '../components/Switch.jsx';

export default function AdminSettings() {
  const toast = useToast();
  const settings = useAsync(() => api('/settings'), []);
  const [hours, setHours] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (settings.data) setHours(String(settings.data.shift_target / 60));
  }, [settings.data]);

  const points = Math.round(Number(hours) * 60);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api('/settings', { method: 'PUT', body: { shift_target: points } });
      toast('تم حفظ هدف الوردية');
      settings.reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title="الإعدادات" />
      <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <h2 className="mb-1 text-lg font-bold">هدف الوردية</h2>
        <p className="mb-4 text-sm text-muted">كل ساعة عمل = 60 نقطة لكل عامل. هدف المجموعة = مجموع أهداف أعضائها. يمكن تحديد هدف مختلف لعامل معين من صفحة العمال.</p>
        {!settings.data ? (
          settings.error ? <ErrorBox>{settings.error}</ErrorBox> : <Spinner />
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field label="عدد ساعات الوردية">
              {(a) => (
                <Input {...a} type="text" inputMode="decimal" autoComplete="off" dir="ltr"
                  className="tabular w-40 text-center" value={hours} onChange={(e) => setHours(decimalOnly(e.target.value))} />
              )}
            </Field>
            <p className="rounded-xl bg-primary-soft p-3 text-primary" aria-live="polite">
              الهدف: <b className="tabular">{points > 0 ? points : '—'}</b> نقطة لكل وردية{points > 0 ? ` (${fmtMinutes(points)})` : ''}
            </p>
            <ErrorBox>{error}</ErrorBox>
            <div>
              <Button type="submit" loading={saving} disabled={!(points > 0) || points === settings.data.shift_target}>حفظ</Button>
            </div>
          </form>
        )}
      </Card>
      <Accounts />
      </div>
    </>
  );
}

function Accounts() {
  const toast = useToast();
  const { user: me } = useAuth();
  const users = useAsync(() => api('/users'), []);
  const [editing, setEditing] = useState(null);
  const toggle = async (u) => {
    try {
      await api(`/users/${u.id}`, { method: 'PUT', body: { active: !u.active } });
      toast(u.active ? `تم إيقاف حساب ${u.name}` : `تم تفعيل حساب ${u.name}`);
      users.reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <Card className="p-0 sm:p-0">
      <div className="flex items-center justify-between gap-2 p-4 sm:px-6">
        <div>
          <h2 className="text-lg font-bold">حسابات الدخول</h2>
          <p className="text-sm text-muted">المدير: كل الصلاحيات. المشرف: يسجّل الإنتاج ويرى التقارير.</p>
        </div>
        <Button size="sm" onClick={() => setEditing({ role: 'supervisor' })}>＋ حساب</Button>
      </div>
      {users.error && <div className="p-4"><ErrorBox>{users.error}</ErrorBox></div>}
      {!users.data && !users.error && <div className="p-6"><Spinner /></div>}
      <ul className="divide-y divide-border border-t border-border">
        {(users.data || []).map((u) => (
          <li key={u.id} className={`flex items-center gap-3 px-4 py-3 sm:px-6 ${u.active ? '' : 'opacity-60'}`}>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                {u.name}
                {u.role === 'admin' ? <Badge tone="primary">مدير</Badge> : <Badge>مشرف</Badge>}
              </p>
              <p className="text-sm text-muted" dir="ltr" style={{ textAlign: 'end' }}>{u.username}</p>
            </div>
            <Switch checked={u.active} onChange={() => toggle(u)} label={`تفعيل حساب ${u.name}`} disabled={u.id === me.id} />
            <Button variant="ghost" size="sm" onClick={() => setEditing(u)}>تعديل</Button>
          </li>
        ))}
      </ul>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `تعديل ${editing.name}` : 'حساب جديد'}>
        {editing && (
          <AccountForm key={editing.id ?? 'new'} user={editing} isSelf={editing.id === me.id} onCancel={() => setEditing(null)}
            onSaved={(m) => { toast(m); setEditing(null); users.reload(); }} />
        )}
      </Dialog>
    </Card>
  );
}

function AccountForm({ user, isSelf, onCancel, onSaved }) {
  const isNew = !user.id;
  const [f, setF] = useState({ name: user.name ?? '', username: user.username ?? '', pin: '', role: user.role ?? 'supervisor' });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const body = { ...f };
    if (!isNew && !body.pin) delete body.pin;
    try {
      if (isNew) await api('/users', { method: 'POST', body });
      else await api(`/users/${user.id}`, { method: 'PUT', body });
      onSaved(isNew ? `تمت إضافة ${f.name}` : 'تم حفظ التعديلات');
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="الاسم">{(a) => <Input {...a} value={f.name} onChange={set('name')} autoFocus />}</Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="اسم الدخول" hint="بالإنجليزية">
          {(a) => <Input {...a} dir="ltr" className="text-start" autoCapitalize="none" value={f.username} onChange={set('username')} />}
        </Field>
        <Field label={isNew ? 'الرقم السري' : 'رقم سري جديد'} hint={isNew ? '4 إلى 8 أرقام' : 'اتركه فارغاً لعدم التغيير'}>
          {(a) => (
            <Input {...a} dir="ltr" className="tabular text-start" inputMode="numeric" maxLength={8} autoComplete="new-password"
              value={f.pin} onChange={(e) => setF({ ...f, pin: digitsOnly(e.target.value) })} />
          )}
        </Field>
      </div>
      <Field label="الصلاحية">
        {(a) => (
          <Select {...a} value={f.role} onChange={set('role')} disabled={isSelf}>
            <option value="supervisor">مشرف: يسجّل الإنتاج ويرى التقارير</option>
            <option value="admin">مدير: كل الصلاحيات</option>
          </Select>
        )}
      </Field>
      <ErrorBox>{error}</ErrorBox>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>إلغاء</Button>
        <Button type="submit" loading={saving}>{isNew ? 'إضافة' : 'حفظ'}</Button>
      </div>
    </form>
  );
}
