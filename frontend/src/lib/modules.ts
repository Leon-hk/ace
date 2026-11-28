import { getQuestionProgress, updateTopicHlr, type Topic } from './hlr';
import { getChapterSchedule, scheduleReview, type CardSchedule } from './cardScheduling';
import type { Attempt, Course, CourseDetail, Upload } from './studyApi';

export const demoModuleId = 'gbs';
const moduleColors = ['iris', 'ocean', 'plum', 'rust'] as const;

export interface StudyTopic extends Topic {
  unitId: string;
  uploadId: string;
  cards: CardSchedule;
}

export interface StudyModule {
  id: string;
  courseTitle: string;
  topics: StudyTopic[];
  color: (typeof moduleColors)[number];
  uploads: Upload[];
  attempts: Attempt[];
}

function topicId(uploadId: string, unitId: string) {
  return `${uploadId}/${unitId}`;
}

export function createModule(course: Course, index: number, detail?: CourseDetail): StudyModule {
  const uploads = detail?.uploads ?? [];
  const attempts = detail?.attempts ?? [];
  const topics = uploads.filter((upload) => upload.status === 'ready').flatMap((upload) =>
    (upload.units ?? []).map((unit): StudyTopic => {
      const [first, last] = unit.slideRange.split('-').map(Number);
      const slides = Math.max(1, (last || first || 1) - (first || 1) + 1);
      return {
        id: topicId(upload.uploadId, unit.unitId),
        unitId: unit.unitId,
        uploadId: upload.uploadId,
        title: unit.title,
        examWeight: slides,
        slideShare: slides,
        halfLifeHours: 24,
        lastPracticed: 0,
        reps: 0,
        questions: [],
        cards: Object.create(null),
        questionCount: unit.questionCount,
      };
    }),
  );

  const slides = topics.reduce((sum, topic) => sum + topic.slideShare, 0) || 1;
  const byId = new Map(topics.map((topic) => [topic.id, {
    ...topic, examWeight: topic.examWeight / slides, slideShare: topic.slideShare / slides,
  }]));
  for (const attempt of [...attempts].reverse().sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt))) {
    const id = topicId(attempt.uploadId, attempt.unitId);
    const topic = byId.get(id);
    if (!topic) continue;
    const when = Date.parse(attempt.completedAt);
    let progress = topic;
    for (const review of attempt.reviews ?? []) {
      progress.cards[review.questionId] = scheduleReview(progress.cards[review.questionId], review.correct, review.confidence, when);
      const { updatedTopic } = updateTopicHlr(progress, review.correct, review.confidence, when);
      progress = { ...progress, ...updatedTopic };
    }
    byId.set(id, { ...progress, questionCount: topic.questionCount ?? (attempt.sessionId ? undefined : attempt.possible) });
  }

  return {
    id: course.courseId,
    courseTitle: course.title,
    topics: [...byId.values()].map((topic) => ({
      ...topic,
      learnedQuestionIds: Object.keys(topic.cards).filter((id) => topic.cards[id].known),
    })),
    color: moduleColors[index % moduleColors.length],
    uploads,
    attempts,
  };
}

export function getRecommendedTopic(module: StudyModule, now: number): StudyTopic | undefined {
  const chapters = module.topics.map((topic) => ({
    topic,
    ...getChapterSchedule(topic.cards, getQuestionProgress(topic).total, now),
  }));
  const latest = module.attempts.reduce<Attempt | undefined>(
    (recent, attempt) => !recent || attempt.completedAt > recent.completedAt ? attempt : recent,
    undefined,
  );

  if (latest?.sessionComplete === false) {
    const interruptedId = topicId(latest.uploadId, latest.unitId);
    const interrupted = chapters.find(({ topic, due, newCount }) => topic.id === interruptedId && due + newCount > 0);
    if (interrupted) return interrupted.topic;
  }

  return (chapters.find(({ due }) => due > 0) ?? chapters.find(({ newCount }) => newCount > 0))?.topic;
}

export function getModuleProgress(module: StudyModule) {
  const { learned, total } = module.topics.reduce((sum, topic) => {
    const progress = getQuestionProgress(topic);
    return { learned: sum.learned + progress.learned, total: sum.total + progress.total };
  }, { learned: 0, total: 0 });

  return { learned, total, percentage: total ? Math.floor(learned / total * 100) : 0 };
}

export function moduleHref(id: string) {
  return `#/modules/${id}`;
}

export function readModuleId() {
  const id = /^#\/modules\/([a-z0-9-]+)\/?$/.exec(window.location.hash)?.[1] ?? null;
  return id === 'operating-systems' ? demoModuleId : id;
}

function recentCoursesKey(username: string) {
  return `ace.recent-courses.v1:${username}`;
}

export function readRecentCourses(username: string): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(recentCoursesKey(username)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveRecentCourses(username: string, ids: string[]) {
  try {
    localStorage.setItem(recentCoursesKey(username), JSON.stringify(ids));
  } catch {
    // The current browsing session still keeps its recent course order.
  }
}

export function markCourseRecent(ids: string[], id: string | null): string[] {
  return id && ids[0] !== id ? [id, ...ids.filter((entry) => entry !== id)] : ids;
}
