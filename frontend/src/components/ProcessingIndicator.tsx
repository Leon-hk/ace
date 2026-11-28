import { LoaderCircle } from 'lucide-react';

export function ProcessingIndicator({ label = 'Processing PDF' }: { label?: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-ace-soft px-3 py-1.5 text-xs font-extrabold text-ace-strong">
      <LoaderCircle aria-hidden="true" size={15} className="motion-safe:animate-spin" />
      {label}
    </span>
  );
}
