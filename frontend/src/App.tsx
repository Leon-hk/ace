import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, Trash2, X } from 'lucide-react';
import {
  type Confidence,
  type HlrUpdateResult,
  type Question,
  updateTopicHlr,
} from './lib/hlr';
import { AceBuddy, type BuddyMood } from './components/AceBuddy';
import { AnimatedNumber } from './components/AnimatedNumber';
import { StreakCelebration } from './components/StreakCelebration';
import { LearningPath } from './components/LearningPath';
import { StudySummaryPanel } from './components/StudySummaryPanel';
import { FeedbackSheet, feedbackHeight } from './components/FeedbackSheet';
import { LessonComplete } from './components/LessonComplete';
import { UploadModal } from './components/UploadModal';

import { AppHeader } from './components/AppHeader';
import { ModuleLibrary } from './components/ModuleLibrary';
import { DeleteConfirmationDialog } from './components/DeleteConfirmationDialog';
import { RenameModuleDialog } from './components/RenameModuleDialog';
import { ProcessingIndicator } from './components/ProcessingIndicator';
import { availableQuestions, scheduleReview, solvedInCurrentPass } from './lib/cardScheduling';
import { studyNow, useStudyClock } from './lib/studyClock';
import { CHAPTER_DAILY_GOAL, getChapterDailyProgress, getDailyStreak, localCalendarDay, type DailyStreak } from './lib/streak';
import { SignIn } from './components/SignIn';
import { createModule, demoModuleId, getModuleRecall, getRecommendedChapter, markCourseRecent, moduleHref, readModuleId, readRecentCourses, saveRecentCourses, type StudyModule, type StudyTopic } from './lib/modules';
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
  const [streakNow, setStreakNow] = useStudyClock(30_000);
  const streak = useMemo(() => getDailyStreak(Object.values(details), streakNow), [details, streakNow]);

  const [moduleId, setModuleId] = useState(readModuleId);
  const [quizActive, setQuizActive] = useState(false);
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
  const [pendingCourseDeletion, setPendingCourseDeletion] = useState<Course | null>(null);
  const [deletingCourseId, setDeletingCourseId] = useState<string | null>(null);
  const removedCourseIds = useRef(new Set<string>());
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
    let timer: number | undefined;
    function refreshOnReturn() {
      if (document.visibilityState !== 'visible') return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setRefreshDetails((value) => value + 1), 120);
    }

    window.addEventListener('focus', refreshOnReturn);
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshOnReturn);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, []);

  useEffect(() => {
    const request = new AbortController();
    api<Course[]>('/courses', { signal: request.signal })
      .then((entries) => {
        if (request.signal.aborted) return;
        setCourses(entries.filter((entry) => !removedCourseIds.current.has(entry.courseId)));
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
        if (request.signal.aborted || removedCourseIds.current.has(id)) return;
        syncCourseDetail(detail);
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

  function syncCourseDetail(detail: CourseDetail) {
    if (removedCourseIds.current.has(detail.courseId)) return;
    setDetails((current) => {
      const attempts = new Map(current[detail.courseId]?.attempts.map((attempt) => [attempt.attemptId, attempt]));
      for (const attempt of detail.attempts) attempts.set(attempt.attemptId, attempt);
      const ordered = [...attempts.values()].sort((a, b) => b.completedAt.localeCompare(a.completedAt));
      return { ...current, [detail.courseId]: { ...detail, attempts: ordered } };
    });
  }

  function openRename(module: StudyModule) {
    if (deletingCourseId === module.id) return;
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

  async function deleteCourse(course: Course) {
    if (deletingCourseId) return;
    const id = course.courseId;
    setDeletingCourseId(id);
    setActionError('');
    try {
      await api<void>(coursePath(id), { method: 'DELETE' });
      removedCourseIds.current.add(id);
      setCourses((current) => current?.filter((entry) => entry.courseId !== id) ?? null);
      setDetails((current) => {
        const updated = { ...current };
        delete updated[id];
        return updated;
      });
      setRecentCourses((current) => current.filter((entry) => entry !== id));
      if (readModuleId() === id) window.location.hash = '#/';
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setDeletingCourseId(null);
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
    const now = studyNow();
    const detail = details[courseId];
    if (!detail) return null;
    const updated = {
      ...detail, attempts: [attempt, ...detail.attempts.filter((item) => item.attemptId !== attempt.attemptId)],
    };
    const before = getDailyStreak(Object.values(details), now);
    const after = getDailyStreak(Object.values({ ...details, [courseId]: updated }), now);
    setStreakNow(now);
    setDetails((current) => {
      const existing = current[courseId];
      if (!existing) return current;
      const attempts = [attempt, ...existing.attempts.filter((item) => item.attemptId !== attempt.attemptId)];
      return { ...current, [courseId]: { ...existing, attempts } };
    });
    return !before.practicedToday && after.practicedToday ? after.days : null;
  }

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme={activeModule?.color ?? 'iris'} className="min-h-screen bg-module-page text-module-ink antialiased selection:bg-module-soft">
        <AppHeader
          inModule={Boolean(moduleId)}
          quizActive={quizActive}
          streak={streak}
          username={account.username}
          onUpload={(activeModule || (!moduleId && courses)) ? () => setUploadOpen(true) : undefined}
          onRename={activeModule ? () => openRename(activeModule) : undefined}
          onSignOut={() => void signOut()}
        />
        {deletingCourseId && <p role="status" className="mx-auto max-w-5xl px-5 pt-4 text-sm font-semibold text-module-muted">Deleting module …</p>}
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
                onQuizActive={setQuizActive}
                streak={streak}
                retrying={retrying}
                deleting={deleting}
                onDelete={(upload) => setPendingDeletion({ courseId: activeModule.id, upload })}
                onRetry={(uploadId) => void retryUpload(activeModule.id, uploadId)}
                onSynced={syncCourseDetail}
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
            <ModuleLibrary modules={modules} username={account.username} onCreateModule={() => setUploadOpen(true)} onRenameModule={openRename} />
          </main>
        )}
        {pendingDeletion && (
          <DeleteConfirmationDialog
            title="Delete this PDF?"
            description={<><strong className="text-module-ink">{pendingDeletion.upload.filename}</strong> and its chapters and progress will be removed from this course.</>}
            confirmLabel="Delete PDF"
            onClose={() => setPendingDeletion(null)}
            onConfirm={() => void deleteUpload(pendingDeletion.courseId, pendingDeletion.upload)}
          />
        )}
        {pendingCourseDeletion && (
          <DeleteConfirmationDialog
            title="Delete this course?"
            description={<>This permanently deletes <strong className="text-module-ink">{pendingCourseDeletion.title}</strong>, its PDFs, chapters, and saved scores.</>}
            confirmLabel="Delete"
            onClose={() => setPendingCourseDeletion(null)}
            onConfirm={() => void deleteCourse(pendingCourseDeletion)}
          />
        )}
        {renamingCourse && (
          <RenameModuleDialog
            course={renamingCourse}
            onClose={() => setRenamingCourse(null)}
            onRenamed={courseRenamed}
            onDelete={renamingCourse.courseId === demoModuleId ? undefined : () => {
              setPendingCourseDeletion(renamingCourse);
              setRenamingCourse(null);
            }}
          />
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
  onQuizActive: (active: boolean) => void;
  retrying: string;
  deleting: string;
  onDelete: (upload: Upload) => void;
  onRetry: (uploadId: string) => void;
  streak: DailyStreak;
  onSynced: (detail: CourseDetail) => void;
  onSaved: (attempt: Attempt) => number | null;
}

type Lesson = {
  topic: StudyTopic;
  bank: Question[];
  goalAlreadyMetOnDay: number | null;
  solved: Set<string>;
  summary: string;
  path: string;
  sessionId: string;
};

function StudyPage({ studyModule, onQuizActive, streak, retrying, deleting, onDelete, onRetry, onSynced, onSaved }: StudyPageProps) {
  const { courseTitle, topics } = studyModule;
  const processing = studyModule.uploads.some(isPending);
  const [now, setNow] = useStudyClock(5_000);

  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [lessonError, setLessonError] = useState('');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [writtenAnswer, setWrittenAnswer] = useState('');
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [lastResult, setLastResult] = useState<HlrUpdateResult | null>(null);
  const [feedbackSize, setFeedbackSize] = useState(36);
  const questionHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (lastResult) questionHeading.current?.scrollIntoView({ block: 'start' });
  }, [lastResult]);
  const [lastFeedback, setLastFeedback] = useState<AnswerFeedback | null>(null);
  const [sessionCorrect, setSessionCorrect] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [quizBuddyHidden, setQuizBuddyHidden] = useState(false);
  const quizActive = lesson !== null && !sessionDone;

  useEffect(() => {
    onQuizActive(quizActive);
    return () => onQuizActive(false);
  }, [onQuizActive, quizActive]);
  const [celebratedStreak, setCelebratedStreak] = useState<number | null>(null);

  const [pending, setPending] = useState(false);
  const [saveError, setSaveError] = useState('');
  const requestRef = useRef<AbortController | null>(null);
  const celebrationForSession = useRef<number | null>(null);
  const submission = useRef<{ id: string; answer: string; confidence: Confidence; completeIfCorrect: boolean; refillOnCorrect: boolean } | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);

  const examReadiness = useMemo(() => getModuleRecall(studyModule, now), [studyModule, now]);

  const chapterDailyProgress = useMemo(() => getChapterDailyProgress(studyModule.attempts, now), [studyModule.attempts, now]);
  const recommendedTopic = getRecommendedChapter(studyModule, chapterDailyProgress, now);

  const activeTopic = lesson?.topic;
  const currentQuestion = activeTopic?.questions[questionIndex];
  const dashboardBuddy: { mood: BuddyMood; message: string } = recommendedTopic
    ? { mood: 'happy', message: `Want to practice “${recommendedTopic.chapterTitle}” next?` }
    : { mood: 'idle', message: 'Your learning path will appear here when your study material is ready.' };

  function resetQuestion() {
    submission.current = null;
    setSelectedOption(null);
    setWrittenAnswer('');
    setConfidence(null);
    setLastResult(null);
    setLastFeedback(null);
    setSaveError('');
  }

  async function startSession(chapterId: string) {
    if (loadingLesson) return;
    const topic = topics.find((entry) => entry.chapterId === chapterId);
    if (!topic) return;
    setLoadingLesson(true);
    setLessonError('');
    const request = new AbortController();
    requestRef.current = request;
    const path = unitPath(studyModule.id, topic.uploadId, topic.unitId);
    try {
      const [unit, detail] = await Promise.all([
        api<Unit>(path, { signal: request.signal }),
        api<CourseDetail>(coursePath(studyModule.id), { signal: request.signal }),
      ]);
      if (request.signal.aborted) return;
      onSynced(detail);
      const startedAt = studyNow();
      setNow(startedAt);
      const freshModule = createModule(detail, 0, detail);
      const lessons = freshModule.topics.filter((entry) => entry.chapterId === chapterId);
      if (!lessons.length) {
        setLessonError('This chapter is no longer available.');
        return;
      }
      const cards = Object.assign(Object.create(null), ...lessons.map((entry) => entry.cards)) as StudyTopic['cards'];
      const subtopicProgress = new Map(lessons.flatMap((entry) => [...entry.subtopicProgress]));
      const subtopicByQuestion = new Map(lessons.flatMap((entry) => entry.subtopics.flatMap(({ title, questionIds }) =>
        questionIds.map((id) => [id, title] as const))));
      const questions = unit.questions.map((question) => ({
        id: question.id,
        prompt: question.question,
        options: question.options,
        subtopic: question.subtopic ?? subtopicByQuestion.get(question.id) ?? unit.title,
      }));
      if (!questions.length) {
        setLessonError('This chapter has no practice questions yet.');
        return;
      }
      const solved = solvedInCurrentPass(detail.attempts, chapterId, questions, startedAt);
      const queue = availableQuestions(questions, cards, startedAt, subtopicProgress, solved);
      const correctToday = getChapterDailyProgress(detail.attempts, startedAt).get(chapterId) ?? 0;
      setLesson({
        goalAlreadyMetOnDay: correctToday >= CHAPTER_DAILY_GOAL ? localCalendarDay(startedAt) : null,
        topic: { ...lessons[0], cards, subtopicProgress, questions: queue, questionCount: questions.length },
        bank: questions,
        solved,
        summary: typeof unit.summary === 'string' ? unit.summary : '',
        path,
        sessionId: crypto.randomUUID(),
      });
      celebrationForSession.current = null;
      setQuestionIndex(0);
      resetQuestion();
      setSessionCorrect(0);
      setQuizBuddyHidden(false);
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
    if (!lesson || !currentQuestion || lastResult || pending) return;
    const freeText = currentQuestion.options.length === 0;
    const answer = freeText ? writtenAnswer.trim() : selectedOption === null ? '' : String(selectedOption);
    if (!answer) return;
    const schedulingConfidence = confidence ?? 'unsure';
    if (submission.current?.answer !== answer || submission.current.confidence !== schedulingConfidence) {
      const correctToday = getChapterDailyProgress(studyModule.attempts, studyNow()).get(lesson.topic.chapterId) ?? 0;
      const lastInQueue = questionIndex + 1 === lesson.topic.questions.length;
      const closesPass = !lesson.solved.has(currentQuestion.id) && lesson.solved.size + 1 === lesson.bank.length;
      submission.current = {
        id: crypto.randomUUID(), answer, confidence: schedulingConfidence,
        completeIfCorrect: correctToday === CHAPTER_DAILY_GOAL - 1,
        refillOnCorrect: lastInQueue && questionIndex + 1 < CHAPTER_DAILY_GOAL && closesPass,
      };
    }
    const submitted = submission.current;
    setPending(true);
    setSaveError('');
    try {
      const feedback = await api<AnswerFeedback>(`${lesson.path}/check`, post({
        questionId: currentQuestion.id,
        answer,
        review: {
          reviewId: submitted.id,
          sessionId: lesson.sessionId,
          confidence: schedulingConfidence,
          sessionComplete: !submitted.refillOnCorrect && questionIndex + 1 === lesson.topic.questions.length,
          completeIfCorrect: submitted.completeIfCorrect,
          completeIfIncorrect: submitted.refillOnCorrect,
        },
      }));
      const saved = feedback.reviewAttempt;
      if (!saved) throw new ApiError('Your answer was not saved. Please try again.', 503);
      const answeredAt = Date.parse(saved.completedAt);
      const result = updateTopicHlr(lesson.topic, feedback.correct, schedulingConfidence, answeredAt);
      const card = scheduleReview(lesson.topic.cards[currentQuestion.id], feedback.correct, schedulingConfidence, answeredAt);
      celebrationForSession.current = onSaved(saved) ?? celebrationForSession.current;
      setNow(studyNow());
      const cards = { ...lesson.topic.cards, [currentQuestion.id]: card };
      const solved = new Set(lesson.solved);
      if (feedback.correct) {
        solved.add(currentQuestion.id);
        if (solved.size === lesson.bank.length) solved.clear();
      }
      let questions = lesson.topic.questions;
      if (saved.sessionComplete) {
        questions = questions.slice(0, questionIndex + 1);
      } else if (submitted.refillOnCorrect && feedback.correct) {
        const remaining = CHAPTER_DAILY_GOAL - questionIndex - 1;
        const next = availableQuestions(lesson.bank, cards, answeredAt, lesson.topic.subtopicProgress, solved, remaining);
        if (next.length > 1 && next[0].id === currentQuestion.id) {
          [next[0], next[1]] = [next[1], next[0]];
        }
        questions = [...questions, ...next];
      }
      setLesson({ ...lesson, solved, topic: { ...lesson.topic, ...result.updatedTopic, cards, questions } });
      setLastResult(result);
      setLastFeedback(feedback);
      if (feedback.correct) setSessionCorrect((correct) => correct + 1);
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  function handleNextQuestion() {
    if (!lesson || !lastFeedback?.reviewAttempt || pending) return;
    if (questionIndex + 1 < lesson.topic.questions.length) {
      setQuestionIndex((index) => index + 1);
      resetQuestion();
      return;
    }
    if (celebrationForSession.current !== null) setCelebratedStreak(celebrationForSession.current);
    setLastResult(null);
    setSessionDone(true);
  }

  const totalQuestions = activeTopic?.questions.length ?? 1;
  const progress = (questionIndex + (lastResult ? 1 : 0)) / totalQuestions;

  return (
    <>
    <main
      className="mx-auto max-w-7xl px-5 py-7"
      style={lastResult ? { paddingBottom: `calc(${feedbackHeight(feedbackSize)} + 1.75rem)` } : undefined}
    >
      <AnimatePresence mode="wait">
        {activeTopic && sessionDone ? (
          /* ================= LEKTION GESCHAFFT ================= */
          <LessonComplete
            key="complete"
            topicTitle={activeTopic.chapterTitle}
            correct={sessionCorrect}
            total={totalQuestions}
            chapterGoalMet={(chapterDailyProgress.get(activeTopic.chapterId) ?? 0) >= CHAPTER_DAILY_GOAL}
            bonusRound={lesson?.goalAlreadyMetOnDay === localCalendarDay(now)}
            streakIncreased={celebrationForSession.current !== null}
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
            <div className="flex justify-end">
              <button
                type="button"
                onClick={leaveSession}
                disabled={pending}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-module-line bg-module-panel px-3 py-2 text-sm font-bold text-module-muted hover:bg-module-soft hover:text-module-ink disabled:opacity-50"
              >
                <X aria-hidden="true" size={16} />
                Exit quiz
              </button>
            </div>
            <div className="relative h-3.5 overflow-hidden rounded-full bg-module-soft">
              <motion.div
                className="absolute inset-y-0 left-0 rounded-full bg-module"
                initial={false}
                animate={{ width: `${Math.max(progress * 100, 4)}%` }}
                transition={{ type: 'spring', stiffness: 160, damping: 22 }}
              >
                <div className="absolute inset-x-2 top-1 h-1 rounded-full bg-white/40" />
              </motion.div>
            </div>

            {!quizBuddyHidden && (
              <AceBuddy
                onDismiss={() => {
                  setQuizBuddyHidden(true);
                  questionHeading.current?.focus({ preventScroll: true });
                }}              mood={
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
                    ? `Answer the question for “${activeTopic.chapterTitle}”. You can also rate your confidence.`
                    : lastResult.diagnosis === 'critical_gap'
                    ? `You felt sure about that answer. We’ll review this topic sooner.`
                    : lastResult.diagnosis === 'lucky_guess'
                    ? `Good guess! We’ll revisit this soon so it sticks.`
                    : lastResult.diagnosis === 'mastered'
                    ? `Nice work! You can wait a little longer before reviewing this topic.`
                    : `Keep practicing. I’ll recommend reviewing this topic sooner.`
                }
              />
            )}

            {lesson?.summary && <StudySummaryPanel key={lesson.path} text={lesson.summary} />}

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
                <h2 ref={questionHeading} tabIndex={-1} className="scroll-mt-24 text-xl font-bold leading-snug text-slate-900">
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
                      onChange={(event) => setWrittenAnswer(event.target.value)}
                      className="w-full rounded-2xl border border-module-line p-3 text-sm"
                    />
                  </div>
                )}

                {!lastResult && (
                  <div className="mt-6 border-t border-stone-100 pt-5">
                    <div className="mb-2.5 text-sm font-bold text-slate-500">How confident are you? <span className="font-medium">(optional)</span></div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {CONFIDENCE_OPTIONS.map((c) => (
                        <motion.button
                          key={c.key}
                          whileTap={{ scale: 0.95 }}
                          aria-pressed={confidence === c.key}
                            disabled={pending}
                          onClick={() => setConfidence((current) => current === c.key ? null : c.key)}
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
                      disabled={pending || (currentQuestion.options.length ? selectedOption === null : !writtenAnswer.trim())}
                      onClick={() => void handleSubmitAnswer()}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-module-strong bg-module py-3.5 text-sm font-bold text-white transition hover:bg-module-strong active:translate-y-0.5 active:border-b-0 disabled:cursor-not-allowed disabled:border-stone-300 disabled:bg-stone-200 disabled:text-stone-400"
                    >
                      {pending ? (currentQuestion.options.length ? 'Checking …' : 'Reviewing your answer …') : 'Check answer'}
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
                  <p className="mt-3 text-sm text-module-muted">Choose a chapter to practice, or start with ACE’s recommendation.</p>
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

            {(topics.length > 0 || !processing) && <div className="mt-5 rounded-[2rem] border border-module-line bg-module-panel">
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
                {topics.length > 0 ? (
                  <LearningPath topics={topics} recommendedChapterId={recommendedTopic?.chapterId}
                    dailyProgress={chapterDailyProgress}
                    onStart={(chapterId) => void startSession(chapterId)} />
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
          issues={lastFeedback.issues}
          modelAnswer={lastFeedback.correctIndex === null ? lastFeedback.answer : undefined}
          isLast={questionIndex + 1 >= activeTopic.questions.length}
          pending={pending}
          error={saveError}
          size={feedbackSize}
          onResize={setFeedbackSize}
          onNext={handleNextQuestion}
        />
      )}
    </AnimatePresence>
    <AnimatePresence>
      {celebratedStreak !== null && <StreakCelebration key={celebratedStreak} streak={celebratedStreak} onDismiss={() => setCelebratedStreak(null)} />}
    </AnimatePresence>

    </>
  );
}

const uploadStatus = { ready: 'Ready', failed: 'Failed', deleting: 'Removal pending' };

function CourseActivity({ studyModule, retrying, deleting, onDelete, onRetry }: Pick<StudyPageProps, 'studyModule' | 'retrying' | 'deleting' | 'onDelete' | 'onRetry'>) {
  const uploads = studyModule.uploads.filter((upload) => upload.uploadId !== 'demo');
  return (
    <>
      {uploads.length > 0 && (
        <details className="group mt-5 rounded-3xl border border-module-line bg-module-panel">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-3xl p-5 font-extrabold text-module-ink hover:bg-module-soft [&::-webkit-details-marker]:hidden">
            <ChevronDown aria-hidden="true" size={16} className="shrink-0 -rotate-90 text-module group-open:rotate-0 motion-safe:transition-transform" />
            Uploaded material
          </summary>
          <ul className="divide-y divide-module-line px-5 pb-4">
            {uploads.map((upload) => (
              <li key={upload.uploadId} className="py-2 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <span className="min-w-0 break-all font-semibold">{upload.filename}</span>
                      {upload.status === 'queued' || upload.status === 'processing' ? (
                        <ProcessingIndicator label={upload.status === 'queued' ? 'Waiting to process' : 'Processing PDF'} />
                      ) : (
                        <span className={upload.status === 'failed' ? 'font-bold text-rose-700' : 'text-module-muted'}>
                          {uploadStatus[upload.status]}
                        </span>
                      )}
                    </span>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {upload.status === 'failed' && (
                      <>
                        {upload.error && <p className="mr-auto text-rose-700">{upload.error}</p>}
                        <button
                          type="button"
                          disabled={retrying === upload.uploadId || deleting === upload.uploadId}
                          onClick={() => onRetry(upload.uploadId)}
                          className="rounded-lg px-2 py-1.5 font-bold text-module hover:underline disabled:opacity-50"
                        >
                          Retry processing
                        </button>
                      </>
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
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
