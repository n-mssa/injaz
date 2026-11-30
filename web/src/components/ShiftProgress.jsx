import { fmt, fmtMinutes, pointsWord } from '../format.js';
import { Card, ProgressRing } from './ui.jsx';

export function ShiftProgress({ summary }) {
  const { points, target, remaining, percent, by_stage } = summary;
  const message =
    percent >= 100
      ? `ممتاز! حققت هدف الوردية${points > target ? ` وزدت ${fmt(points - target)} ${pointsWord(points - target)}` : ''} 🎉`
      : points === 0
        ? 'ابدأ بتسجيل أول إنتاج لك اليوم'
        : `باقي ${fmt(remaining)} ${pointsWord(remaining)} (≈ ${fmtMinutes(remaining)}) للوصول للهدف`;
  return (
    <Card className={`flex flex-col items-center gap-5 sm:flex-row sm:items-center ${percent >= 100 ? 'celebrate' : ''}`}>
      <ProgressRing points={points} target={target} size={190} />
      <div className="flex w-full flex-1 flex-col gap-4">
        <p className={`text-lg font-semibold ${percent >= 100 ? 'text-success' : ''}`}>{message}</p>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Stat label="المنجز" value={fmt(points)} />
          <Stat label="الهدف" value={fmt(target)} />
          <Stat label="المتبقي" value={fmt(remaining)} />
        </dl>
        {by_stage.length > 0 && (
          <ul className="flex flex-wrap gap-2" aria-label="النقاط حسب المرحلة">
            {by_stage.map((s) => (
              <li key={s.stage_id} className="rounded-full bg-surface-2 px-3 py-1 text-sm">
                {s.stage_name}: <span className="tabular font-semibold">{fmt(s.points)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-surface-2 px-2 py-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tabular text-xl font-bold">{value}</dd>
    </div>
  );
}
