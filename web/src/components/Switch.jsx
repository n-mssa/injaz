export function Switch({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 ${
        checked ? 'bg-primary' : 'bg-border'
      }`}
    >
      {/* In RTL "on" sits at the left end */}
      <span
        className={`absolute top-1 size-5 rounded-full bg-white shadow transition-[inset-inline-start] duration-200 ${
          checked ? 'start-6' : 'start-1'
        }`}
      />
    </button>
  );
}
