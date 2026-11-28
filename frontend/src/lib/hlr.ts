export type Confidence = 'guess' | 'unsure' | 'sure';

export interface Question {
  id: string;
  prompt: string;
  options: string[];
  subtopic?: string;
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
  questionCount?: number;
}

export function getQuestionProgress(topic: Topic) {
  const total = topic.questionCount ?? topic.questions.length;
  const learned = Math.min(total, topic.learnedQuestionIds?.length ?? 0);
  return { total, learned };
}

export interface HlrUpdateResult {
  updatedTopic: Topic;
  oldHalfLife: number;
  newHalfLife: number;
  diagnosis: 'mastered' | 'lucky_guess' | 'critical_gap' | 'needs_review';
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
