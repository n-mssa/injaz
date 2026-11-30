import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { api, getToken, setToken, setUnauthorizedHandler } from './api.js';
import { Button, Spinner, ToastProvider } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import WorkerHome from './pages/WorkerHome.jsx';
import AdminToday from './pages/AdminToday.jsx';
import AdminStages from './pages/AdminStages.jsx';
import AdminUsers from './pages/AdminUsers.jsx';
import AdminReports from './pages/AdminReports.jsx';
import AdminSettings from './pages/AdminSettings.jsx';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(!!getToken());
  const navigate = useNavigate();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setToken(null);
      setUser(null);
    });
    if (!getToken()) return;
    api('/me')
      .then((r) => setUser(r.user))
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  const login = (token, u) => {
    setToken(token);
    setUser(u);
    navigate(u.role === 'admin' ? '/admin' : '/', { replace: true });
  };
  const logout = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    setToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  };

  if (booting)
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner label="جاري التحميل…" />
      </div>
    );

  return (
    <AuthCtx.Provider value={{ user, login, logout, setUser }}>
      <ToastProvider>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary"
        >
          تخطَّ إلى المحتوى
        </a>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          <Route
            path="/"
            element={
              !user ? <Navigate to="/login" replace /> : user.role === 'admin' ? <Navigate to="/admin" replace /> : (
                <Shell>
                  <WorkerHome />
                </Shell>
              )
            }
          />
          <Route path="/admin/*" element={<AdminArea user={user} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </ToastProvider>
    </AuthCtx.Provider>
  );
}

const ADMIN_NAV = [
  { to: '/admin', label: 'لوحة اليوم', icon: '📊', end: true },
  { to: '/admin/stages', label: 'المراحل والنقاط', short: 'المراحل', icon: '🧩' },
  { to: '/admin/users', label: 'العمال', icon: '👷' },
  { to: '/admin/reports', label: 'التقارير', icon: '📈' },
  { to: '/admin/settings', label: 'الإعدادات', icon: '⚙️' }
];

function AdminArea({ user }) {
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/" replace />;
  return (
    <Shell nav={ADMIN_NAV}>
      <Routes>
        <Route index element={<AdminToday />} />
        <Route path="stages" element={<AdminStages />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Shell>
  );
}

function Shell({ nav, children }) {
  const { user, logout } = useAuth();
  return (
    <div className="min-h-dvh pb-24 md:pb-8">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/90 backdrop-blur">
        <div className="brand-stripe h-1" aria-hidden="true" />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <Logo />
            <div className="leading-tight">
              <p className="font-bold">إنجاز</p>
              <p className="text-xs text-muted">نقاط العمل اليدوي</p>
            </div>
          </div>
          {nav && (
            <nav aria-label="القائمة الرئيسية" className="hidden md:block">
              <ul className="flex gap-1">
                {nav.map((n) => (
                  <li key={n.to}>
                    <NavLink
                      to={n.to}
                      end={n.end}
                      className={({ isActive }) =>
                        `flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold transition-colors ${
                          isActive ? 'bg-primary-soft text-primary' : 'text-muted hover:bg-surface-2 hover:text-text'
                        }`
                      }
                    >
                      {n.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <div className="flex items-center gap-3">
            <FactoryMark className="hidden lg:block" />
            <span className="hidden text-sm text-muted sm:inline">{user.name}</span>
            <Button variant="outline" size="sm" onClick={logout}>
              خروج
            </Button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6">
        {children}
      </main>
      {nav && (
        // Bottom tab bar on phones: thumb-reachable
        <nav
          aria-label="القائمة الرئيسية"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur md:hidden"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <ul className="grid grid-cols-5">
            {nav.map((n) => (
              <li key={n.to}>
                <NavLink
                  to={n.to}
                  end={n.end}
                  className={({ isActive }) =>
                    `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                      isActive ? 'text-primary' : 'text-muted'
                    }`
                  }
                >
                  <span aria-hidden="true" className="text-lg leading-none">
                    {n.icon}
                  </span>
                  {n.short ?? n.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

export function Logo({ size = 40 }) {
  // Icon on a white tile so it stays legible in dark mode too.
  return (
    <span className="grid shrink-0 place-items-center rounded-xl bg-white shadow-sm ring-1 ring-border" style={{ width: size, height: size }}>
      <img src="/logo-icon.png" alt="" width={size - 6} height={size - 6} />
    </span>
  );
}

/** The company brand (National Factory for Paper Bags and Carton Boxes). */
export function FactoryMark({ className = '', height = 28 }) {
  return (
    <span className={`rounded-lg bg-white px-2 py-1 ring-1 ring-border ${className}`}>
      <img src="/national-factory.png" alt="المصنع الوطني للأكياس الورقية وعلب الكرتون" style={{ height }} className="w-auto" />
    </span>
  );
}
