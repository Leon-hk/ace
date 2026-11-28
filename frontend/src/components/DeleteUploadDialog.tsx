import { useEffect, useRef } from 'react';
import { Trash2 } from 'lucide-react';

interface DeleteUploadDialogProps {
  filename: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteUploadDialog({ filename, onClose, onConfirm }: DeleteUploadDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-upload-title"
      aria-describedby="delete-upload-description"
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      onClose={onClose}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-module-line bg-module-page text-module-ink shadow-xl backdrop:bg-slate-900/35"
    >
      <div className="p-6">
        <div className="mb-4 grid size-11 place-items-center rounded-2xl bg-rose-100 text-rose-700">
          <Trash2 aria-hidden="true" size={21} />
        </div>
        <h2 id="delete-upload-title" className="text-xl font-extrabold">Delete this PDF?</h2>
        <p id="delete-upload-description" className="mt-2 break-words text-sm leading-relaxed text-module-muted">
          <strong className="text-module-ink">{filename}</strong> and its chapters and progress will be removed from this module.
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
            Delete PDF
          </button>
        </div>
      </div>
    </dialog>
  );
}
