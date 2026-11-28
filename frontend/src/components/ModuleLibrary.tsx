import { ArrowRight, Layers } from 'lucide-react';
import { demoModuleId, moduleHref, type StudyModule } from '../lib/modules';
import { isPending } from '../lib/studyApi';

export function ModuleLibrary({ modules }: { modules: StudyModule[] }) {
  return (
    <section aria-labelledby="modules-title" className="mx-auto max-w-5xl py-6 sm:py-12">
      <h1 id="modules-title" className="text-4xl font-black tracking-tight text-module-ink sm:text-5xl">Your modules</h1>
      <p className="mt-3 text-sm text-module-muted">Open a learning path or upload a PDF to create a module.</p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {modules.map((module) => (
          <a
            key={module.id}
            data-theme={module.color}
            href={moduleHref(module.id)}
            className="flex min-h-40 items-start gap-3 rounded-[1.75rem] border border-module-line bg-module-soft p-5 text-module-ink hover:border-module sm:gap-5 sm:p-6"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-module text-white">
              <Layers aria-hidden="true" size={22} />
            </span>
            <span className="min-w-0 flex-1">
              {module.id === demoModuleId && <span className="mb-1 block text-xs font-bold text-module">GBS · Shared course</span>}
              <span className="block break-words text-lg font-extrabold leading-tight">{module.courseTitle}</span>
              <span className="mt-2 block text-sm text-module-muted">
                {module.topics.length} {module.topics.length === 1 ? 'chapter' : 'chapters'}
                {module.uploads.some(isPending) && ' · Processing PDF'}
              </span>
            </span>
            <ArrowRight aria-hidden="true" size={19} className="mt-2 shrink-0 text-module" />
          </a>
        ))}
      </div>
    </section>
  );
}
