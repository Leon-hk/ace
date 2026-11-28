import type { Confidence } from './hlr';

export const MAX_HALF_LIFE_HOURS = 72;
const HOUR_MS = 3_600_000;

export interface SubtopicProgress {
  halfLifeHours: number;
  effectiveAt: number;
}

export function subtopicRecall(progress: SubtopicProgress | undefined, now: number) {
  if (!progress) return 0;
  const elapsedHours = Math.max(0, now - progress.effectiveAt) / HOUR_MS;
  const strength = progress.halfLifeHours / MAX_HALF_LIFE_HOURS;
  return strength * Math.pow(2, -elapsedHours / progress.halfLifeHours);
}

export function updateSubtopic(
  previous: SubtopicProgress | undefined,
  correct: boolean,
  confidence: Confidence,
  effectiveAt: number,
): SubtopicProgress {
  const prior = previous?.halfLifeHours ?? 12;
  const gain = { guess: 1.15, unsure: 1.35, sure: 1.65 };
  const penalty = { guess: 0.75, unsure: 0.65, sure: 0.55 };
  const halfLifeHours = correct
    ? Math.min(Math.max(prior, MAX_HALF_LIFE_HOURS * 0.9), prior * gain[confidence])
    : Math.max(2, prior * penalty[confidence]);
  return { halfLifeHours, effectiveAt };
}
