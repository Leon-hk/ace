import type { Confidence, Question } from './hlr';
import { attemptChapterId, CHAPTER_DAILY_GOAL, localCalendarDay } from './streak';
import type { Attempt } from './studyApi';
import { subtopicRecall, type SubtopicProgress } from './subtopicScheduling';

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
  // Extra successful reviews on the same day do not extend the spaced interval.
  if (correct && previous?.known && previous.lastCorrectAt !== undefined && now < startOfDayAfter(previous.lastCorrectAt, 1)) return previous;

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

export function solvedInCurrentPass(
  attempts: readonly Attempt[],
  chapterId: string,
  questions: readonly Question[],
  now: number,
) {
  const ids = new Set(questions.map(({ id }) => id));
  const today = localCalendarDay(now);
  const relevant = attempts
    .filter((attempt) => attemptChapterId(attempt) === chapterId && localCalendarDay(Date.parse(attempt.completedAt)) === today)
    .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  const solved = new Set<string>();
  for (const attempt of relevant) {
    for (const review of attempt.reviews ?? []) {
      if (!review.correct || !ids.has(review.questionId)) continue;
      solved.add(review.questionId);
      if (solved.size === ids.size) solved.clear();
    }
  }
  return solved;
}

export function availableQuestions(
  questions: Question[],
  cards: CardSchedule,
  now: number,
  progress: ReadonlyMap<string, SubtopicProgress>,
  solved: ReadonlySet<string>,
  limit = CHAPTER_DAILY_GOAL,
) {
  const unfinished = questions.filter(({ id }) => !solved.has(id));
  const candidatesForPass = unfinished.length ? unfinished : questions;
  const available = candidatesForPass.filter(({ id }) => {
    const card = cards[id];
    return card?.known !== false || card.dueAt <= now;
  });
  // Keep retry delays while there is other material to practice. An exhausted pool can retry immediately.
  const practicePool = available.length ? available : candidatesForPass;
  const pools = new Map<string, Question[]>();
  for (const question of practicePool) {
    const subtopic = question.subtopic ?? '';
    const group = pools.get(subtopic) ?? [];
    group.push(question);
    pools.set(subtopic, group);
  }

  const isReady = ({ id }: Question) => (cards[id]?.dueAt ?? -Infinity) <= now;
  const queue: Question[] = [];
  const covered = new Set<string>();
  const freeTextTarget = Math.floor(limit / 5);
  let freeTextCount = 0;
  let lastSubtopic: string | undefined;
  while (pools.size && queue.length < limit) {
    const multipleChoiceGroups = [...pools.keys()].filter((id) =>
      pools.get(id)!.some((question) => question.options.length > 0),
    );
    const preferMultipleChoice = freeTextCount >= freeTextTarget && multipleChoiceGroups.length > 0;
    const groups = preferMultipleChoice ? multipleChoiceGroups : [...pools.keys()];
    const unseen = groups.filter((id) => !covered.has(id));
    const candidates = limit - queue.length <= unseen.length ? unseen : groups;
    const weights = candidates.map((id) => (
      (1.1 - subtopicRecall(progress.get(id), now))
      * (pools.get(id)?.some(isReady) ? 2 : 1)
      * (id === lastSubtopic ? 0.45 : 1)
    ));
    let draw = Math.random() * weights.reduce((total, weight) => total + weight, 0);
    const selected = weights.findIndex((weight) => (draw -= weight) < 0);
    const subtopic = candidates[selected < 0 ? candidates.length - 1 : selected];
    const group = pools.get(subtopic)!;
    const eligible = preferMultipleChoice ? group.filter((question) => question.options.length > 0) : group;
    const ready = eligible.filter(isReady);
    const choices = ready.length ? ready : eligible;
    const question = choices[Math.floor(Math.random() * choices.length)];
    group.splice(group.indexOf(question), 1);
    queue.push(question);
    if (!question.options.length) freeTextCount += 1;
    covered.add(subtopic);
    lastSubtopic = subtopic;
    if (!group.length) pools.delete(subtopic);
  }
  return queue;
}
