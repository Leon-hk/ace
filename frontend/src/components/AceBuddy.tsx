import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';

export type BuddyMood = 'idle' | 'happy' | 'alert' | 'sleepy' | 'thinking';

interface AceBuddyProps {
  mood: BuddyMood;
  message: string;
  playful?: boolean;
  embedded?: boolean;
  onDismiss?: () => void;
}

const eyes: Record<BuddyMood, string> = {
  idle: 'M43 57h.1m24 0h.1',
  happy: 'M39 59q4-7 8 0m16 0q4-7 8 0',
  alert: 'M43 55h.1m24 0h.1',
  sleepy: 'M39 56q4 5 8 0m16 0q4 5 8 0',
  thinking: 'M43 55h.1m24 0h.1',
};

export function AceBuddy({ mood, message, playful = false, embedded = false, onDismiss }: AceBuddyProps) {
  const reduceMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const expression = playful && hovered ? 'happy' : mood;

  return (
    <motion.div
      className={`flex items-center gap-3 sm:gap-4 ${embedded ? '' : 'rounded-3xl border border-ace-strong/20 bg-module-panel/95 p-3.5 shadow-sm'}`}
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
        <ellipse cx="55" cy="94" rx="31" ry="4" fill="#c8e7de" opacity=".65" />
        <rect x="29" y="61" width="52" height="23" rx="9" fill="#318c81" stroke="#195a51" strokeWidth="2.5" />
        <path d="M35 70 22 65c-8-3-11 5-5 9l17 8m41-11 11-10c6-5 12 1 7 7L78 82" fill="#edf9f4" stroke="#195a51" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M37 82v7c0 4 9 5 13 1l5-5 5 5c4 4 13 3 13-1v-7" fill="#5ccbb1" stroke="#195a51" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M36 70h38l2 10c0 5-8 7-21 7s-21-2-21-7Z" fill="#edf9f4" stroke="#195a51" strokeWidth="2.5" />
        <rect x="49" y="75" width="12" height="7" rx="2.5" fill="#399b88" />
        <path d="M55 76.5v4m-2-2h4" stroke="#f0fff6" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="55" cy="48" r="34" fill="#edf9f4" stroke="#195a51" strokeWidth="3" />
        <path d="M27 45c0-13 12-23 28-23s28 10 28 23v10c0 13-11 21-28 21s-28-8-28-21Z" fill="#195a51" />
        <path d="M31 46c0-11 10-19 24-19s24 8 24 19v10c0 10-9 17-24 17s-24-7-24-17Z" fill="#9be2c5" />
        <path d="M45 43c-7-11-5-17 0-14 5 2 8 6 10 11 3-8 9-11 13-9 2 2 0 9-5 13" fill="#5abf9f" stroke="#368b75" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M35 45c1-5 5-9 10-11m25 31 4-6" fill="none" stroke="#f2fff8" strokeWidth="2.5" strokeLinecap="round" opacity=".85" />
        <rect x="19" y="44" width="8" height="15" rx="4" fill="#54bfa8" stroke="#195a51" strokeWidth="2" />
        <rect x="83" y="44" width="8" height="15" rx="4" fill="#54bfa8" stroke="#195a51" strokeWidth="2" />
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
        <div className="mb-1 text-sm font-extrabold text-ace-strong">ACEtronaut</div>
        <p className="text-sm leading-snug text-module-ink">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Hide ACE for this round"
          title="Hide ACE for this round"
          className="ml-auto shrink-0 self-start rounded-lg p-1.5 text-module-muted hover:bg-ace-soft"
        >
          <X aria-hidden="true" size={17} />
        </button>
      )}
    </motion.div>
  );
}
