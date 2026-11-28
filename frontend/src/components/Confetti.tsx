import { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

const COLORS = ['var(--module-accent)', 'var(--module-strong)', 'var(--module-line)', 'var(--color-streak-fill)'];

interface ConfettiProps {
  count?: number;
  /** Vertikaler Startpunkt, z. B. '30%' */
  originY?: string;
}

export function Confetti({ count = 36, originY = '40%' }: ConfettiProps) {
  const reduce = useReducedMotion();

  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        x: (Math.random() - 0.5) * 720,
        peak: -(140 + Math.random() * 280),
        rot: Math.random() * 720 - 360,
        color: COLORS[i % COLORS.length],
        size: 6 + Math.random() * 7,
        delay: Math.random() * 0.12,
        round: Math.random() > 0.5,
      })),
    [count]
  );

  if (reduce) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[60] flex justify-center"
      style={{ top: originY }}
      aria-hidden
    >
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
          animate={{
            x: p.x,
            y: [0, p.peak, p.peak + 520],
            opacity: [1, 1, 0],
            scale: 1,
            rotate: p.rot,
          }}
          transition={{
            x: { duration: 1.9, delay: p.delay, ease: 'easeOut' },
            y: { duration: 1.9, delay: p.delay, times: [0, 0.35, 1], ease: ['easeOut', 'easeIn'] },
            opacity: { duration: 1.9, delay: p.delay, times: [0, 0.7, 1] },
            scale: { duration: 0.25, delay: p.delay },
            rotate: { duration: 1.9, delay: p.delay },
          }}
          style={{
            position: 'absolute',
            width: p.size,
            height: p.round ? p.size : p.size * 0.55,
            borderRadius: p.round ? 999 : 2,
            backgroundColor: p.color,
          }}
        />
      ))}
    </div>
  );
}
