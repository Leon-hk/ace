import { useId, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { RenderedStudyText } from './RenderedStudyText';
import { ArrowRight, Check, ChevronDown, X } from 'lucide-react';
import { type HlrUpdateResult } from '../lib/hlr';
import type { AnswerIssue } from '../lib/studyApi';

interface FeedbackSheetProps {
  result: HlrUpdateResult;
  isCorrect: boolean;
  explanation: string;
  issues?: AnswerIssue[];
  modelAnswer?: string;
  isLast: boolean;
  pending: boolean;
  error: string;
  size: number;
  onResize: (size: number) => void;
  onNext: () => void;
}

const MIN_SIZE = 22;
const MAX_SIZE = 72;

export function feedbackHeight(size: number) {
  return `clamp(min(9rem, 40dvh), ${size}dvh, min(72dvh, calc(100dvh - 8rem)))`;
}

const THEMES = {
  mastered: {
    title: 'Correct!',
    sheet: 'bg-module-soft text-module-ink',
    icon: 'bg-module text-white',
    button: 'border-module-strong bg-module hover:bg-module-hover',
  },
  lucky_guess: {
    title: 'Good guess!',
    sheet: 'bg-warning-surface text-warning',
    icon: 'bg-warning-action text-white',
    button: 'border-warning/35 bg-warning-action hover:bg-warning-hover',
  },
  critical_gap: {
    title: 'Let’s revisit this soon',
    sheet: 'bg-danger-surface text-danger',
    icon: 'bg-danger-action text-white',
    button: 'border-danger/35 bg-danger-action hover:bg-danger-hover',
  },
  needs_review: {
    title: 'Keep practicing!',
    sheet: 'bg-danger-surface text-danger',
    icon: 'bg-danger-action text-white',
    button: 'border-danger/35 bg-danger-action hover:bg-danger-hover',
  },
} as const;

export function FeedbackSheet({
  result,
  isCorrect,
  explanation,
  issues,
  modelAnswer,
  isLast,
  pending,
  error,
  size,
  onResize,
  onNext,
}: FeedbackSheetProps) {
  const theme = THEMES[result.diagnosis];
  const [explanationOpen, setExplanationOpen] = useState(false);
  const explanationId = useId();
  const drag = useRef<{ pointerId: number; startY: number; startSize: number } | null>(null);

  function resize(value: number) {
    onResize(Math.max(MIN_SIZE, Math.min(MAX_SIZE, value)));
  }

  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
      style={{ height: feedbackHeight(size) }}
      className={`fixed inset-x-0 bottom-0 z-40 flex flex-col ${theme.sheet} shadow-[0_-8px_30px_rgba(0,0,0,0.08)]`}
    >
      <div
        role="separator"
        aria-label="Resize answer feedback"
        aria-controls="answer-feedback-content"
        aria-orientation="horizontal"
        aria-valuemin={MIN_SIZE}
        aria-valuemax={MAX_SIZE}
        aria-valuenow={Math.round(size)}
        tabIndex={0}
        className="grid h-6 shrink-0 touch-none cursor-row-resize select-none place-items-center border-t border-current/20 hover:bg-module-strong/10 focus-visible:outline-2 focus-visible:-outline-offset-2"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { pointerId: event.pointerId, startY: event.clientY, startSize: size };
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start || start.pointerId !== event.pointerId) return;
          const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
          resize(start.startSize + (start.startY - event.clientY) / viewportHeight * 100);
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp') resize(size + 5);
          else if (event.key === 'ArrowDown') resize(size - 5);
          else if (event.key === 'Home') resize(MIN_SIZE);
          else if (event.key === 'End') resize(MAX_SIZE);
          else return;
          event.preventDefault();
        }}
      >
        <span aria-hidden="true" className="h-1 w-12 rounded-full bg-current opacity-40" />
      </div>
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col px-5 pt-1 pb-3">
        <div id="answer-feedback-content" tabIndex={0} className="flex min-h-0 flex-1 items-start gap-3.5 overflow-y-auto overscroll-contain pb-1">
          <motion.div
            initial={{ scale: 0, rotate: -40 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 18, delay: 0.1 }}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${theme.icon}`}
          >
            {isCorrect ? <Check className="h-6 w-6" strokeWidth={3.5} /> : <X className="h-6 w-6" strokeWidth={3.5} />}
          </motion.div>

          <div className="min-w-0 flex-1 break-words">
            <h3 className="text-lg font-extrabold leading-tight">
              {!isCorrect && issues?.length ? 'Needs a correction' : theme.title}
            </h3>
            <button
              type="button"
              aria-expanded={explanationOpen}
              aria-controls={explanationId}
              onClick={() => setExplanationOpen((open) => !open)}
              className="mt-2 inline-flex cursor-pointer items-center gap-1.5 py-1.5 text-sm font-bold"
            >
              {explanationOpen ? 'Hide' : 'Explanation'}
              <ChevronDown
                aria-hidden="true"
                size={15}
                className={explanationOpen ? 'rotate-180' : undefined}
              />
            </button>
            <div id={explanationId} hidden={!explanationOpen}>
              {explanationOpen && (
                <>
                  <div className="mt-3 text-sm leading-relaxed opacity-90"><RenderedStudyText text={explanation} inline /></div>
                  {issues && issues.length > 0 && (
                    <div className="mt-3">
                      {isCorrect && <h4 className="text-sm font-extrabold">Optional tips</h4>}
                      <ul className="mt-1.5 space-y-2.5 text-sm">
                        {issues.map(({ quote, reason, correction }, index) => (
                          <li key={index} className="space-y-1.5 rounded-xl bg-module-panel/85 p-3">
                            {quote && <blockquote className="border-l-2 border-current/30 pl-2 font-semibold">“{quote}”</blockquote>}
                            <RenderedStudyText text={reason} inline />
                            <div>
                              <strong>{isCorrect ? 'Suggestion' : 'Correction'}</strong>
                              <RenderedStudyText text={correction} inline />
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {modelAnswer && (
                    <details className="mt-3 text-sm">
                      <summary className="cursor-pointer font-bold">Example answer</summary>
                      <div className="mt-2"><RenderedStudyText text={modelAnswer} inline /></div>
                    </details>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {error && <p role="alert" className="mt-3 text-sm font-semibold">{error}</p>}
        <button
          onClick={onNext}
          disabled={pending}
          className={`mt-2 flex w-full shrink-0 items-center justify-center gap-2 rounded-2xl border-b-4 py-2.5 text-sm font-bold text-white transition active:translate-y-0.5 active:border-b-0 disabled:opacity-50 ${theme.button}`}
        >
          {pending ? 'Saving score …' : isLast ? 'Finish lesson' : 'Continue'}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </motion.div>
  );
}
