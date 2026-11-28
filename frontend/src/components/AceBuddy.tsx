import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

export type BuddyMood = 'idle' | 'happy' | 'alert' | 'sleepy' | 'thinking';

interface AceBuddyProps {
  mood: BuddyMood;
  message: string;
  playful?: boolean;
  onDismiss?: () => void;
}

const eyes: Record<BuddyMood, string> = {
  idle: 'M43 57h.1m24 0h.1',
  happy: 'M39 59q4-7 8 0m16 0q4-7 8 0',
  alert: 'M43 55h.1m24 0h.1',
  sleepy: 'M39 56q4 5 8 0m16 0q4 5 8 0',
  thinking: 'M43 55h.1m24 0h.1',
};

export function AceBuddy({ mood, message, playful = false, onDismiss }: AceBuddyProps) {
  const reduceMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const expression = playful && hovered ? 'happy' : mood;

  return (
    <motion.div
      className="flex items-center gap-3 rounded-3xl border border-teal-900/10 bg-white/90 p-3.5 shadow-sm sm:gap-4"
      onHoverStart={playful ? () => setHovered(true) : undefined}
      onHoverEnd={playful ? () => setHovered(false) : undefined}
    >
      <motion.svg
        width="104"
        height="96"
        viewBox="0 0 110 100"
        className="h-auto w-20 shrink-0 sm:w-26"
        aria-hidden="true"
        animate={reduceMotion ? undefined : hovered
          ? { y: [0, -9, 0], rotate: [0, -7, 4, 0] }
          : { y: [0, mood === 'happy' ? -6 : -3, 0], rotate: 0 }}
        transition={hovered
          ? { duration: 0.55, ease: 'easeInOut' }
          : { y: { duration: 2.8, repeat: Infinity, ease: 'easeInOut' } }}
      >
        <ellipse cx="55" cy="90" rx="31" ry="6" fill="#dcece4" />
        <path d="M27 63C8 59 7 76 23 77l13-4m47-10c19-4 20 13 4 14l-13-4" fill="#29a593" stroke="#195a51" strokeWidth="3" strokeLinejoin="round" />
        <path d="M44 33C31 14 39 7 47 12c9 5 10 14 10 21m0 0C65 10 77 9 81 17c4 10-7 16-17 20" fill="#78d4a1" stroke="#195a51" strokeWidth="3" strokeLinejoin="round" />
        <path d="M24 63c0-21 13-34 31-34s31 13 31 34c0 15-10 23-31 23s-31-8-31-23Z" fill="#66ceb6" stroke="#195a51" strokeWidth="3" />
        <path d="M34 65c0-11 9-19 21-19s21 8 21 19c0 10-8 16-21 16s-21-6-21-16Z" fill="#f4f9e8" />
        <path d="M31 79c-7 5-5 12 3 12 5 0 9-2 12-5m18 0c3 3 7 5 12 5 8 0 10-7 3-12" fill="#ffbe88" stroke="#195a51" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M37 46c2-4 6-7 11-8" fill="none" stroke="#bbf1d8" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="35" cy="66" rx="5" ry="3" fill="#f5a7a0" />
        <ellipse cx="75" cy="66" rx="5" ry="3" fill="#f5a7a0" />
        <path d={eyes[expression]} fill="none" stroke="#193831" strokeWidth={expression === 'happy' || expression === 'sleepy' ? 2.7 : 6} strokeLinecap="round" />
        {expression === 'alert' ? (
          <ellipse cx="55" cy="67" rx="3.5" ry="4" fill="#193831" />
        ) : (
          <path d={expression === 'sleepy' ? 'M52 67h6' : 'M50 65q5 8 10 0'} fill="none" stroke="#193831" strokeWidth="2.5" strokeLinecap="round" />
        )}
        {expression === 'happy' && <path d="M96 20q1 8 8 9-7 1-8 8-1-7-8-8 7-1 8-9Z" fill="#e8a33d" />}
        {hovered && <path d="M16 24q1 5 5 6-4 1-5 5-1-4-5-5 4-1 5-6Z" fill="#e8a33d" />}
        {expression === 'thinking' && <path d="M92 23h.1m7-4h.1m7-6h.1" stroke="#195a51" strokeWidth="3" strokeLinecap="round" />}
      </motion.svg>
      <div className="min-w-0">
        <div className="mb-1 text-sm font-extrabold text-teal-900">ACE</div>
        <p className="text-sm leading-snug text-slate-700">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Hide ACE for this round"
          title="Hide ACE for this round"
          className="ml-auto shrink-0 self-start rounded-lg p-1.5 text-slate-600 hover:bg-ace-soft"
        >
          <X aria-hidden="true" size={17} />
        </button>
      )}
    </motion.div>
  );
}
