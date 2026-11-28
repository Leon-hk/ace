import { studyNow } from '../lib/studyClock';
import type { AnswerFeedback, Attempt, CourseDetail, Review, Upload } from '../lib/studyApi';
import { sandboxQuestion, sandboxUnit, sandboxUnitRefs } from './sandboxFixtures';

const storageKey = 'ace.sandbox.data.v1';
const username = 'ace-local-sandbox';
export const sandboxDataEvent = 'ace-sandbox-data-change';

export type GradeMode = 'normal' | 'correct' | 'incorrect';
export type SandboxPreset = 'clean' | 'near-goal' | 'streak';

type SandboxUpload = Upload & { availableAt?: number };
type SandboxCourse = Omit<CourseDetail, 'uploads'> & { uploads: SandboxUpload[] };
type SandboxState = { signedIn: boolean; mode: GradeMode; courses: SandboxCourse[] };

function initialState(): SandboxState {
  return {
    signedIn: true,
    mode: 'normal',
    courses: [{
      courseId: 'gbs', title: 'Sandbox course', attempts: [],
      uploads: [{ uploadId: 'demo', filename: 'Sandbox curriculum', status: 'ready', units: sandboxUnitRefs }],
    }],
  };
}

function loadState(): SandboxState {
  try {
    const stored = sessionStorage.getItem(storageKey);
    return stored ? JSON.parse(stored) : initialState();
  } catch {
    return initialState();
  }
}

let state = loadState();

function saveState() {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Sandbox data remains available until the page reloads.
  }
  window.dispatchEvent(new Event(sandboxDataEvent));
}

export function getSandboxStats() {
  return { mode: state.mode, saved: state.courses.reduce((total, course) => total + course.attempts.length, 0) };
}

export function setSandboxGrade(mode: GradeMode) {
  state.mode = mode;
  saveState();
}

export function resetSandbox(preset: SandboxPreset) {
  state = initialState();
  const [course] = state.courses;
  const [unit] = sandboxUnitRefs;
  const questionIds = unit.subtopics.flatMap(({ questionIds }) => questionIds);

  function seed(count: number, daysAgo: number) {
    const at = new Date(studyNow());
    at.setDate(at.getDate() - daysAgo);
    if (daysAgo) at.setHours(12, 0, 0, 0);
    const sessionId = crypto.randomUUID();
    for (let index = 0; index < count; index += 1) {
      const questionId = questionIds[index];
      course.attempts.push({
        attemptId: crypto.randomUUID(),
        uploadId: 'demo',
        unitId: unit.unitId,
        earned: 1,
        possible: 1,
        completedAt: at.toISOString(),
        sessionId,
        sessionComplete: count === 10 && index === count - 1,
        reviews: [{ questionId, subtopic: sandboxQuestion(unit.unitId, questionId)?.subtopic, correct: true, confidence: 'sure' }],
      });
    }
  }

  if (preset === 'streak') seed(10, 1);
  if (preset !== 'clean') seed(9, 0);
  saveState();
}

function response(data: unknown, status = 200) {
  return Response.json(data, { status });
}

function failure(detail: string, status: number) {
  return response({ detail }, status);
}

function visibleUpload(upload: SandboxUpload): Upload {
  const { availableAt, ...entry } = upload;
  if (entry.status === 'processing' && availableAt !== undefined && Date.now() >= availableAt) {
    return { ...entry, status: 'ready', units: sandboxUnitRefs };
  }
  return entry;
}

function normalize(answer: string) {
  return answer.trim().toLowerCase().replace(/[.!?]+$/, '');
}

