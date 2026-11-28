import { motion } from 'framer-motion';
import { ArrowRight, Sparkles, Target } from 'lucide-react';
import { StreakIcon } from './AppHeader';
import { AceBuddy } from './AceBuddy';
import { AnimatedNumber } from './AnimatedNumber';
import { Confetti } from './Confetti';

interface LessonCompleteProps {
  topicTitle: string;
  correct: number;
  total: number;
  xp: number;
  streak: number;
  onDone: () => void;
}

export function LessonComplete({ topicTitle, correct, total, xp, streak, onDone }: LessonCompleteProps) {
  const perfect = correct === total;
  const message = perfect
    ? `You got every question right in “${topicTitle}”!`
    : correct > 0
    ? `Well done on “${topicTitle}”! We’ll review the tricky parts next time.`
    : `“${topicTitle}” was tough today. You can try this lesson again anytime.`;

  const stats = [
    {
      label: 'XP earned',
      node: <AnimatedNumber value={xp} />,
      icon: <Sparkles className="h-4 w-4 text-module" />,
      tile: 'bg-module-soft text-module-strong',
    },
    {
      label: 'Correct',
      node: (
        <>
          <AnimatedNumber value={correct} />/{total}
        </>
      ),
      icon: <Target className="h-4 w-4 text-module" />,
      tile: 'bg-module-soft text-module-strong',
    },
    {
      label: 'Streak',
      node: <AnimatedNumber value={streak} />,
      icon: <StreakIcon />,
      tile: 'bg-streak-soft text-streak',
    },
  ];

  return (
    <motion.div
      key="complete"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      className="mx-auto flex max-w-md flex-col items-center gap-6 py-10 text-center"
    >
      {perfect && <Confetti count={70} originY="28%" />}
      {!perfect && correct > 0 && <Confetti count={30} originY="28%" />}

      <motion.h1
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="text-3xl font-black tracking-tight text-slate-900"
      >
        {perfect ? 'Perfect lesson!' : 'Lesson complete!'}
      </motion.h1>

      <div className="w-full text-left">
        <AceBuddy mood={perfect ? 'happy' : correct > 0 ? 'idle' : 'sleepy'} message={message} />
      </div>

      <div className="grid w-full grid-cols-3 gap-3">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 18, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.35 + i * 0.12 }}
            className={`rounded-2xl p-3.5 ${s.tile}`}
          >
            <div className="mb-1 flex items-center justify-center gap-1.5 text-xs font-semibold">
              {s.icon}
              {s.label}
            </div>
            <div className="font-mono text-2xl font-black">{s.node}</div>
          </motion.div>
        ))}
      </div>

      <motion.button
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.9 }}
        onClick={onDone}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-module-strong bg-module py-3.5 text-sm font-bold text-white transition hover:bg-module-strong active:translate-y-0.5 active:border-b-0"
      >
        Back to learning path
        <ArrowRight className="h-4 w-4" />
      </motion.button>
    </motion.div>
  );
}
