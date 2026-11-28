import { useEffect, useRef, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';

interface DeleteConfirmationDialogProps {
  title: string;
  description: ReactNode;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmationDialog({ title, description, confirmLabel, onClose, onConfirm }: DeleteConfirmationDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-confirmation-title"
      aria-describedby="delete-confirmation-description"
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onClose={onClose}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-module-line bg-module-page text-module-ink shadow-xl backdrop:bg-slate-900/35"
    >
      <div className="p-6">
        <div className="mb-4 grid size-11 place-items-center rounded-2xl bg-danger-surface text-danger">
          <Trash2 aria-hidden="true" size={21} />
        </div>
        <h2 id="delete-confirmation-title" className="text-xl font-extrabold">{title}</h2>
        <p id="delete-confirmation-description" className="mt-2 break-words text-sm leading-relaxed text-module-muted">
          {description}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="cursor-pointer rounded-xl px-4 py-2 text-sm font-bold text-ace-strong hover:bg-ace-soft"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              dialog.current?.close();
              onConfirm();
            }}
            className="cursor-pointer rounded-xl bg-rose-700 px-4 py-2 text-sm font-bold text-white hover:bg-rose-800"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
