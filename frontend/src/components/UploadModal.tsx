import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FileText, Sparkles, UploadCloud, X } from 'lucide-react';
import { type CourseData } from '../lib/hlr';
import { AceBuddy } from './AceBuddy';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onCourseLoaded: (course: CourseData) => void;
}

export function UploadModal({ open, onClose, onCourseLoaded }: UploadModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');

  async function handleGenerate() {
    if (!file || isProcessing) return;
    setIsProcessing(true);
    setError('');

    try {
      const formData = new FormData();
      formData.append('source', file);
      const response = await fetch('/api/generate-course', { method: 'POST', body: formData });

      if (!response.ok) {
        if (response.status === 422) {
          const body = await response.json();
          if (typeof body.detail === 'string') {
            setError(body.detail);
            return;
          }
        }
        throw new Error('Course generation failed');
      }

      const data: CourseData = await response.json();
      if (!data.topics?.length) throw new Error('Course has no lessons');
      onCourseLoaded(data);
      setFile(null);
      onClose();
    } catch {
      setError('ACE couldn’t generate a course. Check that the course server is running and try again.');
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
                <h2 id="upload-title" className="text-xl font-extrabold text-slate-900">Create a course with ACE</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Add a lecture deck or past exam in English or German to generate practice questions in English.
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
                <AceBuddy mood="thinking" message="I’m reading your PDF and building your practice lessons. This may take a few minutes." />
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
