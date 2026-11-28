import type { Confidence } from './hlr';
import { isDevSandbox } from './studyClock';

export type Account = { username: string };
export type Course = { courseId: string; title: string };
export type SubtopicRef = { title: string; questionIds: string[] };
export type UnitRef = { unitId: string; title: string; slideRange: string; questionCount?: number; subtopics?: SubtopicRef[] };

export type Upload = {
  uploadId: string;
  filename: string;
  status: 'queued' | 'processing' | 'ready' | 'failed' | 'deleting';
  error?: string;
  units?: UnitRef[];
};

export type Review = { questionId: string; correct: boolean; confidence: Confidence; subtopic?: string };
export type Attempt = {
  attemptId: string;
  uploadId: string;
  unitId: string;
  earned: number;
  possible: number;
  completedAt: string;
  reviews?: Review[];
  sessionId?: string;
  sessionComplete?: boolean;
};

export type CourseDetail = Course & { uploads: Upload[]; attempts: Attempt[] };
export type Unit = UnitRef & {
  summary: string;
  questions: { id: string; question: string; options: string[]; subtopic?: string }[];
};
export type StudyExplanation = {
  answer: string;
  citations: { page: number; quote: string; kind?: 'verified' | 'related' }[];
  document: { name: string; path: string } | null;
};

export type AnswerIssue = {
  quote: string;
  reason: string;
  correction: string;
};

export type AnswerFeedback = {
  correct: boolean;
  correctIndex: number | null;
  answer: string;
  explanation: string;
  issues?: AnswerIssue[];
  reviewAttempt?: Attempt;
};

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = import.meta.env.DEV && isDevSandbox()
    ? (await import('../dev/sandboxApi')).sandboxFetch(path, options)
    : await fetch(`/api${path}`, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(typeof body?.detail === 'string' ? body.detail : 'The course server could not complete the request.', response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}

export function post(body?: unknown): RequestInit {
  if (body === undefined) return { method: 'POST' };
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export function errorMessage(error: unknown) {
  return error instanceof ApiError ? error.message : 'Could not reach the course server. Try again.';
}

export function coursePath(id: string) {
  return `/courses/${encodeURIComponent(id)}`;
}

export function renameCourse(id: string, title: string): Promise<Course> {
  return api<Course>(coursePath(id), { ...post({ title }), method: 'PATCH' });
}

export function unitPath(courseId: string, uploadId: string, unitId: string) {
  return `${coursePath(courseId)}/units/${encodeURIComponent(uploadId)}/${encodeURIComponent(unitId)}`;
}

export function isPending(upload: Upload) {
  return upload.status === 'queued' || upload.status === 'processing';
}
