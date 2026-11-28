import type { Attempt, CourseDetail } from './studyApi';

export const CHAPTER_DAILY_GOAL = 10;

export interface DailyStreak {
  days: number;
  practicedToday: boolean;
}

const dayInMilliseconds = 86_400_000;

export function localCalendarDay(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayInMilliseconds;
}

export function attemptChapterId(attempt: Attempt) {
  return `${attempt.uploadId}/${attempt.unitId}`;
}

function correctAnswers(attempt: Attempt) {
  return attempt.earned;
}

export function getChapterDailyProgress(attempts: readonly Attempt[], now: number) {
  const today = localCalendarDay(now);
  const progress = new Map<string, number>();
  for (const attempt of attempts) {
    if (localCalendarDay(Date.parse(attempt.completedAt)) !== today) continue;
    const id = attemptChapterId(attempt);
    progress.set(id, Math.min(CHAPTER_DAILY_GOAL, (progress.get(id) ?? 0) + correctAnswers(attempt)));
  }
  return progress;
}

export function getDailyStreak(courses: readonly CourseDetail[], now: number): DailyStreak {
  const today = localCalendarDay(now);
  const practiceDays = new Set<number>();
  for (const course of courses) {
    const chapterScores = new Map<string, number>();
    for (const attempt of course.attempts) {
      const day = localCalendarDay(Date.parse(attempt.completedAt));
      if (practiceDays.has(day)) continue;
      const key = `${day}/${attemptChapterId(attempt)}`;
      const count = (chapterScores.get(key) ?? 0) + correctAnswers(attempt);
      chapterScores.set(key, count);
      if (count >= CHAPTER_DAILY_GOAL) practiceDays.add(day);
    }
  }
  const practicedToday = practiceDays.has(today);
  let day = practicedToday ? today : today - 1;
  let days = 0;

  while (practiceDays.has(day)) {
    days += 1;
    day -= 1;
  }

  return { days, practicedToday };
}
