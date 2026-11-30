import { useState } from 'react';
import { api } from '../api.js';
import { fmt, fmtTime, pointsWord } from '../format.js';
import { Button, ConfirmDialog, EmptyState, useToast } from './ui.jsx';

export function EntryList({ entries, canDelete = true, onChanged, showAuthor }) {
  const toast = useToast();
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!entries.length)
    return (
      <EmptyState icon="📝" title="لا توجد تسجيلات بعد">
        كل ما تسجله سيظهر هنا.
      </EmptyState>
    );

  const remove = async () => {
    setBusy(true);
    try {
      await api(`/entries/${pending.id}`, { method: 'DELETE' });
      toast('تم حذف التسجيل');
      onChanged?.();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
      setPending(null);
    }
  };

  return (
    <>
      <ul className="divide-y divide-border">
        {entries.map((e) => (
          <li key={e.id} className="flex items-center gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{e.stage_name}</p>
              <p className="text-sm text-muted">
                <span className="tabular">{fmt(e.quantity)}</span> {e.unit_label} ×{' '}
                <span className="tabular">{fmt(e.points_per_unit)}</span> · {fmtTime(e.created_at)}
                {showAuthor && e.created_by !== e.user_id && e.created_by_name ? ` · سجّلها ${e.created_by_name}` : ''}
              </p>
            </div>
            <p className="tabular shrink-0 text-lg font-bold">
              {fmt(e.points)} <span className="text-sm font-normal text-muted">{pointsWord(e.points)}</span>
            </p>
            {canDelete && (
              <Button variant="danger-ghost" size="icon" onClick={() => setPending(e)} aria-label={`حذف تسجيل ${e.stage_name}`}>
                <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={!!pending}
        title="حذف التسجيل؟"
        message={pending ? `سيتم حذف ${fmt(pending.quantity)} ${pending.unit_label} ${pending.stage_name} (${fmt(pending.points)} ${pointsWord(pending.points)}).` : ''}
        confirmLabel="حذف"
        danger
        loading={busy}
        onConfirm={remove}
        onCancel={() => setPending(null)}
      />
    </>
  );
}
