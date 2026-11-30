import { useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { digitsOnly, fmt } from '../format.js';
import {
  Badge, Button, Card, Dialog, EmptyState, ErrorBox, Field, Input, PageHeader, Select, Spinner, useAsync, useToast
} from '../components/ui.jsx';
import { Switch } from '../components/Switch.jsx';

export default function AdminUsers() {
  const toast = useToast();
  const { user: me } = useAuth();
  const users = useAsync(() => api('/users'), []);
  const [editing, setEditing] = useState(null);
  const list = users.data || [];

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
    <>
      <PageHeader
        title="العمال والحسابات"
        subtitle="بيانات تجريبية فقط حالياً. أضف حساباً لكل عامل برقم سري من 4 أرقام."
        actions={<Button onClick={() => setEditing({ role: 'worker' })}><span aria-hidden="true">＋</span> حساب جديد</Button>}
      />
      <Card className="p-0 sm:p-0">
        {users.error && <div className="p-4"><ErrorBox>{users.error}</ErrorBox></div>}
        {users.loading && !users.data && <div className="p-6"><Spinner label="جاري التحميل…" /></div>}
        {users.data && !list.length && <EmptyState icon="👷" title="لا توجد حسابات" />}
        <ul className="divide-y divide-border">
          {list.map((u) => (
            <li key={u.id} className={`flex flex-wrap items-center gap-3 p-4 ${u.active ? '' : 'opacity-60'}`}>
              <div className="grid size-11 shrink-0 place-items-center rounded-full bg-primary-soft font-bold text-primary" aria-hidden="true">
                {u.name.trim()[0]}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-bold">
                  {u.name}
                  {u.role === 'admin' ? <Badge tone="primary">مدير</Badge> : <Badge>عامل</Badge>}
                  {!u.active && <Badge tone="danger">موقوف</Badge>}
                </p>
                <p className="text-sm text-muted">
                  <span dir="ltr">{u.username}</span>
                  {u.role === 'worker' && (
                    <> · الهدف اليومي <span className="tabular">{fmt(u.target)}</span> نقطة{u.daily_target ? ' (خاص)' : ''}</>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Switch checked={u.active} onChange={() => toggle(u)} label={`تفعيل حساب ${u.name}`} disabled={u.id === me.id} />
                <Button variant="ghost" size="sm" onClick={() => setEditing(u)}>تعديل</Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `تعديل ${editing.name}` : 'حساب جديد'}>
        {editing && (
          <UserForm
            key={editing.id ?? 'new'}
            user={editing}
            isSelf={editing.id === me.id}
            onCancel={() => setEditing(null)}
            onSaved={(m) => {
              toast(m);
              setEditing(null);
              users.reload();
            }}
          />
        )}
      </Dialog>
    </>
  );
}

function UserForm({ user, isSelf, onCancel, onSaved }) {
  const isNew = !user.id;
  const [f, setF] = useState({
    name: user.name ?? '',
    username: user.username ?? '',
    pin: '',
    role: user.role ?? 'worker',
    daily_target: user.daily_target ?? ''
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const body = { ...f, daily_target: f.daily_target === '' ? null : Number(f.daily_target) };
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
            <Input {...a} dir="ltr" className="text-start tabular" inputMode="numeric" maxLength={8} autoComplete="new-password"
              value={f.pin} onChange={(e) => setF({ ...f, pin: digitsOnly(e.target.value) })} />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="الدور">
          {(a) => (
            <Select {...a} value={f.role} onChange={set('role')} disabled={isSelf}>
              <option value="worker">عامل</option>
              <option value="admin">مدير</option>
            </Select>
          )}
        </Field>
        <Field label="هدف يومي خاص" hint="فارغ = هدف الوردية العام">
          {(a) => (
            <Input {...a} type="text" inputMode="numeric" autoComplete="off" dir="ltr" className="tabular text-center"
              value={f.daily_target} onChange={(e) => setF({ ...f, daily_target: digitsOnly(e.target.value) })} placeholder="480" />
          )}
        </Field>
      </div>
      <ErrorBox>{error}</ErrorBox>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>إلغاء</Button>
        <Button type="submit" loading={saving}>{isNew ? 'إضافة' : 'حفظ'}</Button>
      </div>
    </form>
  );
}
