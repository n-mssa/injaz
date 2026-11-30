import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { decimalOnly, fmtMinutes } from '../format.js';
import { Button, Card, ErrorBox, Field, Input, PageHeader, Spinner, useAsync, useToast } from '../components/ui.jsx';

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
      <Card className="max-w-lg">
        <h2 className="mb-1 text-lg font-bold">هدف الوردية</h2>
        <p className="mb-4 text-sm text-muted">كل ساعة عمل = 60 نقطة. يمكن تحديد هدف مختلف لعامل معين من صفحة العمال.</p>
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
    </>
  );
}
