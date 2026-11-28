import rawDemo from '../data/demo.json';
import { initializeDemoTopics, type CourseData } from './hlr';

export const demoModuleId = 'operating-systems';
const storageKey = 'ace.modules.v1';

export const moduleColors = ['iris', 'ocean', 'plum', 'rust'] as const;
type ModuleColor = (typeof moduleColors)[number];

export interface StudyModule extends CourseData {
  id: string;
  color: ModuleColor;
  xp: number;
  streak: number;
}

export function createDemoModule(): StudyModule {
  return {
    ...rawDemo,
    id: demoModuleId,
    color: 'iris',
    topics: initializeDemoTopics(rawDemo.topics),
    xp: 140,
    streak: 4,
  };
}

export function readModules(): StudyModule[] {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const modules: StudyModule[] = JSON.parse(saved);
      if (Array.isArray(modules) && modules.some((module) => module.id === demoModuleId)) return modules;
    }
  } catch {
    // The module library still works when storage is unavailable.
  }
  return [createDemoModule()];
}

export function saveModules(modules: StudyModule[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(modules));
  } catch {
    // Keep the current session usable even if the browser cannot save it.
  }
}

export function moduleHref(id: string) {
  return `#/modules/${id}`;
}

export function readModuleId() {
  return /^#\/modules\/([a-z0-9-]+)\/?$/.exec(window.location.hash)?.[1] ?? null;
}
