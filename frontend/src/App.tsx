import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, Trash2, X } from 'lucide-react';
import {
  type Confidence,
  type HlrUpdateResult,
  type Question,
  updateTopicHlr,
} from './lib/hlr';
import { AceBuddy, type BuddyMood } from './components/AceBuddy';
import { CourseProgress } from './components/CourseProgress';
import { StreakCelebration } from './components/StreakCelebration';
import { LearningPath } from './components/LearningPath';
import { RenderedStudyText } from './components/RenderedStudyText';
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
import { createModule, demoModuleId, getRecommendedChapter, markCourseRecent, moduleHref, readModuleId, readModuleRoute, readRecentCourses, saveRecentCourses, type StudyModule, type StudyTopic } from './lib/modules';
import {
  api, ApiError, coursePath, errorMessage, isPending, post, unitPath,
  type Account, type AnswerFeedback, type Attempt, type Course, type CourseDetail, type Unit, type Upload,
} from './lib/studyApi';

const SpaceQuest = lazy(() => import('./components/space/SpaceQuest'));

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
    <div data-theme="iris" className="universe-page min-h-screen text-module-ink">
      <div className="universe-meteors" aria-hidden="true" />
      <AppHeader inModule={false} />
      {session.status === 'anonymous' && <SignIn onAccount={(account) => setSession({ status: 'signed-in', account })} />}
      {session.status === 'loading' && <p role="status" className="mx-auto max-w-md px-5 py-12">Opening ACE …</p>}
      {session.status === 'error' && (
        <main className="mx-auto max-w-md px-5 py-12">
          <p role="alert" className="text-danger">{session.message}</p>
          <button type="button" className="mt-3 text-sm font-bold text-module-strong underline" onClick={() => setRetry(retry + 1)}>Try again</button>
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

  const [{ moduleId, space, spaceChapter }, setModuleRoute] = useState(readModuleRoute);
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
      const route = readModuleRoute();
      setModuleRoute(route);
      setRecentCourses((current) => markCourseRecent(current, route.moduleId));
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

  if (space && moduleId) {
    const exitHref = moduleHref(moduleId);
    const loading = <p role="status" className="mx-auto max-w-5xl px-5 py-7">Opening space …</p>;
    const topic = spaceChapter
      ? activeModule?.topics.find(({ uploadId, unitId }) => `${encodeURIComponent(uploadId)}/${encodeURIComponent(unitId)}` === spaceChapter)
      : activeModule?.topics.find(({ uploadId }) => uploadId === 'demo') ?? activeModule?.topics[0];
    if (activeDetail && topic) {
      const path = `${unitPath(moduleId, topic.uploadId, topic.unitId)}/space`;
      return (
        <Suspense fallback={loading}>
          <SpaceQuest key={path} path={path} chapterTitle={topic.chapterTitle} exitHref={exitHref}
            onReview={(attempt) => scoreSaved(moduleId, attempt)} />
        </Suspense>
      );
    }
    if (!courseError && !activeDetail) return loading;
    return (
      <main className="mx-auto max-w-5xl px-5 py-7">
        <p role="alert">{courseError || 'This chapter is unavailable. Choose a planet on the learning path.'}</p>
        <a className="mt-3 inline-block underline" href={exitHref}>Back to learning path</a>
      </main>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme={activeModule?.color ?? 'iris'} className="universe-page min-h-screen text-module-ink antialiased selection:bg-module-soft">
        <div className="universe-meteors" aria-hidden="true" />
        <AppHeader
          inModule={Boolean(moduleId)}
          quizActive={quizActive}
          streak={streak}
          username={account.username}
          onUpload={(activeModule || (!moduleId && courses)) ? () => setUploadOpen(true) : undefined}
          onRename={activeModule ? () => openRename(activeModule) : undefined}
          onSignOut={() => void signOut()}
        />
        {deletingCourseId && <p role="status" className="mx-auto max-w-5xl px-5 pt-4 text-sm font-semibold text-module-muted">Deleting course …</p>}
        {actionError && <p role="alert" className="mx-auto max-w-5xl px-5 pt-4 text-sm font-semibold text-danger">{actionError}</p>}
        {moduleId ? (
          <>
            {courseError && (
              <div className="mx-auto max-w-7xl px-5 pt-4 text-sm">
                <p role="alert" className="text-danger">{courseError}</p>
                <button type="button" className="mt-2 font-bold text-module-strong underline" onClick={() => setRefreshDetails((value) => value + 1)}>Refresh course</button>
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
            <p role="alert" className="text-danger">{listError}</p>
            <button type="button" className="mt-3 text-sm font-bold text-module-strong underline" onClick={() => setReloadLibrary(reloadLibrary + 1)}>Retry course list</button>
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
  pendingRetries: Set<string>;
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
  const submission = useRef<{ id: string; answer: string; confidence: Confidence; correctToday: number; refillBonusOnCorrect: boolean } | null>(null);

  useEffect(() => () => requestRef.current?.abort(), []);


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
        pendingRetries: new Set(),
        path,
        sessionId: crypto.randomUUID(),
      });
      celebrationForSession.current = null;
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

  async function handleSubmitAnswer(skipped = false) {
    if (!lesson || !currentQuestion || lastResult || pending) return;
    const freeText = currentQuestion.options.length === 0;
    const answer = skipped ? '' : freeText ? writtenAnswer.trim() : selectedOption === null ? '' : String(selectedOption);
    if (skipped ? !freeText : !answer) return;
    const schedulingConfidence = skipped ? 'guess' : confidence ?? 'unsure';
    if (submission.current?.answer !== answer || submission.current.confidence !== schedulingConfidence) {
      const correctToday = getChapterDailyProgress(studyModule.attempts, studyNow()).get(lesson.topic.chapterId) ?? 0;
      const lastInQueue = questionIndex + 1 === lesson.topic.questions.length;
      const closesPass = !lesson.solved.has(currentQuestion.id) && lesson.solved.size + 1 === lesson.bank.length;
      submission.current = {
        id: crypto.randomUUID(), answer, confidence: schedulingConfidence,
        correctToday,
        refillBonusOnCorrect: lastInQueue && questionIndex + 1 < CHAPTER_DAILY_GOAL && closesPass,
      };
    }
    const submitted = submission.current;
    const lastInQueue = questionIndex + 1 === lesson.topic.questions.length;
    const bonusRound = submitted.correctToday >= CHAPTER_DAILY_GOAL;
    setPending(true);
    setSaveError('');
    try {
      const feedback = await api<AnswerFeedback>(`${lesson.path}/check`, post({
        questionId: currentQuestion.id,
        answer,
        skipped,
        review: {
          reviewId: submitted.id,
          sessionId: lesson.sessionId,
          confidence: schedulingConfidence,
          sessionComplete: bonusRound && lastInQueue && !submitted.refillBonusOnCorrect,
          completeIfCorrect: submitted.correctToday === CHAPTER_DAILY_GOAL - 1,
          completeIfIncorrect: bonusRound && submitted.refillBonusOnCorrect,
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
      const pendingRetries = new Set(lesson.pendingRetries);
      if (feedback.correct) {
        pendingRetries.delete(currentQuestion.id);
        solved.add(currentQuestion.id);
        if (solved.size === lesson.bank.length) solved.clear();
      } else {
        pendingRetries.add(currentQuestion.id);
      }
      let questions = lesson.topic.questions;
      if (saved.sessionComplete) {
        questions = questions.slice(0, questionIndex + 1);
      } else if (lastInQueue) {
        const remaining = bonusRound
          ? CHAPTER_DAILY_GOAL - questionIndex - 1
          : CHAPTER_DAILY_GOAL - submitted.correctToday - Number(feedback.correct);
        const retries = bonusRound ? [] : lesson.bank.filter(({ id }) => pendingRetries.has(id));
        const next = availableQuestions(retries.length ? retries : lesson.bank, cards, answeredAt, lesson.topic.subtopicProgress, solved, remaining);
        if (next.length > 1 && next[0].id === currentQuestion.id) {
          [next[0], next[1]] = [next[1], next[0]];
        }
        questions = [...questions, ...next];
      }
      setLesson({ ...lesson, solved, pendingRetries, topic: { ...lesson.topic, ...result.updatedTopic, cards, questions } });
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
  const bonusRound = lesson?.goalAlreadyMetOnDay === localCalendarDay(now);
  const progress = activeTopic && !bonusRound
    ? (chapterDailyProgress.get(activeTopic.chapterId) ?? 0) / CHAPTER_DAILY_GOAL
    : (questionIndex + (lastResult ? 1 : 0)) / totalQuestions;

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
            bonusRound={bonusRound}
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
                Exit
              </button>
            </div>
            <div className="relative h-3.5 overflow-hidden rounded-sm bg-module-soft">
              <motion.div
                className="absolute inset-y-0 left-0 rounded-sm bg-module"
                initial={false}
                animate={{ width: `${Math.max(progress * 100, 4)}%` }}
                transition={{ type: 'spring', stiffness: 160, damping: 22 }}
              >
                <div className="absolute inset-x-2 top-1 h-1 rounded-sm bg-white/40" />
              </motion.div>
            </div>

            {/* Frage-Karte gleitet bei jeder neuen Frage rein */}
            <AnimatePresence mode="wait">
              <motion.div
                key={questionIndex}
                initial={{ opacity: 0, x: 48 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -48 }}
                transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                className="rounded-3xl border border-module-line bg-module-panel p-6 shadow-sm sm:p-7"
              >
                <h2 ref={questionHeading} tabIndex={-1} className="scroll-mt-24 text-xl font-bold leading-snug text-module-ink">
                  <RenderedStudyText text={currentQuestion.prompt} inline />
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
                      'border-module-line border-b-3 bg-module-panel hover:border-module hover:bg-module-soft text-module-ink';
                    if (lastResult) {
                      if (isCorrectOpt) cardStyle = 'border-module border-b-3 bg-module-soft text-module-ink';
                      else if (isSelected) cardStyle = 'border-rose-400 border-b-3 bg-danger-surface text-danger';
                      else cardStyle = 'border-module-line bg-module-page text-module-muted';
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
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-module-strong/10 font-mono text-xs font-bold">
                            {String.fromCharCode(65 + idx)}
                          </span>
                          <RenderedStudyText text={opt} inline />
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
                      className="w-full rounded-2xl border border-module-line bg-module-page p-3 text-sm"
                    />
                  </div>
                )}

                {!lastResult && (
                  <div className="mt-6 border-t border-module-line pt-5">
                    <div className="mb-2.5 text-sm font-bold text-module-muted">How confident are you? <span className="font-medium">(optional)</span></div>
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
                              : 'border-module-line bg-module-page text-module-ink hover:bg-module-soft'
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
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-module-strong bg-module py-3.5 text-sm font-bold text-white transition hover:bg-module-hover active:translate-y-0.5 active:border-b-0 disabled:cursor-not-allowed disabled:border-module-line disabled:bg-module-soft disabled:text-module-muted"
                    >
                      {pending ? (currentQuestion.options.length ? 'Checking …' : 'Reviewing your answer …') : 'Check answer'}
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    {!currentQuestion.options.length && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => void handleSubmitAnswer(true)}
                        className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center rounded-xl border border-b-2 border-module-strong bg-module-soft px-5 py-2 text-sm font-extrabold text-module-ink transition-colors hover:bg-module-hover hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-module-strong disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        I don’t know
                      </button>
                    )}
                    {saveError && <p role="alert" className="mt-3 text-sm font-semibold text-danger">{saveError}</p>}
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
            <header className="course-flight-header grid items-center gap-5 px-5 py-6 sm:px-8 sm:py-8 md:grid-cols-[1fr_minmax(16rem,0.8fr)] md:gap-8">
              <div className="min-w-0">
                <p className="course-flight-name flex items-center gap-2 break-words text-sm font-bold text-module-strong">{courseTitle}</p>
                <h1 id="path-title" className="retro-title mt-2 text-4xl font-black tracking-tight text-module-ink sm:text-5xl">Your learning path</h1>
                <div className="mt-6 max-w-sm"><CourseProgress course={studyModule} /></div>
              </div>
              <div className="border-t border-module-strong/20 pt-3 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                <AceBuddy {...dashboardBuddy} playful embedded />
              </div>
            </header>

            {processing && (
              <div role="status" className="mt-5 rounded-3xl border border-ace/30 bg-ace-soft/60 p-5 text-ace-strong">
                <ProcessingIndicator label="Building your learning path" />
                <p className="mt-2 text-sm">
                  ACE is turning your PDF into practice chapters. They’ll appear here automatically when they’re ready.
                </p>
              </div>
            )}

            {(topics.length > 0 || !processing) && (
              <div className="path-backdrop mt-5 px-4 pt-10 sm:px-8">
                {loadingLesson && <p role="status" className="mb-4 text-sm">Loading chapter …</p>}
                {lessonError && <p role="alert" className="mb-4 text-sm text-rose-200">{lessonError}</p>}
                {topics.length > 0 ? (
                  <LearningPath courseId={studyModule.id} topics={topics} recommendedChapterId={recommendedTopic?.chapterId}
                    dailyProgress={chapterDailyProgress}
                    onStart={(chapterId) => void startSession(chapterId)} />
                ) : <p className="pb-10 text-sm text-slate-200">Upload a PDF to create chapters for this course.</p>}
              </div>
            )}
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
            <ChevronDown aria-hidden="true" size={16} className="shrink-0 -rotate-90 text-module-strong group-open:rotate-0 motion-safe:transition-transform" />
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
                        <span className={upload.status === 'failed' ? 'font-bold text-danger' : 'text-module-muted'}>
                          {uploadStatus[upload.status]}
                        </span>
                      )}
                    </span>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {upload.status === 'failed' && (
                      <>
                        {upload.error && <p className="mr-auto text-danger">{upload.error}</p>}
                        <button
                          type="button"
                          disabled={retrying === upload.uploadId || deleting === upload.uploadId}
                          onClick={() => onRetry(upload.uploadId)}
                          className="rounded-lg px-2 py-1.5 font-bold text-module-strong hover:underline disabled:opacity-50"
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
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1.5 font-bold text-danger hover:bg-danger-surface disabled:opacity-50"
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
