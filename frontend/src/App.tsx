import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowRight, Target } from 'lucide-react';
import {
  type Confidence,
  type CourseData,
  type HlrUpdateResult,
  getExamReadiness,
  getRecallProbability,
  isReviewDue,
  updateTopicHlr,
} from './lib/hlr';
import { AceBuddy, type BuddyMood } from './components/AceBuddy';
import { AnimatedNumber } from './components/AnimatedNumber';
import { Confetti } from './components/Confetti';
import { LearningPath } from './components/LearningPath';
import { FeedbackSheet } from './components/FeedbackSheet';
import { LessonComplete } from './components/LessonComplete';
import { UploadModal } from './components/UploadModal';

import { AppHeader, StreakIcon } from './components/AppHeader';
import { ModuleLibrary } from './components/ModuleLibrary';
import { createDemoModule, demoModuleId, moduleColors, moduleHref, readModuleId, readModules, saveModules, type StudyModule } from './lib/modules';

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

export default function App() {
  const [modules, setModules] = useState(readModules);
  const [moduleId, setModuleId] = useState(readModuleId);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [demoVersion, setDemoVersion] = useState(0);
  const activeModule = modules.find((module) => module.id === moduleId);

  useEffect(() => {
    function handleNavigation() {
      setModuleId(readModuleId());
      window.scrollTo(0, 0);
    }

    window.addEventListener('hashchange', handleNavigation);
    return () => window.removeEventListener('hashchange', handleNavigation);
  }, []);

  useEffect(() => saveModules(modules), [modules]);

  function addModule(course: CourseData) {
    const id = crypto.randomUUID();
    setModules((existing) => [
      ...existing,
      { ...course, id, color: moduleColors[existing.length % moduleColors.length], xp: 0, streak: 0 },
    ]);
    window.location.hash = moduleHref(id);
  }

  function resetDemo() {
    setModules((existing) => existing.map((module) => module.id === demoModuleId ? createDemoModule() : module));
    setDemoVersion((version) => version + 1);
    window.scrollTo(0, 0);
  }

  function updateModule(id: string, update: (module: StudyModule) => StudyModule) {
    setModules((existing) => existing.map((module) => module.id === id ? update(module) : module));
  }

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme={activeModule?.color ?? 'iris'} className="min-h-screen bg-module-page text-module-ink antialiased selection:bg-module-soft">
        <AppHeader
          inModule={Boolean(activeModule)}
          streak={activeModule?.streak ?? Math.max(0, ...modules.map((module) => module.streak))}
          xp={activeModule?.xp ?? modules.reduce((total, module) => total + module.xp, 0)}
          onUpload={() => setUploadOpen(true)}
          onReset={activeModule?.id === demoModuleId ? resetDemo : undefined}
        />
        {activeModule ? (
          <StudyPage
            key={`${activeModule.id}:${demoVersion}`}
            studyModule={activeModule}
            onUpdate={(update) => updateModule(activeModule.id, update)}
          />
        ) : (
          <main className="mx-auto max-w-7xl px-5 py-7">
            <ModuleLibrary modules={modules} />
          </main>
        )}
        <UploadModal open={uploadOpen} onClose={() => setUploadOpen(false)} onCourseLoaded={addModule} />
      </div>
    </MotionConfig>
  );
}

interface StudyPageProps {
  studyModule: StudyModule;
  onUpdate: (update: (module: StudyModule) => StudyModule) => void;
}

