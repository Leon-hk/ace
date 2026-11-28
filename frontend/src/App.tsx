import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowRight, Target, Trash2 } from 'lucide-react';
import {
  type Confidence,
  type HlrUpdateResult,
  getExamReadiness,
  getRecallProbability,
  isReviewDue,
  updateTopicHlr,
} from './lib/hlr';
import { AceBuddy, type BuddyMood } from './components/AceBuddy';
import { AnimatedNumber } from './components/AnimatedNumber';
import { StreakCelebration } from './components/StreakCelebration';
import { LearningPath } from './components/LearningPath';
import { FeedbackSheet } from './components/FeedbackSheet';
import { LessonComplete } from './components/LessonComplete';
import { UploadModal } from './components/UploadModal';

import { AppHeader, StreakButton } from './components/AppHeader';
import { ModuleLibrary } from './components/ModuleLibrary';
import { DeleteUploadDialog } from './components/DeleteUploadDialog';
import { RenameModuleDialog } from './components/RenameModuleDialog';
import { ProcessingIndicator } from './components/ProcessingIndicator';
import { getDailyStreak, type DailyStreak } from './lib/streak';
import { SignIn } from './components/SignIn';
import { createModule, markCourseRecent, moduleHref, readModuleId, readRecentCourses, saveRecentCourses, type StudyModule, type StudyTopic } from './lib/modules';
import {
  api, ApiError, coursePath, errorMessage, isPending, post, unitPath,
  type Account, type AnswerFeedback, type Attempt, type Course, type CourseDetail, type Unit, type Upload,
} from './lib/studyApi';

const CONFIDENCE_OPTIONS = [
  { key: 'guess', label: 'Guessing', emoji: '🎲' },
  { key: 'unsure', label: 'Unsure', emoji: '🤔' },
  { key: 'sure', label: 'Sure', emoji: '💪' },
] as const;

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.07 } },
};
const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: 'spring' as const, stiffness: 340, damping: 26 } },
};

type Session =
  | { status: 'loading' | 'anonymous' }
  | { status: 'error'; message: string }
  | { status: 'signed-in'; account: Account };

export default function App() {
  const [session, setSession] = useState<Session>({ status: 'loading' });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    api<Account>('/auth/me', { signal: request.signal })
      .then((account) => setSession({ status: 'signed-in', account }))
      .catch((error: unknown) => {
        if (request.signal.aborted) return;
        setSession(error instanceof ApiError && error.status === 401
          ? { status: 'anonymous' }
          : { status: 'error', message: errorMessage(error) });
      });
    return () => request.abort();
  }, [retry]);

  if (session.status === 'signed-in') {
    return <Library account={session.account} onSignedOut={() => setSession({ status: 'anonymous' })} />;
  }

  return (
    <div data-theme="iris" className="min-h-screen bg-module-page text-module-ink">
      <AppHeader inModule={false} />
      {session.status === 'anonymous' && <SignIn onAccount={(account) => setSession({ status: 'signed-in', account })} />}
      {session.status === 'loading' && <p role="status" className="mx-auto max-w-md px-5 py-12">Opening ACE …</p>}
      {session.status === 'error' && (
        <main className="mx-auto max-w-md px-5 py-12">
          <p role="alert" className="text-rose-700">{session.message}</p>
          <button type="button" className="mt-3 text-sm font-bold text-module underline" onClick={() => setRetry(retry + 1)}>Try again</button>
        </main>
      )}
    </div>
  );
}

