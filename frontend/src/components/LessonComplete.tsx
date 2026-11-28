import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import { StreakIcon } from './AppHeader';
import { AceBuddy } from './AceBuddy';
import { dailyBuddyMessage } from '../lib/buddyMessages';
import { AnimatedNumber } from './AnimatedNumber';
import { Confetti } from './Confetti';

interface LessonCompleteProps {
  topicTitle: string;
  correct: number;
  total: number;
  streak: number;
  chapterGoalMet: boolean;
  bonusRound: boolean;
  streakIncreased: boolean;
  onDone: () => void;
}

export function LessonComplete({ topicTitle, correct, total, streak, chapterGoalMet, bonusRound, streakIncreased, onDone }: LessonCompleteProps) {
  const perfect = correct === total;
  const title = bonusRound
    ? 'Bonus round complete!'
    : chapterGoalMet ? '100% · Daily goal complete!' : perfect ? 'Perfect round!' : 'Round complete!';
  const message = bonusRound
    ? dailyBuddyMessage('bonusRound')
    : chapterGoalMet
      ? dailyBuddyMessage(streakIncreased ? 'chapterGoal' : 'anotherChapterGoal')
      : perfect
        ? `You got every question right in “${topicTitle}”!`
        : correct > 0
          ? `Well done on “${topicTitle}”! We’ll review the tricky parts next time.`
          : `“${topicTitle}” was tough today. You can try this chapter again anytime.`;

  return (
    <motion.div
      key="complete"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0 }}
      className="mx-auto flex max-w-md flex-col items-center gap-6 py-10 text-center"
    >
      {(chapterGoalMet || perfect) && !streakIncreased && <Confetti count={70} originY="28%" />}
      {!chapterGoalMet && !perfect && correct > 0 && <Confetti count={30} originY="28%" />}

      <motion.h1
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="text-3xl font-black tracking-tight text-module-ink"
      >
        {title}
      </motion.h1>

      <div className="w-full text-left">
        <AceBuddy mood={chapterGoalMet || perfect ? 'happy' : correct > 0 ? 'idle' : 'sleepy'} message={message} />
      </div>

      {streakIncreased && (
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.35 }}
          className="w-full rounded-2xl border border-module-line bg-module-panel p-3.5 text-module-ink"
        >
          <div className="mb-1 flex items-center justify-center gap-1.5 text-xs font-semibold">
            <StreakIcon />
            Streak increased
          </div>
          <div className="font-mono text-2xl font-black"><AnimatedNumber value={streak} /></div>
        </motion.div>
      )}

      <motion.button
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.9 }}
        onClick={onDone}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-module-strong bg-module py-3.5 text-sm font-bold text-white transition hover:bg-module-hover active:translate-y-0.5 active:border-b-0"
      >
        Back to learning path
        <ArrowRight className="h-4 w-4" />
      </motion.button>
    </motion.div>
  );
}
