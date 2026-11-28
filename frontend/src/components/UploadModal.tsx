import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Sparkles, UploadCloud, X } from 'lucide-react';
import { api, coursePath, errorMessage, post, renameCourse, type Course, type Upload } from '../lib/studyApi';
import { AceBuddy } from './AceBuddy';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  course?: Course;
  onQueued: (course: Course, complete: boolean) => void;
}

interface SelectedPdf {
  file: File;
  uploadId: string;
  error?: string;
}

export function UploadModal({ open, onClose, course, onQueued }: UploadModalProps) {
  const [editedTitle, setEditedTitle] = useState<string | null>(null);
  const [files, setFiles] = useState<SelectedPdf[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  const draftCourse = useRef<Course | undefined>(undefined);

  const suggestedTitle = files[0]?.file.name.replace(/\.pdf$/i, '').trim().slice(0, 100) ?? '';
  const title = editedTitle ?? suggestedTitle;

  function closeUpload() {
    draftCourse.current = undefined;
    setFiles([]);
    setEditedTitle(null);
    setError('');
    onClose();
  }

  async function handleGenerate() {
    if (!files.length || isProcessing || (!course && !title.trim())) return;
    setIsProcessing(true);
    setError('');

    try {
      let destination = course ?? draftCourse.current;
      if (!destination) {
        destination = await api<Course>('/courses', post({ title: title.trim() }));
      } else if (!course && destination.title !== title.trim()) {
        destination = await renameCourse(destination.courseId, title.trim());
      }

      draftCourse.current = destination;
      const path = coursePath(destination.courseId);
      const results = await Promise.allSettled(files.map(({ file, uploadId }) => {
        const query = new URLSearchParams({ filename: file.name });
        return api<Upload>(`${path}/uploads/${uploadId}?${query}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file,
        });
      }));

      const remaining = files.flatMap((entry, index) => {
        const result = results[index];
        return result.status === 'rejected' ? [{ ...entry, error: errorMessage(result.reason) }] : [];
      });

      onQueued(destination, remaining.length === 0);
      if (remaining.length) {
        if (!course) setEditedTitle(destination.title);
        setFiles(remaining);
      } else {
        closeUpload();
      }
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          onClick={isProcessing ? undefined : closeUpload}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-title"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-3xl border border-stone-200 bg-module-page p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 id="upload-title" className="text-xl font-extrabold text-slate-900">{course ? 'Add course material' : 'Create a course with ACE'}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Upload one or more lecture decks or past exams to generate summaries and practice questions.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close upload"
                disabled={isProcessing}
                onClick={closeUpload}
                className="rounded-full p-2 text-slate-600 hover:bg-stone-200 disabled:opacity-35"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isProcessing ? (
              <div role="status">
                <AceBuddy mood="thinking" message={`I’m uploading ${files.length === 1 ? 'your PDF' : `${files.length} PDFs`}. You can follow their progress in the course.`} />
              </div>
            ) : (
              <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void handleGenerate(); }}>
                {!course && (
                  <label className="block text-sm font-bold text-slate-900">
                    Module name
                    <input
                      type="text"
                      value={title}
                      onChange={(event) => setEditedTitle(event.target.value)}
                      placeholder="Enter a name or choose a PDF"
                      maxLength={100}
                      required
                      className="mt-2 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2 font-normal focus:border-ace focus:outline-ace"
                    />
                  </label>
                )}
                <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white p-5 text-center hover:border-ace focus-within:border-ace">
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    multiple
                    className="sr-only"
                    onChange={(event) => {
                      const picked = Array.from(event.currentTarget.files ?? []).map((file) => ({
                        file, uploadId: crypto.randomUUID(),
                      }));
                      setFiles((current) => [...current, ...picked]);
                      event.currentTarget.value = '';
                      setError('');
                    }}
                  />
                  <UploadCloud className="text-ace-strong" />
                  <span className="text-sm font-bold text-slate-900">{files.length ? 'Add more PDFs' : 'Choose PDFs'}</span>
                </label>
                {files.length > 0 && (
                  <ul aria-label="Selected PDFs" className="max-h-44 divide-y divide-module-line overflow-y-auto rounded-xl border border-module-line">
                    {files.map(({ file, uploadId, error: fileError }) => (
                      <li key={uploadId} className="flex items-start gap-2 px-3 py-2 text-sm">
                        <FileText aria-hidden="true" size={17} className="mt-1 shrink-0 text-ace-strong" />
                        <div className="min-w-0 flex-1">
                          <p className="break-all font-semibold text-slate-900">{file.name}</p>
                          {fileError && <p role="alert" className="text-rose-700">{fileError}</p>}
                        </div>
                        <button type="button" aria-label={`Remove ${file.name}`} onClick={() => setFiles((current) => current.filter((entry) => entry.uploadId !== uploadId))} className="rounded-lg p-1 text-slate-600 hover:bg-ace-soft">
                          <X aria-hidden="true" size={16} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
                <button
                  type="submit"
                  disabled={!files.length || (!course && !title.trim())}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-ace-strong bg-ace py-3.5 text-sm font-bold text-white hover:bg-ace-strong disabled:cursor-not-allowed disabled:border-stone-300 disabled:bg-stone-200 disabled:text-slate-500"
                >
                  <Sparkles className="h-4 w-4" />
                  {files.length === 1 ? 'Upload PDF' : files.length > 1 ? `Upload ${files.length} PDFs` : 'Upload PDFs'}
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
