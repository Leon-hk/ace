import { lazy, Suspense, useState, type CSSProperties } from 'react';
import { Check, Rocket } from 'lucide-react';
import type { StudyTopic } from '../lib/modules';
import { CHAPTER_DAILY_GOAL } from '../lib/streak';
import { unitPath } from '../lib/studyApi';
import { StudySummaryPanel } from './StudySummaryPanel';

const stops = [30, 64, 76, 44, 24, 52];
const progressArc = 'M34 93 A46 46 0 1 1 66 93';
const planetSurfaces = ['cloud', 'crater', 'rings'];
const SpaceQuest = lazy(() => import('./space/SpaceQuest'));
const interpolationTitle = 'introduction to interpolation and polynomial interpolation';

function isInterpolationTitle(title: string) {
  return title.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim() === interpolationTitle;
}

interface LearningPathProps {
  courseId: string;
  courseTitle: string;
  topics: StudyTopic[];
  recommendedChapterId?: string;
  dailyProgress: ReadonlyMap<string, number>;
  onStart: (id: string) => void;
}

export function LearningPath({ courseId, courseTitle, topics, recommendedChapterId, dailyProgress, onStart }: LearningPathProps) {
  const [spaceOpen, setSpaceOpen] = useState(false);
  const chapters = new Map<string, StudyTopic[]>();
  for (const topic of topics) {
    const lessons = chapters.get(topic.chapterId) ?? [];
    lessons.push(topic);
    chapters.set(topic.chapterId, lessons);
  }

  const stations = [...chapters.entries()];
  const spaceChapterId = stations.find(([, lessons]) => isInterpolationTitle(lessons[0].chapterTitle))?.[0]
    ?? (isInterpolationTitle(courseTitle) ? stations[0]?.[0] : undefined);
  return (
    <ol className="learning-path">
      {stations.map(([chapterId, lessons], index) => {
        const chapter = lessons[0];
        const position = stops[index % stops.length];
        const next = stops[(index + 1) % stops.length];
        const recommended = chapterId === recommendedChapterId;
        const progress = (dailyProgress.get(chapterId) ?? 0) / CHAPTER_DAILY_GOAL * 100;
        return (
          <li key={chapterId} className="path-stop" style={{ '--stop': `${position}%` } as CSSProperties}>
            {index < stations.length - 1 && (
              <svg className="path-connector" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d={`M ${position} 0 C ${position} 52, ${next} 48, ${next} 100`}
                  fill="none"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="2 10"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            <div className="lesson-node">
              <button type="button" className="lesson-stop" aria-label={`Practice ${chapter.chapterTitle}`} onClick={() => onStart(chapterId)}>
                {recommended && <span className="lesson-callout">Practice next</span>}
                <span data-surface={planetSurfaces[index % planetSurfaces.length]} className={`lesson-disc ${recommended ? 'lesson-disc--recommended' : ''}`}>
                  <svg className="lesson-ring" viewBox="0 0 100 100" aria-hidden="true">
                    <path className="lesson-ring-track" d={progressArc} />
                    {progress > 0 && (
                      <path className="lesson-ring-progress" d={progressArc} pathLength="100" strokeDasharray={`${progress} 100`} />
                    )}
                  </svg>
                  {progress === 100 && <Check className="planet-check" aria-hidden="true" size={24} strokeWidth={2.5} />}
                </span>
              </button>
              <div className="relative max-w-[calc(100%-5rem)] sm:max-w-full">
                <div className="lesson-label text-center">
                  <p className="font-retro text-base leading-tight font-bold text-module-ink sm:text-lg">{chapter.chapterTitle}</p>
                  <span className="lesson-label-progress mt-1.5 inline-flex items-center gap-2 font-retro text-sm font-bold tabular-nums text-module-strong">
                    <span className="sr-only">Today’s progress </span>{Math.round(progress)}%
                  </span>
                </div>
                <div className="absolute top-0.5 right-full mr-2">
                  <StudySummaryPanel
                    chapterTitle={chapter.chapterTitle}
                    unitPath={unitPath(courseId, chapter.uploadId, chapter.unitId)}
                  />
                </div>
                {chapterId === spaceChapterId && (
                  <>
                    <button type="button" onClick={() => setSpaceOpen(true)}
                      className="mx-auto mt-2 flex cursor-pointer items-center gap-1.5 rounded-xl border border-module-line bg-module-panel px-3 py-1.5 text-xs font-bold text-module hover:bg-module-soft">
                      <Rocket size={14} aria-hidden="true" /> Take me to space
                    </button>
                    {spaceOpen && (
                      <Suspense fallback={<p role="status">Opening space …</p>}>
                        <SpaceQuest onClose={() => setSpaceOpen(false)} />
                      </Suspense>
                    )}
                  </>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
