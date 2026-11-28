import { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, ExternalLink, X } from 'lucide-react';
import { api, errorMessage, post, type StudyExplanation, type Unit } from '../lib/studyApi';

import { RenderedStudyText } from './RenderedStudyText';

interface StudySummaryPanelProps {
  chapterTitle: string;
  unitPath: string;
}

export function StudySummaryPanel({ chapterTitle, unitPath }: StudySummaryPanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [question, setQuestion] = useState('');
  const [explanation, setExplanation] = useState<StudyExplanation | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!open || text !== null) return;
    const controller = new AbortController();
    setLoadError('');
    void api<Unit>(unitPath, { signal: controller.signal })
      .then((unit) => {
        if (!controller.signal.aborted) setText(typeof unit.summary === 'string' ? unit.summary.trim() : '');
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setLoadError(errorMessage(failure));
      });
    return () => controller.abort();
  }, [open, text, unitPath]);

  async function ask() {
    const trimmed = question.trim();
    if (!trimmed || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError('');
    setExplanation(null);

    try {
      const result = await api<StudyExplanation>(`${unitPath}/explain`, {
        ...post({ question: trimmed }),
        signal: controller.signal,
      });
      if (!controller.signal.aborted) setExplanation(result);
    } catch (failure) {
      if (!controller.signal.aborted) setError(errorMessage(failure));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={`Study summary for ${chapterTitle}`}
        title="Study summary"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
        className="inline-grid size-8 cursor-pointer place-items-center rounded-lg border border-[color-mix(in_srgb,var(--module-strong)_30%,var(--module-line))] bg-module-soft align-middle text-module-strong hover:bg-module-hover hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-module"
      >
        <BookOpen size={20} strokeWidth={2.3} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto overscroll-contain rounded-3xl border border-module-line bg-module-panel text-sm font-normal text-module-ink shadow-xl backdrop:bg-slate-900/35"
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-module-line bg-module-panel px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-sm font-bold text-module-strong">Summary</p>
            <h2 id={titleId} className="mt-1 break-words text-xl font-extrabold">{chapterTitle}</h2>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="Close study summary"
            onClick={() => dialog.current?.close()}
            className="shrink-0 cursor-pointer rounded-xl p-2 text-module-strong hover:bg-module-soft"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        {open && <div className="p-4 sm:p-6">
          {loadError ? <p role="alert" className="text-danger">{loadError} Close and reopen the summary to retry.</p>
            : text === null ? <p role="status" className="text-module-muted">Loading study summary …</p>
              : text ? <RenderedStudyText text={text} /> : <p className="text-module-muted">No summary is available for this chapter yet.</p>}
          {text !== null && (
            <form
              className="mt-5 border-t border-module-line pt-4"
              onSubmit={(event) => { event.preventDefault(); void ask(); }}
            >
              <label className="block font-extrabold text-module-ink">
                Ask ACE about this summary
                <textarea
                  className="mt-2 block w-full rounded-xl border border-module-line bg-module-panel px-3 py-2 font-normal text-module-ink"
                  placeholder="What does this term mean? Can you give me an example?"
                  rows={2}
                  maxLength={800}
                  value={question}
                  disabled={pending}
                  onChange={(event) => setQuestion(event.target.value)}
                />
              </label>
              <button type="submit" disabled={pending || !question.trim()} className="mt-2 rounded-xl bg-ace px-3 py-2 font-bold text-white hover:bg-ace-hover disabled:opacity-50">
                {pending ? 'Looking into it …' : 'Ask ACE'}
              </button>
            </form>
          )}
          {pending && <p role="status" className="mt-3 text-module-muted">ACE is checking the chapter material.</p>}
          {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
          {explanation && <Explanation explanation={explanation} />}
        </div>}
      </dialog>
    </>
  );
}


function Explanation({ explanation }: { explanation: StudyExplanation }) {
  const { answer, citations, document } = explanation;

  return (
    <section aria-label="ACE’s explanation" aria-live="polite" className="mt-4 rounded-xl border border-ace/20 bg-module-panel p-4">
      <h3 className="font-extrabold text-ace-strong">ACE’s explanation</h3>
      <RenderedStudyText text={answer} />
      {document ? (
        <div className="mt-4 border-t border-module-line pt-3">
          <a href={document.path} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 break-all font-bold text-ace-strong hover:underline">
            <BookOpen size={16} className="shrink-0" aria-hidden="true" />
            {document.name}
            <ExternalLink size={14} className="shrink-0" aria-hidden="true" />
          </a>
          {citations.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {citations.map(({ page, quote, kind }) => (
                <li key={`${page}/${quote}`} className="rounded-lg bg-module-soft px-3 py-2">
                  <a href={`${document.path}#page=${page}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-bold text-module-strong hover:underline">
                    Open page {page} <ExternalLink size={13} aria-hidden="true" />
                  </a>
                  {kind === 'related' && <p className="mt-1 text-xs font-semibold text-module-muted">Related passage from the PDF</p>}
                  <blockquote className="mt-1 break-words text-module-muted">“{quote}”</blockquote>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-module-muted">ACE couldn’t verify a specific page for this explanation.</p>}
        </div>
      ) : <p className="mt-3 text-xs text-module-muted">No source PDF is available for this chapter.</p>}
    </section>
  );
}
