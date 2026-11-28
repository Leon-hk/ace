import { ArrowRight, Layers, Pencil, Plus } from 'lucide-react';
import { demoModuleId, moduleHref, type StudyModule } from '../lib/modules';
import { isPending } from '../lib/studyApi';
import { ProcessingIndicator } from './ProcessingIndicator';

const cardLayout = 'flex min-h-40 items-start gap-3 rounded-[1.75rem] border p-5 text-left sm:gap-5 sm:p-6';
const iconLayout = 'grid size-11 shrink-0 place-items-center rounded-2xl text-white';

interface ModuleLibraryProps {
  modules: StudyModule[];
  onCreateModule: () => void;
  onRenameModule: (module: StudyModule) => void;
}

export function ModuleLibrary({ modules, onCreateModule, onRenameModule }: ModuleLibraryProps) {
  return (
    <section aria-labelledby="modules-title" className="mx-auto max-w-5xl py-6 sm:py-12">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 id="modules-title" className="text-4xl font-black tracking-tight text-module-ink sm:text-5xl">Your modules</h1>
        <span className="rounded-full bg-ace-soft px-3 py-1 text-sm font-bold text-ace-strong">
          {modules.length} {modules.length === 1 ? 'course' : 'courses'}
        </span>
      </div>
      <p className="mt-3 text-sm text-module-muted">Choose a module to open its learning path.</p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {modules.map((module) => (
          <div key={module.id} data-theme={module.color} className="relative">
            <a
              href={moduleHref(module.id)}
              className={`${cardLayout} h-full border-module-line bg-module-soft pb-12 sm:pb-12 text-module-ink hover:border-module`}
            >
              <span className={`${iconLayout} bg-module`}>
                <Layers aria-hidden="true" size={22} />
              </span>
              <span className="min-w-0 flex-1">
                {module.id === demoModuleId && <span className="mb-1 block text-xs font-bold text-module">GBS · Shared course</span>}
                <span className="block break-words text-lg font-extrabold leading-tight">{module.courseTitle}</span>
                <span className="mt-2 block text-sm text-module-muted">
                  {module.topics.length} {module.topics.length === 1 ? 'chapter' : 'chapters'}
                </span>
                {module.uploads.some(isPending) && (
                  <span className="mt-3 block" role="status"><ProcessingIndicator /></span>
                )}
              </span>
              <ArrowRight aria-hidden="true" size={19} className="mt-2 shrink-0 text-module" />
            </a>
            <button
              type="button"
              onClick={() => onRenameModule(module)}
              aria-label={`Rename ${module.courseTitle}`}
              title="Rename module"
              className="absolute right-3 bottom-3 grid size-9 cursor-pointer place-items-center rounded-lg text-module hover:bg-module-panel"
            >
              <Pencil aria-hidden="true" size={16} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={onCreateModule}
          className={`${cardLayout} cursor-pointer border-ace/25 bg-ace-soft text-ace-strong hover:border-ace`}
        >
          <span className={`${iconLayout} bg-ace`}>
            <Plus aria-hidden="true" size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-extrabold leading-tight">New module</span>
            <span className="mt-2 block text-sm">Create a learning path from a PDF</span>
          </span>
          <ArrowRight aria-hidden="true" size={19} className="mt-2 shrink-0" />
        </button>
      </div>
    </section>
  );
}
