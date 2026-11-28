import { getModuleProgress, type StudyModule } from '../lib/modules';

export function CourseProgress({ course }: { course: StudyModule }) {
  const { percentage } = getModuleProgress(course);

  return (
    <span className="block">
      <span className="flex items-baseline justify-between gap-2 text-xs font-bold text-module-ink">
        <span>Overall progress</span>
        <span className="font-retro text-sm tabular-nums text-module-strong">{percentage}%</span>
      </span>
      <span
        role="progressbar"
        aria-label="Overall course progress"
        aria-valuenow={percentage}
        className="mt-1.5 block h-2 overflow-hidden rounded-full bg-module/20"
      >
        <span className="block h-full rounded-full bg-module motion-safe:transition-[width]" style={{ width: `${percentage}%` }} />
      </span>
    </span>
  );
}
