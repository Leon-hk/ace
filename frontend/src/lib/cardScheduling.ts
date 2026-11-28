import type { Confidence, Question } from './hlr';

const MINUTE = 60_000;

const retryMinutes: Record<Confidence, number> = { guess: 10, unsure: 5, sure: 1 };
const initialDays: Record<Confidence, number> = { guess: 1, unsure: 2, sure: 4 };
const growth: Record<Confidence, number> = { guess: 1.25, unsure: 1.8, sure: 2.4 };

export interface CardProgress {
  known: boolean;
  dueAt: number;
  intervalDays: number;
  difficulty: number;
  lastCorrectAt?: number;
}

export type CardSchedule = Record<string, CardProgress>;

function startOfDayAfter(timestamp: number, days: number): number {
  const date = new Date(timestamp);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

export function scheduleReview(previous: CardProgress | undefined, correct: boolean, confidence: Confidence, now: number): CardProgress {
  // Ignore duplicate reviews on the calendar day the card was answered correctly.
  if (previous?.lastCorrectAt !== undefined && now < startOfDayAfter(previous.lastCorrectAt, 1)) return previous;

  const difficulty = previous?.difficulty ?? 0;
  if (!correct) {
    return {
      known: false,
      dueAt: now + retryMinutes[confidence] * MINUTE,
      intervalDays: previous?.intervalDays ?? 0,
      difficulty: Math.min(6, difficulty + 1),
      lastCorrectAt: previous?.lastCorrectAt,
    };
  }

  const recovering = previous?.known === false;
  const base = recovering || !previous
    ? initialDays[confidence]
    : Math.max(initialDays[confidence], previous.intervalDays * growth[confidence]);
  const intervalDays = Math.max(1, Math.min(120, Math.round(base * Math.pow(0.68, difficulty))));
  return {
    known: true,
    dueAt: startOfDayAfter(now, intervalDays),
    intervalDays,
    difficulty: recovering ? difficulty : Math.max(0, difficulty - 1),
    lastCorrectAt: now,
  };
}

export function getChapterSchedule(cards: CardSchedule, total: number, now: number) {
  const reviewed = Object.values(cards);
  const due = reviewed.filter((card) => card.dueAt <= now).length;
  return { due, newCount: Math.max(0, total - reviewed.length) };
}

export function availableQuestions(questions: Question[], cards: CardSchedule, now: number) {
  return questions
    .filter((question) => (cards[question.id]?.dueAt ?? -Infinity) <= now)
    .sort((a, b) => (cards[a.id]?.dueAt ?? Infinity) - (cards[b.id]?.dueAt ?? Infinity));
}
