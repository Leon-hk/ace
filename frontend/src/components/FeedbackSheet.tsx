import { motion } from 'framer-motion';
import { ArrowRight, Check, X, Zap } from 'lucide-react';
import { type HlrUpdateResult } from '../lib/hlr';

interface FeedbackSheetProps {
  result: HlrUpdateResult;
  isCorrect: boolean;
  xpGain: number;
  explanation: string;
  isLast: boolean;
  pending: boolean;
  error: string;
  onNext: () => void;
}

const THEMES = {
  mastered: {
    title: 'Correct!',
    sheet: 'bg-module-soft text-module-ink',
    icon: 'bg-module text-white',
    button: 'border-module-strong bg-module hover:bg-module-strong',
  },
  lucky_guess: {
    title: 'Good guess!',
    sheet: 'bg-amber-100 text-amber-950',
    icon: 'bg-amber-500 text-white',
    button: 'border-amber-700 bg-amber-500 hover:bg-amber-400',
  },
  critical_gap: {
    title: 'Let’s revisit this soon',
    sheet: 'bg-rose-100 text-rose-950',
    icon: 'bg-rose-500 text-white',
    button: 'border-rose-800 bg-rose-600 hover:bg-rose-500',
  },
  needs_review: {
    title: 'Keep practicing!',
    sheet: 'bg-rose-100 text-rose-950',
    icon: 'bg-rose-500 text-white',
    button: 'border-rose-800 bg-rose-600 hover:bg-rose-500',
  },
} as const;

export function FeedbackSheet({
  result,
  isCorrect,
  xpGain,
  explanation,
  isLast,
  pending,
  error,
  onNext,
}: FeedbackSheetProps) {
  const theme = THEMES[result.diagnosis];

  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      className={`fixed inset-x-0 bottom-0 z-40 ${theme.sheet} shadow-[0_-8px_30px_rgba(0,0,0,0.08)]`}
    >
      <div className="relative mx-auto max-w-2xl px-5 pt-5 pb-6">
        {/* XP-Belohnung steigt über dem Panel auf */}
        <motion.div
          initial={{ opacity: 0, y: 0, scale: 0.7 }}
          animate={{ opacity: [0, 1, 1, 0], y: -46, scale: 1 }}
          transition={{ duration: 1.4, times: [0, 0.15, 0.7, 1], delay: 0.15 }}
          className="pointer-events-none absolute -top-2 right-6 flex items-center gap-1 rounded-full bg-module px-3 py-1 text-sm font-extrabold text-white shadow-lg"
        >
          <Zap className="h-3.5 w-3.5 fill-white" />+{xpGain} XP
        </motion.div>

        <div className="flex items-start gap-3.5">
          <motion.div
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.1 }}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${theme.icon}`}
          >
            {isCorrect ? <Check className="h-6 w-6" strokeWidth={3.5} /> : <X className="h-6 w-6" strokeWidth={3.5} />}
          </motion.div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-extrabold leading-tight">{theme.title}</h3>
              <span className="rounded-lg bg-white/70 px-2 py-0.5 font-mono text-xs font-bold">
                Recall half-life {result.oldHalfLife}h → {result.newHalfLife}h
              </span>
            </div>
            <p className="mt-1 text-sm leading-relaxed opacity-90">{explanation}</p>
          </div>
        </div>

        {error && <p role="alert" className="mt-3 text-sm font-semibold">{error}</p>}
        <button
          onClick={onNext}
          disabled={pending}
          className={`mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 py-3.5 text-sm font-bold text-white transition active:translate-y-0.5 active:border-b-0 disabled:opacity-50 ${theme.button}`}
        >
          {pending ? 'Saving score …' : isLast ? 'Finish lesson' : 'Continue'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </motion.div>
  );
}
