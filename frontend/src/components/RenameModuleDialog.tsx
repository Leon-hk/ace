import { useEffect, useRef, useState } from 'react';
import { errorMessage, renameCourse, type Course } from '../lib/studyApi';

interface RenameModuleDialogProps {
  course: Course;
  onClose: () => void;
  onRenamed: (course: Course) => void;
  onDelete?: () => void;
}

export function RenameModuleDialog({ course, onClose, onRenamed, onDelete }: RenameModuleDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(course.title);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function save() {
    const name = title.trim();
    if (saving || !name || name === course.title) return;
    setSaving(true);
    setError('');
    try {
      onRenamed(await renameCourse(course.courseId, name));
      onClose();
    } catch (failure) {
      setError(errorMessage(failure));
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="rename-module-title"
      onCancel={(event) => {
        if (saving) event.preventDefault();
      }}
      onClose={onClose}
      className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-ace/20 bg-module-page p-6 shadow-xl backdrop:bg-slate-900/35"
    >
      <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <h2 id="rename-module-title" className="text-xl font-extrabold text-slate-900">Edit module</h2>
        <label className="mt-4 block text-sm font-bold text-slate-900">
          Module name
          <input
            autoFocus
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={100}
            required
            disabled={saving}
            className="mt-2 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 font-normal focus:border-ace focus:outline-ace"
          />
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {onDelete && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                dialog.current?.close();
                onDelete();
              }}
              className="mr-auto cursor-pointer rounded-xl px-3 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              Delete module
            </button>
          )}
          <button type="button" disabled={saving} onClick={() => dialog.current?.close()} className="rounded-xl px-3 py-2 text-sm font-bold text-ace-strong hover:bg-ace-soft">Cancel</button>
          <button type="submit" disabled={saving || !title.trim() || title.trim() === course.title} className="rounded-xl bg-ace px-4 py-2 text-sm font-bold text-white hover:bg-ace-strong disabled:opacity-50">
            {saving ? 'Saving …' : 'Save name'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
