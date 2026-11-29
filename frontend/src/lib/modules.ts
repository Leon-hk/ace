import { getQuestionProgress, updateTopicHlr, type Topic } from './hlr';
import { getChapterSchedule, scheduleReview, type CardSchedule } from './cardScheduling';
import { MAX_HALF_LIFE_HOURS, updateSubtopic, type SubtopicProgress } from './subtopicScheduling';
import { attemptChapterId, CHAPTER_DAILY_GOAL } from './streak';
import type { Attempt, Course, CourseDetail, SubtopicRef, Upload } from './studyApi';

export const demoModuleId = 'gbs';
const moduleColors = ['iris', 'ocean', 'plum', 'rust'] as const;

export interface StudyTopic extends Topic {
  unitId: string;
  uploadId: string;
  cards: CardSchedule;
  chapterId: string;
  chapterTitle: string;
  subtopics: SubtopicRef[];
  subtopicProgress: Map<string, SubtopicProgress>;
  perfectRounds: number;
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

const SUBTOPICS_PER_LESSON = 3;

export function createModule(course: Course, index: number, detail?: CourseDetail): StudyModule {
  const uploads = detail?.uploads ?? [];
  const attempts = detail?.attempts ?? [];
  const topics = uploads.filter((upload) => upload.status === 'ready').flatMap((upload) =>
    (upload.units ?? []).flatMap((unit): StudyTopic[] => {
      const [first, last] = unit.slideRange.split('-').map(Number);
      const slides = Math.max(1, (last || first || 1) - (first || 1) + 1);
      const chapterId = topicId(upload.uploadId, unit.unitId);
      const subtopics = unit.subtopics?.length ? unit.subtopics : [{ title: unit.title, questionIds: [] }];
      const lessonCount = Math.ceil(subtopics.length / SUBTOPICS_PER_LESSON);
      return Array.from({ length: lessonCount }, (_, lessonIndex) => {
        const start = lessonIndex * SUBTOPICS_PER_LESSON;
        const members = subtopics.slice(start, start + SUBTOPICS_PER_LESSON);
        return {
          id: `${chapterId}/${lessonIndex + 1}`,
          chapterId,
          chapterTitle: unit.title,
          unitId: unit.unitId,
          uploadId: upload.uploadId,
          title: `Lesson ${lessonIndex + 1}`,
          examWeight: slides / lessonCount,
          slideShare: slides / lessonCount,
          halfLifeHours: 24,
          lastPracticed: 0,
          reps: 0,
          questions: [],
          cards: Object.create(null),
          subtopics: members,
          subtopicProgress: new Map(),
          perfectRounds: 0,
          questionCount: unit.subtopics?.length
            ? members.reduce((count, subtopic) => count + subtopic.questionIds.length, 0)
            : unit.questionCount,
        };
      });
    }),
  );

  const slides = topics.reduce((sum, topic) => sum + topic.slideShare, 0) || 1;
  const byId = new Map(topics.map((topic) => [topic.id, {
    ...topic, examWeight: topic.examWeight / slides, slideShare: topic.slideShare / slides,
  }]));
  const byChapter = new Map<string, StudyTopic[]>();
  const questionLessons = new Map<string, { lessonId: string; subtopic: string }>();
  for (const topic of topics) {
    const chapter = byChapter.get(topic.chapterId) ?? [];
    chapter.push(topic);
    byChapter.set(topic.chapterId, chapter);
    for (const subtopic of topic.subtopics) {
      for (const id of subtopic.questionIds) {
        questionLessons.set(`${topic.chapterId}/${id}`, { lessonId: topic.id, subtopic: subtopic.title });
      }
    }
  }

  const rounds = new Map<string, Map<string, { flawless: boolean; covered: Set<string> }>>();
  for (const attempt of [...attempts].reverse().sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt))) {
    const chapterId = topicId(attempt.uploadId, attempt.unitId);
    const chapter = byChapter.get(chapterId);
    if (!chapter) continue;
    const when = Date.parse(attempt.completedAt);
    const roundKey = attempt.sessionId ? `${chapterId}/${attempt.sessionId}` : undefined;
    const round = roundKey ? (rounds.get(roundKey) ?? new Map()) : undefined;
    for (const review of attempt.reviews ?? []) {
      const location = questionLessons.get(`${chapterId}/${review.questionId}`);
      const fallback = chapter.length === 1 && !chapter[0].subtopics[0].questionIds.length ? chapter[0] : undefined;
      const id = location?.lessonId ?? fallback?.id;
      const subtopic = location?.subtopic ?? fallback?.subtopics[0].title;
      if (!id || !subtopic) continue;
      const topic = byId.get(id)!;
      const previous = topic.cards[review.questionId];
      const card = scheduleReview(previous, review.correct, review.confidence, when);
      if (card !== previous) {
        topic.cards[review.questionId] = card;
        topic.subtopicProgress.set(subtopic, updateSubtopic(topic.subtopicProgress.get(subtopic), review.correct, review.confidence, when));
        const { updatedTopic } = updateTopicHlr(topic, review.correct, review.confidence, when);
        byId.set(id, {
          ...topic, ...updatedTopic,
          questionCount: topic.questionCount ?? (attempt.sessionId ? undefined : attempt.possible),
          perfectRounds: review.correct ? topic.perfectRounds : 0,
        });
      }

      if (round && review.subtopic) {
        const result = round.get(id) ?? { flawless: true, covered: new Set<string>() };
        result.flawless &&= review.correct;
        result.covered.add(subtopic);
        round.set(id, result);
      }
    }
    if (roundKey && round) {
      if (attempt.sessionComplete) {
        for (const [id, result] of round) {
          const lesson = byId.get(id)!;
          if (result.flawless && result.covered.size === lesson.subtopics.length) {
            lesson.perfectRounds = Math.min(2, lesson.perfectRounds + 1);
            if (lesson.perfectRounds === 2) {
              for (const member of lesson.subtopics) {
                lesson.subtopicProgress.set(member.title, { halfLifeHours: MAX_HALF_LIFE_HOURS, effectiveAt: when });
              }
            }
          }
        }
        rounds.delete(roundKey);
      } else {
        rounds.set(roundKey, round);
      }
    }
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

export function getRecommendedChapter(
  module: StudyModule,
  dailyProgress: ReadonlyMap<string, number>,
  now: number,
): StudyTopic | undefined {
  const available = module.topics.filter((topic) => topic.questionCount !== 0);
  const unfinished = available.filter((topic) => (dailyProgress.get(topic.chapterId) ?? 0) < CHAPTER_DAILY_GOAL);
  const candidates = unfinished.length ? unfinished : available;
  const latest = module.attempts.reduce<Attempt | undefined>(
    (recent, attempt) => !recent || attempt.completedAt > recent.completedAt ? attempt : recent,
    undefined,
  );
  const recent = latest && candidates.find((topic) => topic.chapterId === attemptChapterId(latest));
  if (recent && (latest?.sessionComplete === false || !unfinished.length)) return recent;

  const scheduled = candidates.map((topic) => ({
    topic,
    ...getChapterSchedule(topic.cards, getQuestionProgress(topic).total, now),
  }));
  return (scheduled.find(({ due }) => due > 0) ?? scheduled.find(({ newCount }) => newCount > 0))?.topic
    ?? candidates[0];
}

export function getModuleProgress(module: StudyModule) {
  const { learned, total } = module.topics.reduce((sum, topic) => {
    const progress = getQuestionProgress(topic);
    return { learned: sum.learned + progress.learned, total: sum.total + progress.total };
  }, { learned: 0, total: 0 });

  return { learned, total, percentage: total ? Math.floor(learned / total * 100) : 0 };
}

export function moduleHref(id: string) {
  return `#/courses/${id}`;
}

export function spaceHref(id: string) {
  return `${moduleHref(id)}/space`;
}

export const spaceChapterTitle = 'Introduction to Interpolation and Polynomial Interpolation';

export function getSpaceChapterId(topics: readonly Pick<StudyTopic, 'chapterTitle' | 'chapterId'>[]) {
  return topics.find((topic) => topic.chapterTitle.trim().toLowerCase() === spaceChapterTitle.toLowerCase())?.chapterId;
}

export function readModuleRoute(hash = window.location.hash) {
  const match = /^#\/(?:courses|modules)\/([a-z0-9-]+)(\/space)?\/?$/.exec(hash);
  const id = match?.[1] ?? null;
  return { moduleId: id === 'operating-systems' ? demoModuleId : id, space: Boolean(match?.[2]) };
}

export function readModuleId() {
  return readModuleRoute().moduleId;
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
