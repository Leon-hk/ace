import type { CSSProperties } from 'react';
import { Check, Coffee, Flag, Lightbulb, Puzzle, RotateCcw } from 'lucide-react';
import { isReviewDue, type Topic } from '../lib/hlr';

const stops = [30, 64, 76, 44, 24, 52];
const progressArc = 'M34 93 A46 46 0 1 1 66 93';
const chapterIcons = [Lightbulb, Coffee, Puzzle, Flag];

interface LearningPathProps {
  topics: Topic[];
  recommendedId: string;
  now: number;
  onStart: (id: string) => void;
}

export function LearningPath({ topics, recommendedId, now, onStart }: LearningPathProps) {
  return (
    <ol className="learning-path">
      {topics.map((topic, index) => {
        const position = stops[index % stops.length];
        const next = stops[(index + 1) % stops.length];
        const recommended = topic.id === recommendedId;
        const reviewDue = isReviewDue(topic, now);
        const learned = topic.learnedQuestionIds?.length ?? 0;
        const total = topic.questionCount ?? topic.questions.length;
        const progress = total ? learned / total * 100 : 0;
        const ChapterIcon = progress === 100 ? Check : chapterIcons[index % chapterIcons.length];
        return (
          <li key={topic.id} className="path-stop" style={{ '--stop': `${position}%` } as CSSProperties}>
            {index < topics.length - 1 && (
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
            <button type="button" className="lesson-stop" onClick={() => onStart(topic.id)}>
              {recommended && <span className="lesson-callout">{reviewDue ? 'Review next' : 'Practice next'}</span>}
              <span className={`lesson-disc ${recommended ? 'lesson-disc--recommended' : ''}`}>
                <svg className="lesson-ring" viewBox="0 0 100 100" aria-hidden="true">
                  <path className="lesson-ring-track" d={progressArc} />
                  {progress > 0 && (
                    <path className="lesson-ring-progress" d={progressArc} pathLength="100" strokeDasharray={`${progress} 100`} />
                  )}
                </svg>
                <ChapterIcon aria-hidden="true" size={32} strokeWidth={2.2} />
                {reviewDue && (
                  <span className="lesson-review-icon">
                    <RotateCcw aria-hidden="true" size={15} strokeWidth={2.5} />
                  </span>
                )}
              </span>
              <span className="lesson-label">
                <span className="block text-sm font-extrabold text-module-ink sm:text-base">{topic.title}</span>
                <span className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
                  <span className="rounded-md bg-module-soft px-1.5 py-0.5 text-xs font-black tabular-nums text-module-strong">
                    {Math.round(progress)}%
                  </span>
                  {total > 0 && <span className="text-xs font-semibold text-module-muted">{learned}/{total} correct</span>}
                </span>
                {reviewDue && <span className="mt-1 block text-xs font-extrabold text-streak">Review due</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
