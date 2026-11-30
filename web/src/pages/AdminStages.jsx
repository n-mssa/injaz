import { useState } from 'react';
import { api } from '../api.js';
import { decimalOnly, fmt, fmtMinutes, pointsWord } from '../format.js';
import {
  Badge, Button, Card, ConfirmDialog, Dialog, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner, useAsync, useToast
} from '../components/ui.jsx';
import { Switch } from '../components/Switch.jsx';

const UNIT_SUGGESTIONS = ['علبة', 'قطعة', 'كرتونة', 'دستة', 'طقم'];

export default function AdminStages() {
  const toast = useToast();
  const stages = useAsync(() => api('/stages?all=1'), []);
  const settings = useAsync(() => api('/settings'), []);
  const [editing, setEditing] = useState(null); // {} for new, stage for edit
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const target = settings.data?.shift_target ?? 480;
  const list = stages.data || [];

  const toggle = async (s) => {
    try {
      await api(`/stages/${s.id}`, { method: 'PUT', body: { active: !s.active } });
      toast(s.active ? `تم إيقاف «${s.name}»` : `تم تفعيل «${s.name}»`);
      stages.reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const move = async (index, dir) => {
    const ids = list.map((s) => s.id);
    const j = index + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j], ids[index]];
    try {
      await api('/stages/order', { method: 'PUT', body: { ids } });
      stages.reload();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api(`/stages/${deleting.id}`, { method: 'DELETE' });
      toast(`تم حذف «${deleting.name}»`);
      stages.reload();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  };

  return (
    <>
      <PageHeader
        title="المراحل والنقاط"
        subtitle={`النقطة = دقيقة عمل متوقعة. هدف الوردية ${fmt(target)} نقطة (${fmtMinutes(target)}).`}
        actions={
          <Button onClick={() => setEditing({})}>
            <span aria-hidden="true">＋</span> مرحلة جديدة
          </Button>
        }
      />

      <Card className="p-0 sm:p-0">
        {stages.error && <div className="p-4"><ErrorBox>{stages.error}</ErrorBox></div>}
        {stages.loading && !stages.data && <div className="p-6"><Spinner label="جاري التحميل…" /></div>}
        {stages.data && !list.length && (
          <EmptyState icon="🧩" title="لا توجد مراحل">أضف أول مرحلة وحدد كم نقطة تأخذ الوحدة الواحدة.</EmptyState>
        )}
        <ul className="divide-y divide-border">
          {list.map((s, i) => (
            <li key={s.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 p-4 sm:flex-nowrap ${s.active ? '' : 'opacity-60'}`}>
              <div className="flex flex-col">
                <Button variant="ghost" size="sm" className="min-h-7 px-2" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`تحريك ${s.name} لأعلى`}>▲</Button>
                <Button variant="ghost" size="sm" className="min-h-7 px-2" onClick={() => move(i, 1)} disabled={i === list.length - 1} aria-label={`تحريك ${s.name} لأسفل`}>▼</Button>
              </div>
              <div className="min-w-0 flex-1 basis-[calc(100%-4rem)] sm:basis-auto">
                <p className="flex flex-wrap items-center gap-2 text-lg font-bold">
                  {s.name}
                  {!s.active && <Badge>موقوفة</Badge>}
                </p>
                <p className="text-sm text-muted">
                  ≈ <span className="tabular">{fmt(target / s.points_per_unit)}</span> {s.unit_label} في الوردية ·{' '}
                  <span className="tabular">{fmt(s.entry_count)}</span> تسجيل
                  {s.description ? ` · ${s.description}` : ''}
                </p>
              </div>
              <div className="ms-12 rounded-xl bg-primary-soft px-3 py-2 text-center text-primary sm:ms-0">
                <p className="tabular text-xl font-bold leading-none">{fmt(s.points_per_unit)}</p>
                <p className="text-xs">{pointsWord(s.points_per_unit)} / {s.unit_label}</p>
              </div>
              <div className="ms-auto flex items-center gap-1 sm:ms-0">
                <Switch checked={s.active} onChange={() => toggle(s)} label={`تفعيل ${s.name}`} />
                <Button variant="ghost" size="sm" onClick={() => setEditing(s)}>تعديل</Button>
                {s.entry_count === 0 && (
                  <Button variant="danger-ghost" size="sm" onClick={() => setDeleting(s)}>حذف</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-3 text-sm text-muted">
        تعديل النقاط يسري على التسجيلات الجديدة فقط، والتسجيلات السابقة تحتفظ بنقاطها. المرحلة التي عليها تسجيلات لا تُحذف، ويمكن إيقافها.
      </p>

      <StageDialog
        stage={editing}
        target={target}
        onClose={() => setEditing(null)}
        onSaved={(msg) => {
          toast(msg);
          setEditing(null);
          stages.reload();
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        title="حذف المرحلة؟"
        message={deleting ? `سيتم حذف «${deleting.name}» نهائياً.` : ''}
        confirmLabel="حذف"
        danger
        loading={busy}
        onConfirm={remove}
        onCancel={() => setDeleting(null)}
      />
    </>
  );
}

function StageDialog({ stage, target, onClose, onSaved }) {
  const isNew = stage && !stage.id;
  return (
    <Dialog open={!!stage} onClose={onClose} title={isNew ? 'مرحلة جديدة' : `تعديل «${stage?.name ?? ''}»`}>
      {stage && <StageForm key={stage.id ?? 'new'} stage={stage} target={target} onCancel={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function StageForm({ stage, target, onCancel, onSaved }) {
  const [name, setName] = useState(stage.name ?? '');
  const [ppu, setPpu] = useState(stage.points_per_unit != null ? String(stage.points_per_unit) : '');
  const [unit, setUnit] = useState(stage.unit_label ?? 'علبة');
  const [desc, setDesc] = useState(stage.description ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const p = Number(ppu);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const body = { name, points_per_unit: p, unit_label: unit, description: desc };
    try {
      if (stage.id) await api(`/stages/${stage.id}`, { method: 'PUT', body });
      else await api('/stages', { method: 'POST', body });
      onSaved(stage.id ? 'تم حفظ التعديلات' : `تمت إضافة «${name.trim()}»`);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field label="اسم المرحلة">
        {(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: سيليكون يدوي" autoFocus required />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="النقاط لكل وحدة" hint="= عدد الدقائق للوحدة">
          {(a) => (
            <Input {...a} type="text" inputMode="decimal" autoComplete="off" dir="ltr" className="tabular text-center"
              value={ppu} onChange={(e) => setPpu(decimalOnly(e.target.value))} placeholder="4" required />
          )}
        </Field>
        <Field label="الوحدة">
          {(a) => (
            <>
              <Input {...a} list="unit-suggestions" value={unit} onChange={(e) => setUnit(e.target.value)} />
              <datalist id="unit-suggestions">
                {UNIT_SUGGESTIONS.map((u) => <option key={u} value={u} />)}
              </datalist>
            </>
          )}
        </Field>
      </div>
      <Field label="وصف (اختياري)">
        {(a) => <Input {...a} value={desc} onChange={(e) => setDesc(e.target.value)} />}
      </Field>
      {p > 0 && (
        <p className="rounded-xl bg-surface-2 p-3 text-sm" aria-live="polite">
          الوحدة تأخذ <b className="tabular">{fmtMinutes(p)}</b>، أي أن العامل يحتاج حوالي{' '}
          <b className="tabular">{fmt(target / p)}</b> {unit || 'وحدة'} ليحقق هدف الوردية ({fmt(target)} نقطة).
        </p>
      )}
      <ErrorBox>{error}</ErrorBox>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>إلغاء</Button>
        <Button type="submit" loading={saving} disabled={!name.trim() || !(p > 0)}>
          {stage.id ? 'حفظ' : 'إضافة'}
        </Button>
      </div>
    </form>
  );
}
