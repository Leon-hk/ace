import { Component, lazy, Suspense, type ReactNode } from 'react';

const StudySummary = lazy(() => import('./StudySummary'));

class StudyTextErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function RenderedStudyText({ text, inline = false }: { text: string; inline?: boolean }) {
  const fallback = inline
    ? <span className="min-w-0 whitespace-pre-wrap break-words">{text}</span>
    : <p className="mt-4 whitespace-pre-wrap break-words leading-relaxed text-module-ink">{text}</p>;

  if (inline && !/[$\\]|[_^]\{/.test(text)) return fallback;
  return (
    <StudyTextErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <StudySummary text={text} inline={inline} />
      </Suspense>
    </StudyTextErrorBoundary>
  );
}
