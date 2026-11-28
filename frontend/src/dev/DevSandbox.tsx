import { useEffect, useState } from 'react';
import { FlaskConical, X } from 'lucide-react';
import App from '../App';
import { setSandboxTime, studyNow, useStudyClock } from '../lib/studyClock';
import { getSandboxStats, resetSandbox, sandboxDataEvent, setSandboxGrade, type GradeMode, type SandboxPreset } from './sandboxApi';

function dateInputValue(timestamp: number) {
  const date = new Date(timestamp);
  const local = new Date(timestamp - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export default function DevSandbox() {
  const [run, setRun] = useState(0);
  const [open, setOpen] = useState(true);
  const [time, setTime] = useState(() => dateInputValue(studyNow()));
  const [now] = useStudyClock(1_000);
  const [stats, setStats] = useState(getSandboxStats);

  useEffect(() => {
    const update = () => setStats(getSandboxStats());
    window.addEventListener(sandboxDataEvent, update);
    return () => window.removeEventListener(sandboxDataEvent, update);
  }, []);

  function changeTime(timestamp: number | null) {
    setSandboxTime(timestamp);
    setTime(dateInputValue(studyNow()));
  }

  function shiftDay(days: number) {
    const date = new Date(studyNow());
    date.setDate(date.getDate() + days);
    changeTime(date.getTime());
  }

  function startRun(preset: SandboxPreset) {
    resetSandbox(preset);
    window.location.hash = '#/';
    setRun((value) => value + 1);
  }

  const control = 'rounded-lg border border-module-line px-2.5 py-1.5 text-xs font-bold hover:bg-ace-soft';

  return (
    <>
      <App key={run} />
      {open && (
        <aside
          id="sandbox-controls"
          aria-label="Development sandbox controls"
          className="fixed right-4 bottom-17 z-[70] max-h-[calc(100dvh-6rem)] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-ace-strong/25 bg-module-panel p-4 text-module-ink shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-black text-ace-strong">
              <FlaskConical size={18} aria-hidden="true" /> Development sandbox
            </h2>
            <button type="button" aria-label="Hide sandbox controls" className={control} onClick={() => setOpen(false)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 text-xs text-module-muted">Only local test data. Uploads and answer grading are simulated.</p>

          <form className="mt-4 space-y-2" onSubmit={(event) => {
            event.preventDefault();
            const timestamp = new Date(time).getTime();
            if (Number.isFinite(timestamp)) changeTime(timestamp);
          }}>
            <label className="block text-xs font-bold" htmlFor="sandbox-time">Local date and time</label>
            <div className="flex flex-wrap items-center gap-2">
              <input id="sandbox-time" type="datetime-local" required value={time} onChange={(event) => setTime(event.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-module-line px-2 py-1.5 text-xs" />
              <button type="submit" className="rounded-lg bg-ace px-3 py-1.5 text-xs font-bold text-white hover:bg-ace-hover">Set time</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={control} onClick={() => shiftDay(-1)}>−1 day</button>
              <button type="button" className={control} onClick={() => shiftDay(1)}>+1 day</button>
              <button type="button" className={control} onClick={() => changeTime(studyNow() + 60_000)}>+1 min</button>
              <button type="button" className={control} onClick={() => changeTime(studyNow() + 10 * 60_000)}>+10 min</button>
              <button type="button" className={control} onClick={() => changeTime(null)}>Real time</button>
            </div>
            <p className="text-xs text-module-muted">Current time <time dateTime={new Date(now).toISOString()}>{new Date(now).toLocaleString()}</time></p>
          </form>

          <label className="mt-4 flex items-center justify-between gap-2 text-xs font-bold">
            Grading
            <select value={stats.mode} onChange={(event) => setSandboxGrade(event.target.value as GradeMode)}
              className="rounded-lg border border-module-line px-2 py-1.5 font-normal">
              <option value="normal">Use sample answers</option>
              <option value="correct">Always correct</option>
              <option value="incorrect">Always incorrect</option>
            </select>
          </label>

          <div className="mt-4 border-t border-module-line pt-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1 text-xs">
              <h3 className="font-bold">Start a new test run</h3>
              <span className="text-module-muted">Saved test answers {stats.saved}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={control} onClick={() => startRun('clean')}>Reset test data</button>
              <button type="button" className={control} onClick={() => startRun('near-goal')}>One answer to 100%</button>
              <button type="button" className={control} onClick={() => startRun('streak')}>Continue yesterday’s streak</button>
            </div>
          </div>
        </aside>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="sandbox-controls"
        onClick={() => { setOpen(!open); if (!open) setTime(dateInputValue(studyNow())); }}
        className="fixed right-4 bottom-4 z-[70] flex items-center gap-2 rounded-xl bg-ace px-3.5 py-2 text-sm font-bold text-white shadow-lg hover:bg-ace-hover"
      >
        <FlaskConical size={16} aria-hidden="true" /> Dev tools
      </button>
    </>
  );
}
