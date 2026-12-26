import type {
  ConcreteDifficulty,
  QuestionType,
  QuizAttemptRecord,
  QuizQuestion,
} from '../../types';

export interface MetricBreakdown {
  key: string;
  label: string;
  answered: number;
  correctScore: number;
  accuracy: number;
  limitedSample: boolean;
}

export interface TrendPoint {
  attemptId: string;
  timestamp: number;
  accuracy: number;
  scoreLabel: string;
  answered: number;
}

export interface AnalyticsSummary {
  totalAttempts: number;
  completedAttempts: number;
  totalAnswered: number;
  overallAccuracy: number;
  totalTimeSeconds: number;
  byTopic: MetricBreakdown[];
  byChapter: MetricBreakdown[];
  byType: MetricBreakdown[];
  byDifficulty: MetricBreakdown[];
  weakTopics: MetricBreakdown[];
  trend: TrendPoint[];
  repeatedMistakeQuestionIds: string[];
  recommendedAdaptiveDifficulty: ConcreteDifficulty;
  hasSufficientAdaptiveData: boolean;
}

export function computeAnalytics(
  attempts: QuizAttemptRecord[],
  questions: QuizQuestion[]
): AnalyticsSummary {
  const questionMap = new Map<string, QuizQuestion>();
  for (const q of questions) {
    questionMap.set(q.id, q);
  }

  const completedAttempts = attempts.filter((a) => a.status === 'completed');
  let totalAnswered = 0;
  let totalScoreSum = 0;
  let totalTimeSeconds = 0;

  const topicMap = new Map<string, { answered: number; score: number }>();
  const chapterMap = new Map<string, { answered: number; score: number }>();
  const typeMap = new Map<string, { answered: number; score: number }>();
  const diffMap = new Map<string, { answered: number; score: number }>();
  const missCountMap = new Map<string, number>();

  const bump = (
    map: Map<string, { answered: number; score: number }>,
    key: string,
    score: number
  ) => {
    const prev = map.get(key) || { answered: 0, score: 0 };
    prev.answered += 1;
    prev.score += score;
    map.set(key, prev);
  };

  for (const attempt of attempts) {
    totalTimeSeconds += attempt.elapsedSeconds || 0;
    for (const ans of Object.values(attempt.answers)) {
      if (!ans.submitted || ans.gradingSource === 'pending') continue;
      const q = questionMap.get(ans.questionId);
      totalAnswered += 1;
      totalScoreSum += ans.score;

      if (!ans.isCorrect) {
        missCountMap.set(ans.questionId, (missCountMap.get(ans.questionId) || 0) + 1);
      }

      if (q) {
        bump(topicMap, q.topic || 'General', ans.score);
        if (q.chapterTitle) bump(chapterMap, q.chapterTitle, ans.score);
        bump(typeMap, q.type, ans.score);
        bump(diffMap, q.difficulty, ans.score);
      }
    }
  }

  const toBreakdown = (
    map: Map<string, { answered: number; score: number }>
  ): MetricBreakdown[] =>
    Array.from(map.entries())
      .map(([key, stat]) => ({
        key,
        label: key,
        answered: stat.answered,
        correctScore: stat.score,
        accuracy: stat.answered > 0 ? Math.round((stat.score / stat.answered) * 100) : 0,
        limitedSample: stat.answered < 3,
      }))
      .sort((a, b) => a.accuracy - b.accuracy || b.answered - a.answered);

  const byTopic = toBreakdown(topicMap);
  const byChapter = toBreakdown(chapterMap);
  const byType = toBreakdown(typeMap) as (MetricBreakdown & { key: QuestionType })[];
  const byDifficulty = toBreakdown(diffMap);

  const weakTopics = byTopic.filter((t) => t.accuracy < 70).slice(0, 6);

  const trend: TrendPoint[] = [...completedAttempts]
    .sort((a, b) => (a.completedAt || a.startedAt) - (b.completedAt || b.startedAt))
    .map((a) => ({
      attemptId: a.id,
      timestamp: a.completedAt || a.startedAt,
      accuracy: Math.round(a.scorePercent),
      scoreLabel: `${Math.round(a.scorePercent)}%`,
      answered: a.totalCount,
    }));

  const repeatedMistakeQuestionIds = Array.from(missCountMap.entries())
    .filter(([, count]) => count >= 2)
    .map(([id]) => id);

  const overallAccuracy =
    totalAnswered > 0 ? Math.round((totalScoreSum / totalAnswered) * 100) : 0;

  const hasSufficientAdaptiveData = totalAnswered >= 5;
  let recommendedAdaptiveDifficulty: ConcreteDifficulty = 'medium';
  if (hasSufficientAdaptiveData) {
    if (overallAccuracy >= 82) recommendedAdaptiveDifficulty = 'hard';
    else if (overallAccuracy < 52) recommendedAdaptiveDifficulty = 'easy';
    else recommendedAdaptiveDifficulty = 'medium';
  }

  return {
    totalAttempts: attempts.length,
    completedAttempts: completedAttempts.length,
    totalAnswered,
    overallAccuracy,
    totalTimeSeconds,
    byTopic,
    byChapter,
    byType,
    byDifficulty,
    weakTopics,
    trend,
    repeatedMistakeQuestionIds,
    recommendedAdaptiveDifficulty,
    hasSufficientAdaptiveData,
  };
}
