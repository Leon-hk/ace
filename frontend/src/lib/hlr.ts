export type Confidence = 'guess' | 'unsure' | 'sure';

export interface Question {
  id: string;
  type: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface Topic {
  id: string;
  title: string;
  examWeight: number;
  slideShare: number;
  halfLifeHours: number;
  lastPracticed: number;
  reps: number;
  questions: Question[];
  learnedQuestionIds?: string[];
}

export interface CourseData {
  courseTitle: string;
  topics: Topic[];
}

export interface HlrUpdateResult {
  updatedTopic: Topic;
  oldHalfLife: number;
  newHalfLife: number;
  diagnosis: 'mastered' | 'lucky_guess' | 'critical_gap' | 'needs_review';
}

// Normalisiert Demo-Timestamps relativ zu "jetzt", damit der Startzustand lebendig aussieht
export function initializeDemoTopics(topics: Topic[]): Topic[] {
  const now = Date.now();
  const hoursAgoPresets = [3, 10, 14, 11];
  return topics.map((t, idx) => ({
    ...t,
    lastPracticed: now - (hoursAgoPresets[idx] ?? 8) * 3600 * 1000,
  }));
}

// Duolingo Half-Life Regression: p = 2^(-delta_t / h)
export function getRecallProbability(topic: Topic, simulatedNow: number): number {
  if (topic.lastPracticed === 0) return 0;
  const deltaHours = Math.max(0, (simulatedNow - topic.lastPracticed) / (1000 * 3600));
  return Math.pow(2, -deltaHours / topic.halfLifeHours);
}

export function isReviewDue(topic: Topic, now: number): boolean {
  return topic.lastPracticed > 0 && getRecallProbability(topic, now) <= 0.5;
}

// Gewichtete Klausur-Bereitschaft über alle Themen (Exam Weight * Recall)
export function getExamReadiness(topics: Topic[], simulatedNow: number): number {
  const totalWeight = topics.reduce((sum, t) => sum + t.examWeight, 0) || 1;
  const weightedSum = topics.reduce(
    (sum, t) => sum + t.examWeight * getRecallProbability(t, simulatedNow),
    0
  );
  return weightedSum / totalWeight;
}

// Aktualisiert Halbwertszeit inkl. Metakognition ("Illusion of Competence")
export function updateTopicHlr(
  topic: Topic,
  isCorrect: boolean,
  confidence: Confidence,
  simulatedNow: number
): HlrUpdateResult {
  let score = 0;
  let diagnosis: HlrUpdateResult['diagnosis'] = 'needs_review';

  if (isCorrect) {
    if (confidence === 'sure') {
      score = 1.2;
      diagnosis = 'mastered';
    } else if (confidence === 'unsure') {
      score = 0.6;
      diagnosis = 'mastered';
    } else {
      score = 0.15;
      diagnosis = 'lucky_guess';
    }
  } else {
    if (confidence === 'sure') {
      score = -1.5;
      diagnosis = 'critical_gap';
    } else if (confidence === 'unsure') {
      score = -0.8;
      diagnosis = 'needs_review';
    } else {
      score = -0.4;
      diagnosis = 'needs_review';
    }
  }

  const learningRate = 0.8;
  const newHalfLife = Number(
    Math.max(1, topic.halfLifeHours * Math.pow(2, learningRate * score)).toFixed(1)
  );

  return {
    oldHalfLife: topic.halfLifeHours,
    newHalfLife,
    diagnosis,
    updatedTopic: {
      ...topic,
      halfLifeHours: newHalfLife,
      lastPracticed: simulatedNow,
      reps: topic.reps + 1,
    },
  };
}