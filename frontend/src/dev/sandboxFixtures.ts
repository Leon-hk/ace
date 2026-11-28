import demo from '../data/demo.json';
import type { Unit } from '../lib/studyApi';

export interface SandboxQuestion {
  id: string;
  question: string;
  subtopic: string;
  options: string[];
  correctIndex: number | null;
  answer: string;
  explanation: string;
}

const originals: SandboxQuestion[] = demo.topics.flatMap((topic) =>
  topic.questions.map((question) => ({
    id: question.id,
    question: question.prompt,
    subtopic: topic.title,
    options: question.options,
    correctIndex: question.correctIndex,
    answer: question.options[question.correctIndex],
    explanation: question.explanation,
  })),
);

const extra = [
  { question: 'Which operating system component can execute privileged instructions?', options: ['An ordinary application', 'The kernel'], correctIndex: 1, explanation: 'The kernel runs with elevated privileges.' },
  { question: 'Which component chooses the next runnable task?', options: ['The scheduler', 'The file picker'], correctIndex: 0, explanation: 'The scheduler selects the next task to run.' },
  { question: 'What happens on a page fault?', options: ['The processor signals that it cannot complete the memory access as-is', 'A thread always finishes'], correctIndex: 0, explanation: 'A page fault transfers control to the operating system.' },
  { question: 'What is mutual exclusion meant to prevent?', options: ['Threads entering the same critical section together', 'Two files having the same extension'], correctIndex: 0, explanation: 'Mutual exclusion allows a single participant in a critical section.' },
].map((question, index): SandboxQuestion => ({
  ...question, id: `extra-${index}`, subtopic: index < 2 ? 'Kernel and scheduling' : 'Memory and coordination',
  answer: question.options[question.correctIndex],
}));

const text: SandboxQuestion = {
  id: 'written', question: 'What does CPU stand for?', subtopic: 'Kernel and scheduling',
  options: [], correctIndex: null, answer: 'Central Processing Unit',
  explanation: 'Central Processing Unit is the full expansion of CPU.',
};

function makeUnit(unitId: string, title: string, bank: SandboxQuestion[]) {
  const topics = new Map<string, string[]>();
  for (const question of bank) {
    const ids = topics.get(question.subtopic) ?? [];
    ids.push(question.id);
    topics.set(question.subtopic, ids);
  }
  const summary = '## Sandbox study summary\n\nUse these sample cards to review **operating systems**, scheduling, and memory.\n\n- Think about the question before answering.\n- Use the dev controls to simulate review timing.';
  return {
    unitId, title, slideRange: '1-12', questionCount: bank.length, summary,
    subtopics: [...topics].map(([title, questionIds]) => ({ title, questionIds })),
    questions: bank,
  };
}

const units = [
  makeUnit('chapter-one', 'Operating systems fundamentals', [...originals, ...extra, text]),
  makeUnit('chapter-two', 'Scheduling and memory', [...extra, ...originals.slice(2), text]),
];

export const sandboxUnitRefs = units.map(({ questions, summary, ...unit }) => unit);

export function sandboxUnit(unitId: string): Unit | undefined {
  const unit = units.find((entry) => entry.unitId === unitId);
  if (!unit) return undefined;
  return { ...unit, questions: unit.questions.map(({ id, question, subtopic, options }) => ({ id, question, subtopic, options })) };
}

export function sandboxQuestion(unitId: string, questionId: string) {
  return units.find((unit) => unit.unitId === unitId)?.questions.find(({ id }) => id === questionId);
}
