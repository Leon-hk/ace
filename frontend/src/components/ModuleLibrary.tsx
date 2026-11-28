import { Pencil, Plus } from 'lucide-react';
import { moduleHref, type StudyModule } from '../lib/modules';
import { isPending } from '../lib/studyApi';
import { CourseProgress } from './CourseProgress';
import { CourseShip } from './CourseShip';
import { ProcessingIndicator } from './ProcessingIndicator';

interface ModuleLibraryProps {
  modules: StudyModule[];
  username: string;
  onCreateModule: () => void;
  onRenameModule: (module: StudyModule) => void;
}

export function ModuleLibrary({ modules, username, onCreateModule, onRenameModule }: ModuleLibraryProps) {
  const shipDesignByCourse = new Map(modules.map(({ id }) => id).sort().map((id, index) => [id, index]));

  return (
    <section aria-labelledby="modules-title" className="mx-auto max-w-5xl py-6 sm:py-12">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 id="modules-title" className="retro-title text-4xl font-black tracking-tight text-module-ink sm:text-5xl">Welcome, {username}!</h1>
      </div>
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-module-ink sm:text-4xl">Your courses</h2>
      <div className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
        {modules.map((module) => (
          <div key={module.id} data-theme={module.color} className="course-ship mx-auto w-full max-w-xs">
            <div className="relative">
              <a href={moduleHref(module.id)} className="course-ship-link">
                <CourseShip design={shipDesignByCourse.get(module.id)} />
                <span className="block break-words px-9 text-center font-retro text-lg font-bold leading-tight">{module.courseTitle}</span>
              </a>
              <button
                type="button"
                onClick={() => onRenameModule(module)}
                aria-label={`Edit ${module.courseTitle}`}
                title="Edit course"
                className="absolute right-0 bottom-0 grid size-8 cursor-pointer place-items-center rounded-lg text-module-strong hover:bg-module-soft focus-visible:outline-2 focus-visible:outline-module-strong"
              >
                <Pencil aria-hidden="true" size={15} />
              </button>
            </div>
            <div className="mt-3 px-5">
              <CourseProgress course={module} />
              {module.uploads.some(isPending) && (
                <div className="mt-3" role="status"><ProcessingIndicator /></div>
              )}
            </div>
          </div>
        ))}
        <div className="course-ship course-ship--new mx-auto w-full max-w-xs">
          <button type="button" onClick={onCreateModule} className="course-ship-link">
            <CourseShip isNew />
            <span className="flex items-center justify-center gap-2 font-retro text-lg leading-tight font-bold">
              <Plus aria-hidden="true" size={19} />
              New course
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}
