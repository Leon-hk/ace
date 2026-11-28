import { Component, lazy, Suspense, useState, type ReactNode } from 'react';

const StudySummary = lazy(() => import('./StudySummary'));

class SummaryErrorBoundary extends Component<{ text: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <p className="mt-4 whitespace-pre-wrap break-words leading-relaxed text-slate-800">{this.props.text}</p>;
    }

    return this.props.children;
  }
}

export function StudySummaryPanel({ text }: { text: string }) {
  const [open, setOpen] = useState(false);

  return (
    <details
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-2xl border border-module-line bg-module-panel px-4 py-3 text-sm"
    >
      <summary className="cursor-pointer font-bold text-module">Study summary</summary>
      {open && (
        <SummaryErrorBoundary text={text}>
          <Suspense fallback={<p role="status" className="mt-3 text-module-muted">Loading summary …</p>}>
            <StudySummary text={text} />
          </Suspense>
        </SummaryErrorBoundary>
      )}
    </details>
  );
}
