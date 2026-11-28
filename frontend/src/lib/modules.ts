import { updateTopicHlr, type Topic } from './hlr';
import type { Attempt, Course, CourseDetail, Upload } from './studyApi';

export const demoModuleId = 'gbs';
const moduleColors = ['iris', 'ocean', 'plum', 'rust'] as const;

export interface StudyTopic extends Topic {
  unitId: string;
  uploadId: string;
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
  const topics = uploads.flatMap((upload) =>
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
        questionCount: unit.questionCount,
      };
    }),
  );

  const slides = topics.reduce((sum, topic) => sum + topic.slideShare, 0) || 1;
  const byId = new Map(topics.map((topic) => [topic.id, {
    ...topic, examWeight: topic.examWeight / slides, slideShare: topic.slideShare / slides,
  }]));
  for (const attempt of [...attempts].reverse()) {
    const id = topicId(attempt.uploadId, attempt.unitId);
    const topic = byId.get(id);
    if (!topic) continue;
    const when = Date.parse(attempt.completedAt);
    const learned = new Set(topic.learnedQuestionIds);
    let progress = topic;
    for (const review of attempt.reviews ?? []) {
      if (review.correct) learned.add(review.questionId);
      const { updatedTopic } = updateTopicHlr(progress, review.correct, review.confidence, when);
      progress = { ...progress, ...updatedTopic };
    }
    byId.set(id, { ...progress, learnedQuestionIds: [...learned], questionCount: attempt.possible });
  }

  return {
    id: course.courseId,
    courseTitle: course.title,
    topics: [...byId.values()],
    color: moduleColors[index % moduleColors.length],
    uploads,
    attempts,
  };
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