function Library({ account, onSignedOut }: { account: Account; onSignedOut: () => void }) {
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [details, setDetails] = useState<Record<string, CourseDetail>>({});
  const [streakNow, setStreakNow] = useState(() => Date.now());
  const attempts = useMemo(() => Object.values(details).flatMap((detail) => detail.attempts), [details]);
  const streak = useMemo(() => getDailyStreak(attempts, streakNow), [attempts, streakNow]);

  useEffect(() => {
    const timer = window.setInterval(() => setStreakNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const [moduleId, setModuleId] = useState(readModuleId);
  const [recentCourses, setRecentCourses] = useState(() => markCourseRecent(readRecentCourses(account.username), readModuleId()));

  useEffect(() => saveRecentCourses(account.username, recentCourses), [account.username, recentCourses]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [renamingCourse, setRenamingCourse] = useState<Course | null>(null);
  const [reloadLibrary, setReloadLibrary] = useState(0);
  const [refreshDetails, setRefreshDetails] = useState(0);
  const [listError, setListError] = useState('');
  const [courseErrors, setCourseErrors] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState('');
  const [retrying, setRetrying] = useState('');
  const [deleting, setDeleting] = useState('');
  const [pendingDeletion, setPendingDeletion] = useState<{ courseId: string; upload: Upload } | null>(null);

  useEffect(() => {
    function handleNavigation() {
      const id = readModuleId();
      setModuleId(id);
      setRecentCourses((current) => markCourseRecent(current, id));
      window.scrollTo(0, 0);
    }
    window.addEventListener('hashchange', handleNavigation);
    return () => window.removeEventListener('hashchange', handleNavigation);
  }, []);

  useEffect(() => {
    const request = new AbortController();
    api<Course[]>('/courses', { signal: request.signal })
      .then((entries) => {
        if (request.signal.aborted) return;
        setCourses(entries);
        setListError('');
      })
      .catch((error: unknown) => {
        if (!request.signal.aborted) setListError(errorMessage(error));
      });
    return () => request.abort();
  }, [reloadLibrary]);

  useEffect(() => {
    if (!moduleId && !courses) return;
    const request = new AbortController();
    const timers: number[] = [];

    async function loadCourse(id: string, poll: boolean) {
      try {
        const detail = await api<CourseDetail>(coursePath(id), { signal: request.signal });
        if (request.signal.aborted) return;
        setDetails((current) => {
          const attempts = new Map(current[id]?.attempts.map((attempt) => [attempt.attemptId, attempt]));
          for (const attempt of detail.attempts) attempts.set(attempt.attemptId, attempt);
          const ordered = [...attempts.values()].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
          return { ...current, [id]: { ...detail, attempts: ordered } };
        });
        setCourseErrors((current) => current[id] ? { ...current, [id]: '' } : current);
        if (poll && detail.uploads.some(isPending)) timers.push(window.setTimeout(() => void loadCourse(id, poll), 3500));
      } catch (error) {
        if (request.signal.aborted) return;
        setCourseErrors((current) => ({ ...current, [id]: errorMessage(error) }));
      }
    }

    async function loadDetails() {
      if (moduleId) await loadCourse(moduleId, true);
      for (const course of courses ?? []) {
        if (request.signal.aborted) return;
        if (course.courseId !== moduleId) await loadCourse(course.courseId, !moduleId);
      }
    }

    void loadDetails();
    return () => {
      request.abort();
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [moduleId, courses, refreshDetails]);

  const modules = useMemo(() => {
    const ranks = new Map(recentCourses.map((id, index) => [id, index]));
    return (courses ?? [])
      .map((course, index) => createModule(course, index, details[course.courseId]))
      .sort((a, b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity));
  }, [courses, details, recentCourses]);
  const activeDetail = moduleId ? details[moduleId] : undefined;
  const activeModule = modules.find((module) => module.id === moduleId)
    ?? (activeDetail && createModule(activeDetail, 0, activeDetail));
  const courseError = moduleId ? courseErrors[moduleId] : '';

  function openRename(module: StudyModule) {
    setRenamingCourse({ courseId: module.id, title: module.courseTitle });
  }

  function courseRenamed(course: Course) {
    setCourses((current) => current?.map((entry) => entry.courseId === course.courseId ? course : entry) ?? null);
    setDetails((current) => {
      const detail = current[course.courseId];
      return detail ? { ...current, [course.courseId]: { ...detail, title: course.title } } : current;
    });
    setRefreshDetails((value) => value + 1);
  }

  function uploadQueued(course: Course, complete: boolean) {
    setCourses((current) => current?.some((entry) => entry.courseId === course.courseId)
      ? current.map((entry) => entry.courseId === course.courseId ? course : entry)
      : [...(current ?? []), course]);
    setRefreshDetails((value) => value + 1);
    if (complete) window.location.hash = moduleHref(course.courseId);
  }

  async function retryUpload(id: string, uploadId: string) {
    setRetrying(uploadId);
    setActionError('');
    try {
      await api<Upload>(`${coursePath(id)}/uploads/${uploadId}/retry`, post());
      setRefreshDetails((value) => value + 1);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setRetrying('');
    }
  }

  async function deleteUpload(id: string, upload: Upload) {
    if (deleting) return;
    setDeleting(upload.uploadId);
    setActionError('');
    try {
      await api<void>(`${coursePath(id)}/uploads/${upload.uploadId}`, { method: 'DELETE' });
      setDetails((current) => {
        const detail = current[id];
        if (!detail) return current;
        return { ...current, [id]: { ...detail, uploads: detail.uploads.filter((item) => item.uploadId !== upload.uploadId) } };
      });
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setRefreshDetails((value) => value + 1);
      setDeleting('');
    }
  }

  async function signOut() {
    try {
      await api<void>('/auth/logout', post());
      onSignedOut();
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  function scoreSaved(courseId: string, attempt: Attempt) {
    const now = Date.now();
    const before = getDailyStreak(attempts, now);
    const after = getDailyStreak([...attempts, attempt], now);
    setStreakNow(now);
    setDetails((current) => {
      const detail = current[courseId];
      if (!detail) return current;
      const attempts = [attempt, ...detail.attempts.filter((item) => item.attemptId !== attempt.attemptId)];
      return { ...current, [courseId]: { ...detail, attempts } };
    });
    return !before.practicedToday && after.practicedToday ? after.days : null;
  }

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme={activeModule?.color ?? 'iris'} className="min-h-screen bg-module-page text-module-ink antialiased selection:bg-module-soft">
        <AppHeader
          inModule={Boolean(moduleId)}
          streak={streak}
          username={account.username}
          onUpload={(activeModule || (!moduleId && courses)) ? () => setUploadOpen(true) : undefined}
          onRename={activeModule ? () => openRename(activeModule) : undefined}
          onSignOut={() => void signOut()}
        />
        {actionError && <p role="alert" className="mx-auto max-w-5xl px-5 pt-4 text-sm font-semibold text-rose-700">{actionError}</p>}
        {moduleId ? (
          <>
            {courseError && (
              <div className="mx-auto max-w-7xl px-5 pt-4 text-sm">
                <p role="alert" className="text-rose-700">{courseError}</p>
                <button type="button" className="mt-2 font-bold text-module underline" onClick={() => setRefreshDetails((value) => value + 1)}>Refresh course</button>
              </div>
            )}
            {activeModule && activeDetail ? (
              <StudyPage
                key={activeModule.id}
                studyModule={activeModule}
                streak={streak}
                retrying={retrying}
                deleting={deleting}
                onDelete={(upload) => setPendingDeletion({ courseId: activeModule.id, upload })}
                onRetry={(uploadId) => void retryUpload(activeModule.id, uploadId)}
                onSaved={(attempt) => scoreSaved(activeModule.id, attempt)}
              />
            ) : !courseError && <p role="status" className="mx-auto max-w-7xl px-5 py-7">Loading this course …</p>}
          </>
        ) : listError ? (
          <main className="mx-auto max-w-5xl px-5 py-7">
            <p role="alert" className="text-rose-700">{listError}</p>
            <button type="button" className="mt-3 text-sm font-bold text-module underline" onClick={() => setReloadLibrary(reloadLibrary + 1)}>Retry course list</button>
          </main>
        ) : !courses ? (
          <p role="status" className="mx-auto max-w-5xl px-5 py-7">Loading your courses …</p>
        ) : (
          <main className="mx-auto max-w-7xl px-5 py-7">
            <ModuleLibrary modules={modules} onCreateModule={() => setUploadOpen(true)} onRenameModule={openRename} />
          </main>
        )}
        {pendingDeletion && (
          <DeleteUploadDialog
            filename={pendingDeletion.upload.filename}
            onClose={() => setPendingDeletion(null)}
            onConfirm={() => void deleteUpload(pendingDeletion.courseId, pendingDeletion.upload)}
          />
        )}
        {renamingCourse && (
          <RenameModuleDialog course={renamingCourse} onClose={() => setRenamingCourse(null)} onRenamed={courseRenamed} />
        )}
        <UploadModal
          key={activeModule?.id ?? 'library'}
          open={uploadOpen}
          onClose={() => setUploadOpen(false)}
          course={activeModule ? { courseId: activeModule.id, title: activeModule.courseTitle } : undefined}
          onQueued={uploadQueued}
        />
      </div>
    </MotionConfig>
  );
}

interface StudyPageProps {
  studyModule: StudyModule;
  retrying: string;
  deleting: string;
  onDelete: (upload: Upload) => void;
  onRetry: (uploadId: string) => void;
  streak: DailyStreak;
  onSaved: (attempt: Attempt) => number | null;
}

type Lesson = { topic: StudyTopic; summary: string; path: string };

function StudyPage({ studyModule, streak, retrying, deleting, onDelete, onRetry, onSaved }: StudyPageProps) {
  const { courseTitle, topics } = studyModule;
  const processing = studyModule.uploads.some(isPending);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(clock);
  }, []);

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [lessonError, setLessonError] = useState('');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [writtenAnswer, setWrittenAnswer] = useState('');
  const [selfMarked, setSelfMarked] = useState(false);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [lastResult, setLastResult] = useState<HlrUpdateResult | null>(null);
  const [lastFeedback, setLastFeedback] = useState<AnswerFeedback | null>(null);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [celebratedStreak, setCelebratedStreak] = useState<number | null>(null);

  useEffect(() => {
    if (celebratedStreak === null) return;
    const timeout = window.setTimeout(() => setCelebratedStreak(null), 2000);
    return () => window.clearTimeout(timeout);
  }, [celebratedStreak]);
  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState('');
  const requestRef = useRef<AbortController | null>(null);
  const attempt = useRef({
    attemptId: '', answers: {} as Record<string, string>,
    confidence: {} as Record<string, Confidence>, selfMarked: [] as string[],
  });

  useEffect(() => () => requestRef.current?.abort(), []);

  const examReadiness = useMemo(() => getExamReadiness(topics, now), [topics, now]);

  const recommendedTopic = useMemo(() => {
    return [...topics].sort((a, b) => {
      const reviewPriority = Number(isReviewDue(b, now)) - Number(isReviewDue(a, now));
      if (reviewPriority) return reviewPriority;
      const riskA = a.examWeight * (1 - getRecallProbability(a, now));
      const riskB = b.examWeight * (1 - getRecallProbability(b, now));
      return riskB - riskA;
    })[0];
  }, [topics, now]);

  const activeTopic = lesson?.topic;
  const currentQuestion = activeTopic?.questions[questionIndex];
  const recall = recommendedTopic ? Math.round(getRecallProbability(recommendedTopic, now) * 100) : 0;
  const dashboardBuddy: { mood: BuddyMood; message: string } = {
    mood: !recommendedTopic?.lastPracticed ? 'idle' : recall < 45 ? 'alert' : 'happy',
    message: recommendedTopic?.lastPracticed
      ? `Try “${recommendedTopic.title}” next. Your estimated recall is ${recall}%, so a quick review can help.`
      : recommendedTopic
        ? `Ready to start? Let’s practice “${recommendedTopic.title}”.`
        : 'Your learning path will appear here when your study material is ready.',
  };

  function resetQuestion() {
    setSelectedOption(null);
    setWrittenAnswer('');
    setSelfMarked(false);
    setConfidence(null);
    setLastResult(null);
    setLastFeedback(null);
    setSaveError('');
  }

  async function startSession(topicId: string) {
    if (loadingLesson) return;
    const topic = topics.find((entry) => entry.id === topicId);
    if (!topic) return;
    setLoadingLesson(true);
    setLessonError('');
    const request = new AbortController();
    requestRef.current = request;
    const path = unitPath(studyModule.id, topic.uploadId, topic.unitId);
    try {
      const unit = await api<Unit>(path, { signal: request.signal });
      if (request.signal.aborted) return;
      if (!unit.questions.length) {
        setLessonError('This chapter has no practice questions yet.');
        return;
      }
      const questions = unit.questions.map((question) => ({
        id: question.id, prompt: question.question, options: question.options, modelAnswer: question.modelAnswer,
      }));
      setLesson({ topic: { ...topic, questions, questionCount: questions.length }, summary: unit.summary, path });
      attempt.current = { attemptId: crypto.randomUUID(), answers: {}, confidence: {}, selfMarked: [] };
      setQuestionIndex(0);
      resetQuestion();
      setSessionCorrect(0);
      setSessionDone(false);
      window.scrollTo(0, 0);
    } catch (error) {
      if (!request.signal.aborted) setLessonError(errorMessage(error));
    } finally {
      if (!request.signal.aborted) setLoadingLesson(false);
    }
  }

  function leaveSession() {
    if (pending) return;
    setCelebratedStreak(null);
    setLesson(null);
    setSessionDone(false);
    resetQuestion();
  }

  async function handleSubmitAnswer() {
    if (!lesson || !currentQuestion || !confidence || lastResult || pending) return;
    const freeText = currentQuestion.options.length === 0;
    const answer = freeText ? writtenAnswer.trim() : selectedOption === null ? '' : String(selectedOption);
    if (!answer) return;
    const request = new AbortController();
    requestRef.current = request;
    setPending(true);
    setSaveError('');
    try {
      const feedback = await api<AnswerFeedback>(`${lesson.path}/check`, {
        ...post({ questionId: currentQuestion.id, answer, selfMarked: freeText && selfMarked }),
        signal: request.signal,
      });
      if (request.signal.aborted) return;
      const answeredAt = Date.now();
      const result = updateTopicHlr(lesson.topic, feedback.correct, confidence, answeredAt);
      attempt.current.answers[currentQuestion.id] = answer;
      attempt.current.confidence[currentQuestion.id] = confidence;
      if (freeText && selfMarked) attempt.current.selfMarked.push(currentQuestion.id);
      setNow(answeredAt);
      setLesson({ ...lesson, topic: { ...lesson.topic, ...result.updatedTopic } });
      setLastResult(result);
      setLastFeedback(feedback);
      if (feedback.correct) setSessionCorrect((correct) => correct + 1);
    } catch (error) {
      if (!request.signal.aborted) setSaveError(errorMessage(error));
    } finally {
      if (!request.signal.aborted) setPending(false);
    }
  }

  async function handleNextQuestion() {
    if (!lesson || pending) return;
    if (questionIndex + 1 < lesson.topic.questions.length) {
      setQuestionIndex((index) => index + 1);
      resetQuestion();
      return;
    }
    setPending(true);
    setSaveError('');
    try {
      const saved = await api<Attempt>(`${lesson.path}/attempts`, post(attempt.current));
      setCelebratedStreak(onSaved(saved));
      setSessionCorrect(saved.earned);
      setLastResult(null);
      setSessionDone(true);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  const totalQuestions = activeTopic?.questions.length ?? 1;
  const progress = (questionIndex + (lastResult ? 1 : 0)) / totalQuestions;

  return (
    <>
    <main className={`mx-auto max-w-7xl px-5 py-7 ${lastResult ? 'pb-64' : ''}`}>
      <AnimatePresence mode="wait">
        {activeTopic && sessionDone ? (
          /* ================= LEKTION GESCHAFFT ================= */
          <LessonComplete
            key="complete"
            topicTitle={activeTopic.title}
            correct={sessionCorrect}
            total={totalQuestions}
            streak={streak.days}
            onDone={leaveSession}
          />
        ) : activeTopic && currentQuestion ? (
          /* ================= QUIZ-SESSION ================= */
          <motion.div
            key="quiz"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="mx-auto max-w-2xl space-y-5"
          >
            {/* Fortschrittsbalken wie bei Duolingo */}
            <div className="flex items-center gap-4">
              <button
                onClick={leaveSession}
                disabled={pending}
                className="rounded-xl px-2 py-1.5 text-lg font-semibold text-slate-400 transition hover:bg-stone-200/60 hover:text-slate-900"
                aria-label="End lesson"
              >
                ✕
              </button>
              <div className="relative h-3.5 flex-1 overflow-hidden rounded-full bg-module-soft">
                <motion.div
                  className="absolute inset-y-0 left-0 rounded-full bg-module"
                  initial={false}
                  animate={{ width: `${Math.max(progress * 100, 4)}%` }}
                  transition={{ type: 'spring', stiffness: 160, damping: 22 }}
                >
                  <div className="absolute inset-x-2 top-1 h-1 rounded-full bg-white/40" />
                </motion.div>
              </div>
              <StreakButton streak={streak} size={23} />
            </div>

            <AceBuddy
              mood={
                !lastResult
                  ? 'idle'
                  : lastResult.diagnosis === 'critical_gap'
                  ? 'alert'
                  : lastResult.diagnosis === 'lucky_guess'
                  ? 'sleepy'
                  : lastResult.diagnosis === 'mastered'
                  ? 'happy'
                  : 'thinking'
              }
              message={
                !lastResult
                  ? `Choose an answer for “${activeTopic.title}”, then rate your confidence.`
                  : lastResult.diagnosis === 'critical_gap'
                  ? `You felt sure about that answer. We’ll review this topic sooner.`
                  : lastResult.diagnosis === 'lucky_guess'
                  ? `Good guess! We’ll revisit this soon so it sticks.`
                  : lastResult.diagnosis === 'mastered'
                  ? `Nice work! You can wait a little longer before reviewing this topic.`
                  : `Keep practicing. I’ll recommend reviewing this topic sooner.`
              }
            />

            {lesson?.summary && (
              <details className="rounded-2xl border border-module-line bg-module-panel px-4 py-3 text-sm">
                <summary className="cursor-pointer font-bold text-module">Study summary</summary>
                <p className="mt-3 whitespace-pre-wrap">{lesson.summary}</p>
              </details>
            )}

            {/* Frage-Karte gleitet bei jeder neuen Frage rein */}
            <AnimatePresence mode="wait">
              <motion.div
                key={questionIndex}
                initial={{ opacity: 0, x: 48 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -48 }}
                transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-7"
              >
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-module-soft px-3 py-1 text-xs font-bold text-module">
                  <Target className="h-3.5 w-3.5" />
                  {Math.round(activeTopic.examWeight * 100)}% of course slides
                </div>

                <h2 className="text-xl font-bold leading-snug text-slate-900">
                  {currentQuestion.prompt}
                </h2>

                <motion.div
                  variants={listVariants}
                  initial="hidden"
                  animate="show"
                  className="mt-5 space-y-3"
                >
                  {currentQuestion.options.map((opt, idx) => {
                    const isSelected = selectedOption === idx;
                    const isCorrectOpt = idx === lastFeedback?.correctIndex;
                    const showWrong = Boolean(lastResult) && isSelected && !isCorrectOpt;
                    const showRight = Boolean(lastResult) && isCorrectOpt;

                    let cardStyle =
                      'border-stone-200 border-b-3 bg-white hover:border-module hover:bg-module-soft text-slate-800';
                    if (lastResult) {
                      if (isCorrectOpt) cardStyle = 'border-module border-b-3 bg-module-soft text-module-ink';
                      else if (isSelected) cardStyle = 'border-rose-400 border-b-3 bg-rose-50 text-rose-950';
                      else cardStyle = 'border-stone-200 bg-stone-50 text-slate-400';
                    } else if (isSelected) {
                      cardStyle = 'border-module border-b-3 bg-module-soft text-module-ink';
                    }

                    return (
                      <motion.div key={idx} variants={itemVariants}>
                        <motion.button
                          whileTap={!lastResult ? { scale: 0.98 } : undefined}
                          animate={
                            showWrong
                              ? { x: [0, -9, 9, -6, 6, 0], scale: 1 }
                              : showRight
                              ? { x: 0, scale: [1, 1.035, 1] }
                              : { x: 0, scale: isSelected ? 1.015 : 1 }
                          }
                          transition={
                            showWrong
                              ? { duration: 0.42 }
                              : showRight
                              ? { duration: 0.4 }
                              : { type: 'spring', stiffness: 500, damping: 28 }
                          }
                          disabled={pending || Boolean(lastResult)}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedOption(idx)}
                          className={`flex w-full items-center gap-3.5 rounded-2xl border px-4 py-3.5 text-left text-sm font-semibold transition-colors ${cardStyle}`}
                        >
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/5 font-mono text-xs font-bold">
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <span>{opt}</span>
                        </motion.button>
                      </motion.div>
                    );
                  })}
                </motion.div>

                {!currentQuestion.options.length && (
                  <div className="mt-5 space-y-3">
                    <textarea
                      aria-label="Your answer"
                      placeholder="Type your answer"
                      rows={4}
                      maxLength={1500}
                      disabled={pending || Boolean(lastResult)}
                      value={writtenAnswer}
                      onChange={(event) => { setWrittenAnswer(event.target.value); setSelfMarked(false); }}
                      className="w-full rounded-2xl border border-module-line p-3 text-sm"
                    />
                    {!lastResult && writtenAnswer.trim() && (
                      <details className="rounded-2xl bg-module-soft p-3 text-sm">
                        <summary className="cursor-pointer font-bold">Compare with the model answer</summary>
                        <p className="mt-2 whitespace-pre-wrap">{currentQuestion.modelAnswer}</p>
                        <label className="mt-3 flex items-center gap-2 font-semibold">
                          <input type="checkbox" checked={selfMarked} disabled={pending}
                            onChange={(event) => setSelfMarked(event.target.checked)} />
                          My answer is correct
                        </label>
                      </details>
                    )}
                  </div>
                )}

                {!lastResult && (
                  <div className="mt-6 border-t border-stone-100 pt-5">
                    <div className="mb-2.5 text-sm font-bold text-slate-500">How confident are you?</div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {CONFIDENCE_OPTIONS.map((c) => (
                        <motion.button
                          key={c.key}
                          whileTap={{ scale: 0.95 }}
                          aria-pressed={confidence === c.key}
                            disabled={pending}
                          onClick={() => setConfidence(c.key)}
                          className={`rounded-2xl border border-b-3 py-3 text-sm font-bold transition-colors active:border-b ${
                            confidence === c.key
                              ? 'border-module-strong bg-module text-white'
                              : 'border-stone-200 bg-stone-50 text-slate-700 hover:bg-stone-100'
                          }`}
                        >
                          <span className="mr-1.5">{c.emoji}</span>
                          {c.label}
                        </motion.button>
                      ))}
                    </div>

                    <button
                      disabled={pending || !confidence || (currentQuestion.options.length ? selectedOption === null : !writtenAnswer.trim())}
                      onClick={() => void handleSubmitAnswer()}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-module-strong bg-module py-3.5 text-sm font-bold text-white transition hover:bg-module-strong active:translate-y-0.5 active:border-b-0 disabled:cursor-not-allowed disabled:border-stone-300 disabled:bg-stone-200 disabled:text-stone-400"
                    >
                      {pending ? 'Checking …' : 'Check answer'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    {saveError && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{saveError}</p>}
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </motion.div>
        ) : (
          <motion.section
            key="dashboard"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            aria-labelledby="path-title"
          >
            <div className="grid items-center gap-5 rounded-[2rem] border border-module-line bg-module-soft p-6 sm:p-8 lg:grid-cols-[1fr_minmax(20rem,0.8fr)]">
              <div>
                <p className="mb-2 text-sm font-bold text-module">{courseTitle}</p>
                <h1 id="path-title" className="text-4xl font-black tracking-tight text-module-ink sm:text-5xl">Your learning path</h1>
                {topics.length > 0 && (
                  <p className="mt-3 text-sm text-module-muted">Choose a lesson to practice, or start with ACE’s recommendation.</p>
                )}
              </div>
              <AceBuddy {...dashboardBuddy} playful />
            </div>

            {processing && (
              <div role="status" className="mt-5 rounded-3xl border border-ace/30 bg-ace-soft/60 p-5 text-ace-strong">
                <ProcessingIndicator label="Building your learning path" />
                <p className="mt-2 text-sm">
                  ACE is turning your PDF into practice chapters. They’ll appear here automatically when they’re ready.
                </p>
              </div>
            )}

            {(recommendedTopic || !processing) && <div className="mt-5 rounded-[2rem] border border-module-line bg-module-panel">
              <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5 border-b border-module-line px-5 py-4 sm:px-8">
                <div>
                  <div className="text-xs font-bold text-module">Estimated exam readiness</div>
                  <div className="text-2xl font-black text-module-ink">
                    <AnimatedNumber value={Math.round(examReadiness * 100)} suffix="%" />
                  </div>
                </div>
              </div>
              <div className="path-backdrop px-4 pt-10 sm:px-8">
                {loadingLesson && <p role="status" className="mb-4 text-sm">Loading chapter …</p>}
                {lessonError && <p role="alert" className="mb-4 text-sm text-rose-700">{lessonError}</p>}
                {recommendedTopic ? (
                  <LearningPath topics={topics} recommendedId={recommendedTopic.id} now={now}
                    onStart={(topicId) => void startSession(topicId)} />
                ) : <p className="pb-10 text-sm text-module-muted">Upload a PDF to create chapters for this course.</p>}
              </div>
            </div>}
            <CourseActivity studyModule={studyModule} retrying={retrying} deleting={deleting} onDelete={onDelete} onRetry={onRetry} />
          </motion.section>
        )}
      </AnimatePresence>
    </main>

    {/* Feedback-Panel & Konfetti liegen außerhalb der animierten Container, damit position: fixed sauber greift */}
    <AnimatePresence>
      {activeTopic && !sessionDone && lastResult && lastFeedback && (
        <FeedbackSheet
          key={`sheet-${questionIndex}`}
          result={lastResult}
          isCorrect={lastFeedback.correct}
          explanation={lastFeedback.explanation}
          isLast={questionIndex + 1 >= activeTopic.questions.length}
          pending={pending}
          error={saveError}
          onNext={() => void handleNextQuestion()}
        />
      )}
    </AnimatePresence>
    <AnimatePresence>
      {celebratedStreak !== null && <StreakCelebration key={celebratedStreak} streak={celebratedStreak} />}
    </AnimatePresence>

    </>
  );
}

const uploadStatus = { ready: 'Ready', failed: 'Failed', deleting: 'Removal pending' };
const scoreDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function CourseActivity({ studyModule, retrying, deleting, onDelete, onRetry }: Pick<StudyPageProps, 'studyModule' | 'retrying' | 'deleting' | 'onDelete' | 'onRetry'>) {
  const uploads = studyModule.uploads.filter((upload) => upload.uploadId !== 'demo');
  const { attempts, topics } = studyModule;
  const titles = new Map(topics.map((topic) => [topic.id, topic.title]));
  const byChapter = new Map<string, Attempt[]>();
  for (const attempt of attempts) {
    const id = `${attempt.uploadId}/${attempt.unitId}`;
    if (!titles.has(id)) continue;
    const history = byChapter.get(id) ?? [];
    history.push(attempt);
    byChapter.set(id, history);
  }
  return (
    <>
      {uploads.length > 0 && (
        <section aria-label="Uploaded material" className="mt-5 rounded-3xl border border-module-line bg-module-panel p-5">
          <h2 className="font-extrabold text-module-ink">Uploaded material</h2>
          <ul className="mt-2 divide-y divide-module-line">
            {uploads.map((upload) => (
              <li key={upload.uploadId} className="py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="break-all font-semibold">{upload.filename}</span>
                  <div className="flex flex-wrap items-center gap-2">
                    {upload.status === 'queued' || upload.status === 'processing' ? (
                      <ProcessingIndicator label={upload.status === 'queued' ? 'Waiting to process' : 'Processing PDF'} />
                    ) : (
                      <span className={upload.status === 'failed' ? 'font-bold text-rose-700' : 'text-module-muted'}>
                        {uploadStatus[upload.status]}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(upload)}
                      disabled={Boolean(deleting) || retrying === upload.uploadId}
                      aria-label={`Delete ${upload.filename}`}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <Trash2 aria-hidden="true" size={15} />
                      {deleting === upload.uploadId ? 'Deleting …' : upload.status === 'deleting' ? 'Retry deletion' : 'Delete'}
                    </button>
                  </div>
                </div>
                {upload.status === 'failed' && (
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-rose-700">{upload.error}</p>
                    <button type="button" disabled={retrying === upload.uploadId || deleting === upload.uploadId} onClick={() => onRetry(upload.uploadId)}
                      className="font-bold text-module underline disabled:opacity-50">Retry processing</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {byChapter.size > 0 && (
        <details className="mt-5 rounded-3xl border border-module-line bg-module-panel p-5 text-sm">
          <summary className="cursor-pointer font-extrabold text-module-ink">Score history</summary>
          <div className="mt-2 divide-y divide-module-line">
            {[...byChapter].map(([id, history]) => {
              const [latest] = history;
              const best = history.reduce((high, attempt) =>
                attempt.earned * high.possible > high.earned * attempt.possible ? attempt : high);
              return (
                <section key={id} className="py-3">
                  <h3 className="font-bold">{titles.get(id) ?? latest.unitId}</h3>
                  <p className="text-module-muted">Latest {latest.earned}/{latest.possible} · Best {best.earned}/{best.possible}</p>
                  <ul className="mt-1">
                    {history.map((attempt) => (
                      <li key={attempt.attemptId} className="flex justify-between gap-2 py-1">
                        <time dateTime={attempt.completedAt}>{scoreDate.format(new Date(attempt.completedAt))}</time>
                        <span>{attempt.earned}/{attempt.possible}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </details>
      )}
    </>
  );
}
