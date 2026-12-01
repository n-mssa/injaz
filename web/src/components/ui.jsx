import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { fmt, statusFor } from '../format.js';

const cx = (...c) => c.filter(Boolean).join(' ');

/* ---------- Button: variants instead of ad-hoc class overrides ---------- */
const BTN_BASE =
  'inline-flex items-center justify-center gap-2 rounded-xl font-semibold select-none ' +
  'transition-[background-color,transform,box-shadow] duration-150 active:scale-[0.97] ' +
  'disabled:opacity-50 disabled:pointer-events-none';
const BTN_VARIANT = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover shadow-sm',
  secondary: 'bg-surface-2 text-text hover:bg-border',
  outline: 'border border-border bg-surface text-text hover:bg-surface-2',
  ghost: 'text-muted hover:bg-surface-2 hover:text-text',
  danger: 'bg-danger text-white hover:opacity-90',
  'danger-ghost': 'text-danger hover:bg-danger-soft'
};
const BTN_SIZE = {
  sm: 'min-h-9 px-3 text-sm',
  md: 'min-h-11 px-4 text-base', // 44px touch target
  lg: 'min-h-14 px-6 text-lg',
  icon: 'size-11'
};

export function Button({ variant = 'primary', size = 'md', loading, className, children, ...props }) {
  return (
    <button
      className={cx(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], className)}
      disabled={loading || props.disabled}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  );
}

export function Spinner({ className = 'size-6', label }) {
  return (
    <span role={label ? 'status' : undefined} className="inline-flex items-center gap-2">
      <svg className={cx('animate-spin', className)} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity=".25" strokeWidth="4" />
        <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </svg>
      {label && <span className="text-muted">{label}</span>}
    </span>
  );
}

export function Card({ as: Tag = 'section', className, children, ...props }) {
  return (
    <Tag className={cx('rounded-2xl border border-border bg-surface p-4 sm:p-6 shadow-sm', className)} {...props}>
      {children}
    </Tag>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/* ---------- Form fields with labels, hints and errors wired for screen readers ---------- */
export function Field({ label, hint, error, children, className }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children({
        id,
        'aria-describedby': [hintId, errId].filter(Boolean).join(' ') || undefined,
        'aria-invalid': error ? true : undefined
      })}
      {hint && !error && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="text-sm font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const INPUT =
  'min-h-11 w-full rounded-xl border border-border bg-surface px-3 text-base text-text ' +
  'placeholder:text-muted/70 focus:border-primary focus:outline-none focus:ring-3 focus:ring-primary/25 ' +
  'aria-invalid:border-danger';
export const Input = ({ className, ...p }) => <input className={cx(INPUT, className)} {...p} />;
export const Select = ({ className, children, ...p }) => (
  <select className={cx(INPUT, 'pe-8', className)} {...p}>
    {children}
  </select>
);

export function Badge({ tone = 'neutral', children }) {
  const tones = {
    neutral: 'bg-surface-2 text-muted',
    success: 'bg-success-soft text-success',
    warn: 'bg-accent-soft text-accent',
    danger: 'bg-danger-soft text-danger',
    primary: 'bg-primary-soft text-primary'
  };
  return (
    <span className={cx('inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone])}>
      {children}
    </span>
  );
}

export function StatusBadge({ percent }) {
  const s = statusFor(percent);
  if (s === 'met') return <Badge tone="success">حقق الهدف</Badge>;
  if (s === 'close') return <Badge tone="warn">قريب من الهدف</Badge>;
  return <Badge tone="danger">أقل من الهدف</Badge>;
}

export function EmptyState({ icon = '📦', title, children }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <span className="text-4xl" aria-hidden="true">
        {icon}
      </span>
      <p className="font-semibold">{title}</p>
      {children && <div className="max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorBox({ children }) {
  if (!children) return null;
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm font-medium text-danger">
      {children}
    </div>
  );
}

/* ---------- Progress ---------- */
const toneColor = (p) =>
  ({ met: 'var(--c-success)', close: 'var(--c-accent)', behind: 'var(--c-slate)' })[statusFor(p)];

export function ProgressRing({ points, target, size = 200 }) {
  const percent = target ? (points / target) * 100 : 0;
  const stroke = 16;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const shown = Math.min(percent, 100);
  return (
    <div
      className="relative shrink-0"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={points}
      aria-valuetext={`${fmt(points)} من ${fmt(target)} نقطة، ${Math.round(percent)}٪`}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={toneColor(percent)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (shown / 100) * c}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(.2,.8,.2,1)', transform: 'scaleY(-1)', transformOrigin: 'center' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="tabular text-4xl font-bold leading-none">{fmt(points)}</span>
        <span className="mt-1 text-sm text-muted">من {fmt(target)} نقطة</span>
        <span className="tabular mt-2 text-lg font-semibold" style={{ color: toneColor(percent) }}>
          {Math.round(percent)}٪
        </span>
      </div>
    </div>
  );
}

export function ProgressBar({ points, target, label }) {
  const percent = target ? (points / target) * 100 : 0;
  return (
    <div
      className="h-3 w-full overflow-hidden rounded-full bg-surface-2"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={points}
      aria-valuetext={`${fmt(points)} من ${fmt(target)} نقطة`}
    >
      <div
        className="h-full rounded-full transition-[width] duration-500"
        style={{ width: `${Math.min(percent, 100)}%`, background: toneColor(percent) }}
      />
    </div>
  );
}

/* ---------- Dialog (native <dialog>: focus trap + Esc for free) ---------- */
export function Dialog({ open, onClose, title, children, footer, wide }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto ${wide ? 'w-[min(56rem,calc(100vw-1rem))]' : 'w-[min(32rem,calc(100vw-2rem))]'} max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-0 text-text shadow-xl`}
    >
      {open && (
        <div className="animate-rise p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-4">
            <h2 id={titleId} className="text-xl font-bold">
              {title}
            </h2>
            <Button variant="ghost" size="icon" onClick={onClose} aria-label="إغلاق" className="-me-2 -mt-2">
              ✕
            </Button>
          </div>
          {children}
          {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'تأكيد', danger, onConfirm, onCancel, loading }) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel}>
            إلغاء
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-muted">{message}</p>
    </Dialog>
  );
}

/* ---------- Toasts announced to screen readers ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, tone = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={cx(
              'animate-rise pointer-events-auto rounded-xl px-4 py-3 font-semibold shadow-lg',
              t.tone === 'error' ? 'bg-danger text-white' : 'bg-text text-bg'
            )}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Data hook ---------- */
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const reload = useCallback(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((error) => alive && setState({ data: null, error: error.message, loading: false }));
    return () => (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { ...state, reload };
}
