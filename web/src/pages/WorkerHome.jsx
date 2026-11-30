import { useCallback } from 'react';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { fmtDate, todayIso } from '../format.js';
import { Card, ErrorBox, PageHeader, Spinner, useAsync } from '../components/ui.jsx';
import { LogForm } from '../components/LogForm.jsx';
import { EntryList } from '../components/EntryList.jsx';
import { ShiftProgress } from '../components/ShiftProgress.jsx';

export default function WorkerHome() {
  const { user } = useAuth();
  const stages = useAsync(() => api('/stages'), []);
  const day = useAsync(
    () => Promise.all([api('/summary'), api('/entries')]).then(([summary, entries]) => ({ summary, entries })),
    []
  );
  const refresh = useCallback(() => day.reload(), [day]);

  return (
    <>
      <PageHeader title={`أهلاً ${user.name.split(' ')[0]} 👋`} subtitle={`وردية اليوم: ${fmtDate(todayIso())}`} />
      {/* Phone: progress → form → list. Desktop: form beside progress + list. */}
      <div className="grid items-start gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-2">
          {day.data ? <ShiftProgress summary={day.data.summary} /> : <LoadingCard error={day.error} />}
        </div>
        <Card className="lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <h2 className="mb-4 text-lg font-bold">تسجيل إنتاج</h2>
          {stages.data ? <LogForm stages={stages.data} onSaved={refresh} /> : <LoadingCard error={stages.error} bare />}
        </Card>
        <Card className="lg:col-start-2">
          <h2 className="mb-2 text-lg font-bold">تسجيلات اليوم</h2>
          {day.data ? <EntryList entries={day.data.entries} onChanged={refresh} /> : <Spinner />}
        </Card>
      </div>
    </>
  );
}

function LoadingCard({ error, bare }) {
  const body = error ? <ErrorBox>{error}</ErrorBox> : <Spinner label="جاري التحميل…" />;
  return bare ? body : <Card className="grid min-h-40 place-items-center">{body}</Card>;
}