function StudyPage({ studyModule, onUpdate }: StudyPageProps) {
  const { courseTitle, topics, streak } = studyModule;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(clock);
  }, []);

  // Quiz-State
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [lastResult, setLastResult] = useState<HlrUpdateResult | null>(null);
  const [lastCorrect, setLastCorrect] = useState(false);
  const [xpGain, setXpGain] = useState(0);
  const [sessionStats, setSessionStats] = useState({ correct: 0, xp: 0 });
  const [sessionDone, setSessionDone] = useState(false);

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

  const activeTopic = topics.find((t) => t.id === activeTopicId) ?? null;

  const recall = Math.round(getRecallProbability(recommendedTopic, now) * 100);
  const dashboardBuddy: { mood: BuddyMood; message: string } = {
    mood: !recommendedTopic.lastPracticed ? 'idle' : recall < 45 ? 'alert' : 'happy',
    message: recommendedTopic.lastPracticed
      ? `Try “${recommendedTopic.title}” next. Your estimated recall is ${recall}%, so a quick review can help.`
      : `Ready to start? Let’s practice “${recommendedTopic.title}”.`,
  };

  function startSession(topicId: string) {
    window.scrollTo(0, 0);
    setActiveTopicId(topicId);
    setQuestionIndex(0);
    setSelectedOption(null);
    setConfidence(null);
    setLastResult(null);
    setSessionStats({ correct: 0, xp: 0 });
    setSessionDone(false);
  }

  function leaveSession() {
    setActiveTopicId(null);
    setSessionDone(false);
    setLastResult(null);
  }

  function handleSubmitAnswer() {
    if (!activeTopic || selectedOption === null || !confidence || lastResult) return;
    const currentQ = activeTopic.questions[questionIndex];
    const isCorrect = selectedOption === currentQ.correctIndex;
    const answeredAt = Date.now();
    const result = updateTopicHlr(activeTopic, isCorrect, confidence, answeredAt);
    setNow(answeredAt);
    const learned = activeTopic.learnedQuestionIds ?? [];
    if (isCorrect && !learned.includes(currentQ.id)) {
      result.updatedTopic.learnedQuestionIds = [...learned, currentQ.id];
    }
    const gain = isCorrect ? (confidence === 'sure' ? 35 : 20) : 5;

    onUpdate((module) => ({
      ...module,
      topics: module.topics.map((topic) => topic.id === activeTopic.id ? result.updatedTopic : topic),
      xp: module.xp + gain,
      streak: module.streak + (isCorrect ? 1 : 0),
    }));
    setLastResult(result);
    setLastCorrect(isCorrect);
    setXpGain(gain);
    setSessionStats((s) => ({ correct: s.correct + (isCorrect ? 1 : 0), xp: s.xp + gain }));
  }

  function handleNextQuestion() {
    if (!activeTopic) return;
    if (questionIndex + 1 < activeTopic.questions.length) {
      setQuestionIndex((i) => i + 1);
      setSelectedOption(null);
      setConfidence(null);
      setLastResult(null);
    } else {
      setLastResult(null);
      setSessionDone(true);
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
            correct={sessionStats.correct}
            total={totalQuestions}
            xp={sessionStats.xp}
            streak={streak}
            onDone={leaveSession}
          />
        ) : activeTopic ? (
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
              <div className="flex items-center gap-1 text-sm font-bold text-streak">
                <StreakIcon />
                {streak}
              </div>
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
                  {Math.round(activeTopic.examWeight * 100)}% exam weight
                </div>

                <h2 className="text-xl font-bold leading-snug text-slate-900">
                  {activeTopic.questions[questionIndex].prompt}
                </h2>

                <motion.div
                  variants={listVariants}
                  initial="hidden"
                  animate="show"
                  className="mt-5 space-y-3"
                >
                  {activeTopic.questions[questionIndex].options.map((opt, idx) => {
                    const isSelected = selectedOption === idx;
                    const isCorrectOpt = idx === activeTopic.questions[questionIndex].correctIndex;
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
                          disabled={Boolean(lastResult)}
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

                {!lastResult && (
                  <div className="mt-6 border-t border-stone-100 pt-5">
                    <div className="mb-2.5 text-sm font-bold text-slate-500">How confident are you?</div>
                    <div className="grid grid-cols-3 gap-2.5">
                      {CONFIDENCE_OPTIONS.map((c) => (
                        <motion.button
                          key={c.key}
                          whileTap={{ scale: 0.95 }}
                          aria-pressed={confidence === c.key}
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
                      disabled={selectedOption === null || !confidence}
                      onClick={handleSubmitAnswer}
                      className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-module-strong bg-module py-3.5 text-sm font-bold text-white transition hover:bg-module-strong active:translate-y-0.5 active:border-b-0 disabled:cursor-not-allowed disabled:border-stone-300 disabled:bg-stone-200 disabled:text-stone-400"
                    >
                      Check answer
                      <ArrowRight className="h-4 w-4" />
                    </button>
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
                <p className="mt-3 text-sm text-module-muted">Choose a lesson to practice, or start with ACE’s recommendation.</p>
              </div>
              <AceBuddy {...dashboardBuddy} />
            </div>

            <div className="mt-5 rounded-[2rem] border border-module-line bg-module-panel">
              <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-5 border-b border-module-line px-5 py-4 sm:px-8">
                <div>
                  <div className="text-xs font-bold text-module">Estimated exam readiness</div>
                  <div className="text-2xl font-black text-module-ink">
                    <AnimatedNumber value={Math.round(examReadiness * 100)} suffix="%" />
                  </div>
                </div>
              </div>
              <div className="path-backdrop px-4 pt-10 sm:px-8">
                <LearningPath topics={topics} recommendedId={recommendedTopic.id} now={now} onStart={startSession} />
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </main>

    {/* Feedback-Panel & Konfetti liegen außerhalb der animierten Container, damit position: fixed sauber greift */}
    <AnimatePresence>
      {activeTopic && !sessionDone && lastResult && (
        <FeedbackSheet
          key={`sheet-${questionIndex}`}
          result={lastResult}
          isCorrect={lastCorrect}
          xpGain={xpGain}
          explanation={activeTopic.questions[questionIndex].explanation}
          isLast={questionIndex + 1 >= activeTopic.questions.length}
          onNext={handleNextQuestion}
        />
      )}
    </AnimatePresence>
    {activeTopic && !sessionDone && lastResult?.diagnosis === 'mastered' && (
      <Confetti key={`confetti-${activeTopicId}-${questionIndex}`} count={26} originY="62%" />
    )}

    </>
  );
}
