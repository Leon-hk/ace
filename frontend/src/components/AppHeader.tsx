import { useId, useRef } from 'react';
import { AceBuddy } from './AceBuddy';
import { dailyBuddyMessage } from '../lib/buddyMessages';
import type { DailyStreak } from '../lib/streak';
import { Pencil, Upload, X } from 'lucide-react';

interface AppHeaderProps {
  inModule: boolean;
  quizActive?: boolean;
  streak?: DailyStreak;
  onUpload?: () => void;
  onRename?: () => void;
  username?: string;
  onSignOut?: () => void;
}

export function StreakIcon({ size = 18 }: { size?: number } = {}) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
      <path
        d="M13.2 2.4c.8 4.8 5.9 6.6 6.7 11.4a8 8 0 1 1-15.8.3c.3-2.7 1.9-4.8 3.5-6 .1 1.8.7 2.8 1.5 3.2-.2-3.4 1.8-6.9 4.1-8.9Z"
        fill="#ef302f"
        stroke="#ad2228"
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <path d="M13 8.2c.7 3.4 5 5.6 5 9a6 6 0 0 1-12 0c0-2.1 1.1-4 2.7-5.2.3 1.1.8 1.8 1.4 2.1.1-2.1 1.1-4.4 2.9-5.9Z" fill="#ff781f" />
      <path d="M12.7 12.4c.4 2.2 3 3.3 3 5.3a3.7 3.7 0 0 1-7.4 0c0-1.6 1-2.9 2-3.5.2.8.5 1.3.9 1.6.1-1.3.6-2.5 1.5-3.4Z" fill="#ffb957" />
    </svg>
  );
}

export function StreakButton({ streak, size = 26 }: { streak: DailyStreak; size?: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { days, practicedToday } = streak;
  const title = `${days} ${days === 1 ? 'day' : 'days'} in a row`;
  const message = dailyBuddyMessage(practicedToday ? 'streakSecured' : days > 0 ? 'streakPending' : 'streakNotStarted');

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Streak: ${title}`}
        title="View streak"
        onClick={() => dialog.current?.showModal()}
        className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-streak/25 bg-streak-soft/55 px-2.5 py-1 font-retro text-lg font-bold tabular-nums text-module-ink transition-colors hover:border-streak/60 hover:bg-streak-soft"
      >
        <StreakIcon size={size} />
        {days}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="fixed inset-0 m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-auto rounded-3xl border border-ace/20 bg-ace-soft text-module-ink shadow-xl backdrop:bg-slate-900/35"
      >
        <div className="p-5">
          <div className="mb-4 flex items-center gap-2">
            <StreakIcon size={30} />
            <h2 id={titleId} className="text-xl font-black">{title}</h2>
            <button
              type="button"
              autoFocus
              onClick={() => dialog.current?.close()}
              aria-label="Close streak"
              className="ml-auto rounded-lg p-2 text-ace-strong hover:bg-module-panel"
            >
              <X aria-hidden="true" size={18} />
            </button>
          </div>
          <AceBuddy mood={practicedToday ? 'happy' : 'idle'} message={message} />
        </div>
      </dialog>
    </>
  );
}

export function AppHeader({ inModule, quizActive = false, streak, onUpload, onRename, username, onSignOut }: AppHeaderProps) {
  return (
    <header className="universe-header sticky top-0 z-30 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <a href="#/" aria-label="ACE home" className="flex items-center gap-2.5 rounded-xl font-retro text-xl font-bold tracking-[0.12em] text-ace-strong">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="40" height="40" alt="" />
            <span aria-hidden="true">A<span className="ace-wordmark-c" />E</span>
          </a>
          {inModule && (
            <div className="border-l border-module-strong/25 pl-2 sm:pl-3">
              <a href="#/" className="block rounded-lg px-2 py-1 text-sm font-bold text-ace-strong hover:bg-ace-soft">Courses</a>
            </div>
          )}
        </div>
        {username && <div className="flex flex-wrap items-center gap-2">
          {streak && <StreakButton streak={streak} />}
          {!quizActive && inModule && onRename && (
            <button type="button" onClick={onRename} aria-label="Edit course" title="Edit course" className="cursor-pointer rounded-xl p-2 text-ace-strong hover:bg-ace-soft">
              <Pencil aria-hidden="true" size={17} />
            </button>
          )}
          {!quizActive && inModule && onUpload && (
            <button
              type="button"
              onClick={onUpload}
              className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-xs border border-ace-strong/40 border-b-2 bg-ace-soft px-3 py-1.5 font-retro text-sm leading-none font-bold text-ace-strong transition-colors hover:border-ace-strong hover:bg-ace-strong/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ace-strong"
            >
              <Upload aria-hidden="true" size={15} strokeWidth={2.25} />
              Upload PDF
            </button>
          )}
          {!quizActive && (
            <button type="button" onClick={onSignOut} title={`Signed in as ${username}`} className="rounded-xl px-2 py-2 text-xs font-bold text-ace-strong hover:bg-ace-soft">
              Sign out
            </button>
          )}
        </div>}
      </div>
    </header>
  );
}
