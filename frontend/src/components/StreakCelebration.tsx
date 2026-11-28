import { motion, useReducedMotion } from 'framer-motion';
import { AceBuddy } from './AceBuddy';
import { dailyBuddyMessage } from '../lib/buddyMessages';
import { StreakIcon } from './AppHeader';
import { Confetti } from './Confetti';

export function StreakCelebration({ streak, onDismiss }: { streak: number; onDismiss: () => void }) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="pointer-events-none fixed inset-0 z-50 grid place-items-center overflow-hidden bg-module-page/80 p-5"
    >
      <Confetti count={64} originY="56%" />
      <motion.div
        initial={reduceMotion ? false : { scale: 0.88, y: 24 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 17 }}
        className="w-full max-w-xs rounded-[2rem] border border-ace/20 bg-ace-soft p-5 text-ace-strong shadow-xl"
      >
        <div role="status">
          <div className="mb-3 flex items-center justify-center gap-2 text-2xl font-black text-module-ink">
            <span className="flex"><StreakIcon size={34} /></span>
            {streak} {streak === 1 ? 'day' : 'days'} in a row
          </div>
          <AceBuddy mood="happy" message={dailyBuddyMessage('streakExtended')} />
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="pointer-events-auto mt-4 w-full cursor-pointer rounded-xl bg-ace px-4 py-2.5 text-sm font-bold text-white hover:bg-ace-hover"
        >
          Close
        </button>
      </motion.div>
    </motion.div>
  );
}