export function sandboxFetch(path: string, options?: RequestInit): Response {
  options?.signal?.throwIfAborted();
  const url = new URL(path, 'https://ace-sandbox.invalid');
  const method = options?.method ?? 'GET';
  const jsonBody = typeof options?.body === 'string' ? JSON.parse(options.body) : {};
  const [section, id, resource, uploadId, unitId, action] = url.pathname.split('/').slice(1).map(decodeURIComponent);

  if (section === 'auth') {
    if (id === 'me') return state.signedIn ? response({ username }) : failure('Sign in to continue.', 401);
    if (id === 'logout') {
      state.signedIn = false;
      saveState();
      return new Response(null, { status: 204 });
    }
    if (id === 'login' || id === 'register') {
      state.signedIn = true;
      saveState();
      return response({ username });
    }
  }

  if (!state.signedIn) return failure('Sign in to continue.', 401);
  if (section !== 'courses') return failure('This request is unavailable in the sandbox.', 404);

  if (!id) {
    if (method === 'POST') {
      const title = typeof jsonBody.title === 'string' ? jsonBody.title.trim() : '';
      if (!title) return failure('Enter a course name.', 422);
      const course = { courseId: crypto.randomUUID(), title };
      state.courses.push({ ...course, uploads: [], attempts: [] });
      saveState();
      return response(course, 201);
    }
    return response(state.courses.map(({ courseId, title }) => ({ courseId, title })));
  }

  const course = state.courses.find(({ courseId }) => courseId === id);
  if (!course) return failure('This course was not found.', 404);

  if (!resource) {
    if (method === 'PATCH') {
      const title = typeof jsonBody.title === 'string' ? jsonBody.title.trim() : '';
      if (!title) return failure('Enter a course name.', 422);
      course.title = title;
      saveState();
      return response({ courseId: id, title });
    }
    if (method === 'DELETE') {
      if (id === 'gbs') return failure('This shared course cannot be deleted.', 403);
      state.courses = state.courses.filter(({ courseId }) => courseId !== id);
      saveState();
      return new Response(null, { status: 204 });
    }
    return response({ ...course, uploads: course.uploads.map(visibleUpload) });
  }

  const upload = course.uploads.find((entry) => entry.uploadId === uploadId);
  if (resource === 'uploads') {
    if (method === 'PUT' && !upload && uploadId) {
      const entry: SandboxUpload = {
        uploadId, filename: url.searchParams.get('filename') || 'Sample.pdf', status: 'processing',
        availableAt: Date.now() + 1500,
      };
      course.uploads.push(entry);
      saveState();
      return response(visibleUpload(entry), 202);
    }
    if (method === 'DELETE') {
      course.uploads = course.uploads.filter((entry) => entry.uploadId !== uploadId);
      saveState();
      return new Response(null, { status: 204 });
    }
    if (upload) return response(visibleUpload(upload), 202);
  }

  if (resource !== 'units' || !upload || visibleUpload(upload).status !== 'ready' || !unitId) {
    return failure('This chapter was not found.', 404);
  }

  if (action === 'explain') {
    return response({
      answer: 'Here is a sample explanation from the sandbox: the scheduler chooses which runnable task gets CPU time next. If two tasks are ready, one can keep running while the other waits for its turn.',
      citations: [],
      document: null,
    });
  }

  if (action !== 'check') {
    const unit = sandboxUnit(unitId);
    return unit ? response(unit) : failure('This chapter was not found.', 404);
  }

  const question = sandboxQuestion(unitId, jsonBody.questionId);
  if (!question) return failure('This question was not found.', 404);
  const answer = jsonBody.answer;
  const skipped = jsonBody.skipped === true;
  if (skipped && question.correctIndex !== null) return failure('Only written questions can be skipped.', 422);
  if (typeof answer !== 'string' || (!skipped && !answer.trim())) return failure('Enter an answer first.', 422);

  const review = jsonBody.review;
  const previous = review && course.attempts.find(({ attemptId }) => attemptId === review.reviewId);
  const correct: boolean = previous ? Boolean(previous.earned) : !skipped && (state.mode === 'normal'
    ? question.correctIndex === null ? normalize(answer) === normalize(question.answer) : answer === String(question.correctIndex)
    : state.mode === 'correct');
  const feedback: AnswerFeedback = {
    correct, correctIndex: question.correctIndex, answer: question.answer, explanation: question.explanation,
  };
  if (question.correctIndex === null && !correct && !skipped) {
    feedback.issues = [{
      quote: answer,
      reason: 'This sandbox checks the expected term using a text match.',
      correction: question.answer,
    }];
  }
  if (previous) {
    feedback.reviewAttempt = previous;
  } else if (review && uploadId) {
    const entry: Review = {
      questionId: question.id, subtopic: question.subtopic, correct, confidence: review.confidence ?? 'unsure',
    };
    const attempt: Attempt = {
      attemptId: review.reviewId, uploadId, unitId, earned: Number(correct), possible: 1,
      completedAt: new Date(studyNow()).toISOString(),
      reviews: [entry], sessionId: review.sessionId,
      sessionComplete: Boolean(review.sessionComplete || (correct ? review.completeIfCorrect : review.completeIfIncorrect)),
    };
    course.attempts.unshift(attempt);
    saveState();
    feedback.reviewAttempt = attempt;
  }
  return response(feedback);
}
