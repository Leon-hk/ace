import { ArrowRight, Pencil, Plus } from 'lucide-react';
import { moduleHref, type StudyModule } from '../lib/modules';
import { isPending } from '../lib/studyApi';
import { CourseProgress } from './CourseProgress';
import { ProcessingIndicator } from './ProcessingIndicator';

interface ModuleLibraryProps {
  modules: StudyModule[];
  username: string;
  onCreateModule: () => void;
  onRenameModule: (module: StudyModule) => void;
}

export function ModuleLibrary({ modules, username, onCreateModule, onRenameModule }: ModuleLibraryProps) {
  return (
    <section aria-labelledby="modules-title" className="mx-auto max-w-5xl py-6 sm:py-12">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 id="modules-title" className="text-4xl font-black tracking-tight text-module-ink sm:text-5xl">Welcome, {username}!</h1>
      </div>
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-module-ink sm:text-4xl">Your courses</h2>
      <div className="mt-8 grid gap-5 sm:grid-cols-2 sm:gap-6">
        {modules.map((module) => (
          <div key={module.id} data-theme={module.color} className="course-ship relative">
            <a href={moduleHref(module.id)} className="course-ship-link">
              <span className="course-ship-engine" aria-hidden="true" />
              <span className="course-ship-cockpit min-w-0">
                <span className="block break-words pr-8 text-lg font-extrabold leading-tight">{module.courseTitle}</span>
                <span className="mt-3 block"><CourseProgress course={module} /></span>
                {module.uploads.some(isPending) && (
                  <span className="mt-3 block" role="status"><ProcessingIndicator /></span>
                )}
              </span>
              <ArrowRight className="course-ship-arrow" aria-hidden="true" size={18} />
            </a>
            <button
              type="button"
              onClick={() => onRenameModule(module)}
              aria-label={`Edit ${module.courseTitle}`}
              title="Edit course"
              className="course-ship-edit grid size-8 cursor-pointer place-items-center rounded-lg text-module-strong hover:bg-module-soft focus-visible:outline-2 focus-visible:outline-module-strong"
            >
              <Pencil aria-hidden="true" size={15} />
            </button>
          </div>
        ))}
        <div className="course-ship course-ship--new">
          <button type="button" onClick={onCreateModule} className="course-ship-link">
            <span className="course-ship-engine" aria-hidden="true" />
            <span className="course-ship-cockpit flex min-w-0 items-center gap-2.5">
              <Plus aria-hidden="true" size={21} className="shrink-0" />
              <span className="text-lg font-extrabold leading-tight">New course</span>
            </span>
            <ArrowRight className="course-ship-arrow" aria-hidden="true" size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}
