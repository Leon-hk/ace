import type { Attempt } from './studyApi';

export interface DailyStreak {
  days: number;
  practicedToday: boolean;
}

const dayInMilliseconds = 86_400_000;

function localCalendarDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayInMilliseconds;
}

export function getDailyStreak(attempts: readonly Attempt[], now: number): DailyStreak {
  const today = localCalendarDay(new Date(now));
  const practiceDays = new Set(attempts.filter((attempt) => attempt.sessionComplete !== false)
    .map((attempt) => localCalendarDay(new Date(attempt.completedAt))));
  const practicedToday = practiceDays.has(today);
  let day = practicedToday ? today : today - 1;
  let days = 0;

  while (practiceDays.has(day)) {
    days += 1;
    day -= 1;
  }

  return { days, practicedToday };
}
