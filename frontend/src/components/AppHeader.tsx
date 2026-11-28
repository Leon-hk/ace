import { Flame, Sparkles, Upload, RotateCcw } from 'lucide-react';
import { AnimatedNumber } from './AnimatedNumber';

interface AppHeaderProps {
  inModule: boolean;
  streak: number;
  xp: number;
  onUpload: () => void;
  onReset?: () => void;
}

export function StreakIcon() {
  return <Flame aria-hidden="true" size={17} strokeWidth={1.8} fill="var(--color-streak-fill)" />;
}

export function AppHeader({ inModule, streak, xp, onUpload, onReset }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-module-line bg-module-page/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <a href="#/" aria-label="ACE home" className="flex items-center gap-2.5 rounded-xl text-xl font-black tracking-tight text-module-ink">
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="40" height="40" alt="" />
            ACE
          </a>
          {inModule && <a href="#/" className="rounded-lg px-2 py-1 text-sm font-bold text-module hover:bg-module-soft">Modules</a>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-streak-soft px-2 py-1.5 text-xs font-extrabold text-streak" aria-label={`Streak: ${streak}`} title="Streak">
            <StreakIcon />
            {streak}
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-module-soft px-2 py-1.5 text-xs font-extrabold text-module" aria-label={`${xp} XP`}>
            <Sparkles aria-hidden="true" size={16} strokeWidth={1.8} />
            <AnimatedNumber value={xp} /> XP
          </div>
          <button type="button" onClick={onUpload} className="flex items-center gap-1.5 rounded-xl bg-module px-3 py-2 text-xs font-bold text-white hover:bg-module-strong">
            <Upload aria-hidden="true" size={15} />
            Upload PDF
          </button>
          {onReset && (
            <button type="button" onClick={onReset} aria-label="Reset demo" title="Reset demo" className="rounded-xl p-2 text-module hover:bg-module-soft">
              <RotateCcw size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
