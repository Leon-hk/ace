import { useEffect, useRef, useState } from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import { api, errorMessage, post, type StudyExplanation } from '../lib/studyApi';

import { RenderedStudyText } from './RenderedStudyText';

interface StudySummaryPanelProps {
  text: string;
  unitPath: string;
  quizQuestionId?: string;
}

export function StudySummaryPanel({ text, unitPath, quizQuestionId }: StudySummaryPanelProps) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [explanation, setExplanation] = useState<StudyExplanation | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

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
        ...post({ question: trimmed, quizQuestionId }),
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
    <details
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-2xl border border-module-line bg-module-panel px-4 py-3 text-sm"
    >
      <summary className="cursor-pointer font-bold text-module">Study summary</summary>
      {open && (
        <>
          <RenderedStudyText text={text} />
          <form
            className="mt-5 border-t border-module-line pt-4"
            onSubmit={(event) => { event.preventDefault(); void ask(); }}
          >
            <label className="block font-extrabold text-module-ink">
              Ask ACE about this summary
              <textarea
                className="mt-2 block w-full rounded-xl border border-module-line bg-white px-3 py-2 font-normal text-slate-900"
                placeholder="What does this term mean? Can you give me an example?"
                rows={2}
                maxLength={800}
                value={question}
                disabled={pending}
                onChange={(event) => setQuestion(event.target.value)}
              />
            </label>
            <button type="submit" disabled={pending || !question.trim()} className="mt-2 rounded-xl bg-ace px-3 py-2 font-bold text-white hover:bg-ace-strong disabled:opacity-50">
              {pending ? 'Looking into it …' : 'Ask ACE'}
            </button>
          </form>
          {pending && <p role="status" className="mt-3 text-module-muted">ACE is checking the chapter material.</p>}
          {error && <p role="alert" className="mt-3 text-rose-700">{error}</p>}
          {explanation && <Explanation explanation={explanation} />}
        </>
      )}
    </details>
  );
}


function Explanation({ explanation }: { explanation: StudyExplanation }) {
  const { answer, citations, document } = explanation;

  return (
    <section aria-label="ACE’s explanation" aria-live="polite" className="mt-4 rounded-xl border border-ace/20 bg-white p-4">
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
