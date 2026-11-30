import { useState } from 'react';
import { api } from '../api.js';
import { digitsOnly } from '../format.js';
import { useAuth, FactoryMark } from '../App.jsx';
import { Button, Card, ErrorBox, Field, Input } from '../components/ui.jsx';

// Demo accounts only. Remove this list before real use.
const DEMO = [
  { label: 'المدير', username: 'admin', pin: '1234' },
  { label: 'أحمد', username: 'ahmed', pin: '1111' },
  { label: 'سارة', username: 'sara', pin: '3333' }
];

export default function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const r = await api('/login', { method: 'POST', body: { username, pin } });
      login(r.token, r.user);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <main id="main" className="brand-glow grid min-h-dvh place-items-center px-4 py-10">
      <div className="brand-stripe fixed inset-x-0 top-0 h-1.5" aria-hidden="true" />
      <div className="w-full max-w-sm animate-rise">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div className="rounded-3xl bg-white px-6 py-4 shadow-sm ring-1 ring-border">
            <img src="/logo-full.webp" alt="" width="260" height="109" />
          </div>
          <h1 className="sr-only">إنجاز</h1>
          <p className="text-muted">سجّل إنتاجك، وتابع نقاطك نحو هدف الوردية</p>
        </div>
        <Card>
          <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
            <Field label="اسم المستخدم">
              {(a) => (
                <Input
                  {...a}
                  dir="ltr"
                  className="text-start"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                />
              )}
            </Field>
            <Field label="الرقم السري">
              {(a) => (
                <Input
                  {...a}
                  dir="ltr"
                  className="text-start tracking-[0.4em]"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  value={pin}
                  onChange={(e) => setPin(digitsOnly(e.target.value))}
                  maxLength={8}
                  required
                />
              )}
            </Field>
            <ErrorBox>{error}</ErrorBox>
            <Button type="submit" size="lg" loading={loading} disabled={!username || !pin}>
              دخول
            </Button>
          </form>
        </Card>
        <div className="mt-6 rounded-2xl border border-dashed border-border p-4">
          <p className="mb-3 text-sm font-semibold text-muted">حسابات تجريبية (للتجربة فقط)</p>
          <div className="flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <Button
                key={d.username}
                variant="secondary"
                size="sm"
                type="button"
                onClick={() => {
                  setUsername(d.username);
                  setPin(d.pin);
                }}
              >
                {d.label}
              </Button>
            ))}
          </div>
        </div>
        <footer className="mt-10 flex flex-col items-center gap-2 text-xs text-muted">
          <span>نظام متابعة الإنتاج لـ</span>
          <FactoryMark height={36} />
        </footer>
      </div>
    </main>
  );
}
