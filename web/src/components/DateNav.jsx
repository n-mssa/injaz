import { fmtDate, shiftDays, todayIso } from '../format.js';
import { Button, Input } from './ui.jsx';

/** Previous/next day with a native date picker. In RTL "previous" points right. */
export function DateNav({ value, onChange }) {
  const today = todayIso();
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="icon" onClick={() => onChange(shiftDays(value, -1))} aria-label="اليوم السابق">
        <span aria-hidden="true">›</span>
      </Button>
      <Input
        type="date"
        aria-label="التاريخ"
        className="w-auto"
        value={value}
        max={today}
        onChange={(e) => e.target.value && onChange(e.target.value)}
      />
      <Button
        variant="outline"
        size="icon"
        onClick={() => onChange(shiftDays(value, 1))}
        disabled={value >= today}
        aria-label="اليوم التالي"
      >
        <span aria-hidden="true">‹</span>
      </Button>
      {value !== today && (
        <Button variant="ghost" size="sm" onClick={() => onChange(today)}>
          اليوم
        </Button>
      )}
      <span className="sr-only" aria-live="polite">
        {fmtDate(value)}
      </span>
    </div>
  );
}
