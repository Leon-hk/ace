import type { CSSProperties } from 'react';
import { Check, Coffee, Flag, Lightbulb, Puzzle } from 'lucide-react';
import type { StudyTopic } from '../lib/modules';
import { CHAPTER_DAILY_GOAL } from '../lib/streak';

const stops = [30, 64, 76, 44, 24, 52];
const progressArc = 'M34 93 A46 46 0 1 1 66 93';
const chapterIcons = [Lightbulb, Coffee, Puzzle, Flag];

interface LearningPathProps {
  topics: StudyTopic[];
  recommendedChapterId?: string;
  dailyProgress: ReadonlyMap<string, number>;
  onStart: (id: string) => void;
}

export function LearningPath({ topics, recommendedChapterId, dailyProgress, onStart }: LearningPathProps) {
  const chapters = new Map<string, StudyTopic[]>();
  for (const topic of topics) {
    const lessons = chapters.get(topic.chapterId) ?? [];
    lessons.push(topic);
    chapters.set(topic.chapterId, lessons);
  }

  const stations = [...chapters.entries()];
  return (
    <ol className="learning-path">
      {stations.map(([chapterId, lessons], index) => {
        const position = stops[index % stops.length];
        const next = stops[(index + 1) % stops.length];
        const recommended = chapterId === recommendedChapterId;
        const progress = (dailyProgress.get(chapterId) ?? 0) / CHAPTER_DAILY_GOAL * 100;
        const ChapterIcon = progress === 100 ? Check : chapterIcons[index % chapterIcons.length];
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
            <button type="button" className="lesson-stop" onClick={() => onStart(chapterId)}>
              {recommended && <span className="lesson-callout">Practice next</span>}
              <span className={`lesson-disc ${recommended ? 'lesson-disc--recommended' : ''}`}>
                <svg className="lesson-ring" viewBox="0 0 100 100" aria-hidden="true">
                  <path className="lesson-ring-track" d={progressArc} />
                  {progress > 0 && (
                    <path className="lesson-ring-progress" d={progressArc} pathLength="100" strokeDasharray={`${progress} 100`} />
                  )}
                </svg>
                <ChapterIcon aria-hidden="true" size={32} strokeWidth={2.2} />
              </span>
              <span className="lesson-label">
                <span className="block text-sm font-extrabold text-module-ink sm:text-base">{lessons[0].chapterTitle}</span>
                <span className="mt-2 inline-block rounded-md bg-module-soft px-1.5 py-0.5 text-xs font-black tabular-nums text-module-strong">
                  <span className="sr-only">Today’s progress </span>{Math.round(progress)}%
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
