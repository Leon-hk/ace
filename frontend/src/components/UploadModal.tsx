import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Sparkles, UploadCloud, X } from 'lucide-react';
import { api, coursePath, errorMessage, post, type Course, type Upload } from '../lib/studyApi';
import { AceBuddy } from './AceBuddy';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  course?: Course;
  onQueued: (course: Course) => void;
}

export function UploadModal({ open, onClose, course, onQueued }: UploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  const draft = useRef<{ course?: Course; uploadId: string } | null>(null);

  async function handleGenerate() {
    if (!file || isProcessing) return;
    setIsProcessing(true);
    setError('');

    try {
      const current = draft.current ??= { course, uploadId: crypto.randomUUID() };
      const title = file.name.replace(/\.pdf$/i, '').trim().slice(0, 100) || 'Uploaded material';
      current.course ??= await api<Course>('/courses', post({ title }));
      const query = new URLSearchParams({ filename: file.name });
      await api<Upload>(`${coursePath(current.course.courseId)}/uploads/${current.uploadId}?${query}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: file,
      });
      onQueued(current.course);
      draft.current = null;
      setFile(null);
      onClose();
    } catch (error) {
      setError(errorMessage(error));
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
          onClick={isProcessing ? undefined : onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="upload-title"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-stone-200 bg-module-page p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 id="upload-title" className="text-xl font-extrabold text-slate-900">{course ? 'Add course material' : 'Create a course with ACE'}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Upload a lecture deck or past exam to generate summaries and practice questions.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close upload"
                disabled={isProcessing}
                onClick={onClose}
                className="rounded-full p-2 text-slate-600 hover:bg-stone-200 disabled:opacity-35"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isProcessing ? (
              <div role="status">
                <AceBuddy mood="thinking" message="I’m uploading your PDF. You can follow its progress in the course." />
              </div>
            ) : (
              <div className="space-y-4">
                <label className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-stone-300 bg-white p-5 text-center hover:border-module focus-within:border-module">
                  <input
                    type="file"
                    accept=".pdf,application/pdf"
                    className="sr-only"
                    onChange={(event) => {
                      setFile(event.target.files?.[0] ?? null);
                      draft.current = null;
                      setError('');
                    }}
                  />
                  {file ? <FileText className="text-module" /> : <UploadCloud className="text-module" />}
                  <span className="max-w-full truncate text-sm font-bold text-slate-900">{file?.name ?? 'Choose a PDF'}</span>
                </label>
                {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
                <button
                  type="button"
                  disabled={!file}
                  onClick={handleGenerate}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-module-strong bg-module py-3.5 text-sm font-bold text-white hover:bg-module disabled:cursor-not-allowed disabled:border-stone-300 disabled:bg-stone-200 disabled:text-slate-500"
                >
                  <Sparkles className="h-4 w-4" />
                  Generate learning path
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
