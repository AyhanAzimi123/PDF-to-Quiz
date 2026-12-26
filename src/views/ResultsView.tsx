import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import type { QuizAttemptRecord, QuizQuestion, QuizRecord } from '../types';
import { useI18n } from '../i18n';
import { cn } from '../utils/cn';
import { BidiText, Button, Card, EmptyState, ProgressBar } from '../components/ui/Primitives';

interface ResultsViewProps {
  attempt: QuizAttemptRecord | null;
  quiz: QuizRecord | null;
  questions: QuizQuestion[];
  onOverrideScore: (questionId: string, score: number) => Promise<void>;
  onRetryIncorrect: () => void;
  onRetakeQuiz: () => void;
  onOpenPdfPage: (docId: string, page: number) => void;
  onOpenAnalytics: () => void;
  onOpenRevision: () => void;
}

export const ResultsView: React.FC<ResultsViewProps> = ({
  attempt,
  quiz,
  questions,
  onOverrideScore,
  onRetryIncorrect,
  onRetakeQuiz,
  onOpenPdfPage,
  onOpenAnalytics,
  onOpenRevision,
}) => {
  const { t, fmtNum, fmtPct, fmtDuration } = useI18n();
  const [filter, setFilter] = useState<'all' | 'incorrect' | 'correct' | 'flagged'>('all');

  const filtered = useMemo(() => {
    if (!attempt) return [];
    return questions.filter((q) => {
      const a = attempt.answers[q.id];
      if (filter === 'incorrect') return !a?.isCorrect;
      if (filter === 'correct') return Boolean(a?.isCorrect);
      if (filter === 'flagged') return Boolean(a?.flagged);
      return true;
    });
  }, [attempt, questions, filter]);

  if (!attempt || !quiz) {
    return (
      <EmptyState
        icon={<BarChart3 className="h-6 w-6" />}
        title={t.results.title}
        description={t.results.noResults}
      />
    );
  }

  const incorrectCount = Math.max(0, attempt.totalCount - attempt.correctCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            {t.results.title}
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{quiz.title}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {incorrectCount > 0 && (
            <Button variant="primary" size="sm" onClick={onRetryIncorrect}>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t.results.retryIncorrect}</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onRetakeQuiz}>
            {t.results.retakeQuiz}
          </Button>
          <Button variant="ghost" size="sm" onClick={onOpenAnalytics}>
            {t.results.openAnalytics}
          </Button>
          <Button variant="ghost" size="sm" onClick={onOpenRevision}>
            {t.results.openRevision}
          </Button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.results.scoreLabel}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
            {fmtPct(attempt.scorePercent)}
          </div>
          <ProgressBar
            value={attempt.scorePercent}
            className="mt-3"
            tone={attempt.scorePercent >= 75 ? 'success' : attempt.scorePercent >= 50 ? 'warning' : 'danger'}
          />
        </Card>
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.results.correctCount}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#059669] dark:text-[#34D399]">
            {fmtNum(attempt.correctCount)}
          </div>
        </Card>
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.results.incorrectCount}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#DC2626] dark:text-[#F87171]">
            {fmtNum(incorrectCount)}
          </div>
        </Card>
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.results.timeSpent}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
            {fmtDuration(attempt.elapsedSeconds)}
          </div>
        </Card>
      </div>

      {/* Filter Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          {t.results.reviewQuestions}
        </h3>
        <div className="inline-flex rounded-lg bg-[#E8ECF2] dark:bg-[#1A1E28] p-1 gap-1">
          {(['all', 'incorrect', 'correct', 'flagged'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                filter === f
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#13161E] dark:text-[#F1F5F9]'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              )}
            >
              {f === 'all'
                ? t.results.filterAll
                : f === 'incorrect'
                  ? t.results.filterIncorrect
                  : f === 'correct'
                    ? t.results.filterCorrect
                    : t.results.filterFlagged}
            </button>
          ))}
        </div>
      </div>

      {/* Question Breakdown List */}
      <div className="space-y-3">
        {filtered.map((q) => {
          const rec = attempt.answers[q.id];
          const isOpenEnded = q.type === 'short_answer' || q.type === 'essay';
          return (
            <Card key={q.id}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <div className="flex items-center gap-2">
                  {rec?.isCorrect ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#059669] dark:text-[#34D399]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t.quiz.correct}
                    </span>
                  ) : rec && rec.score > 0 ? (
                    <span className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                      {t.quiz.partial} ({fmtPct(rec.score * 100)})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#DC2626] dark:text-[#F87171]">
                      <XCircle className="h-3.5 w-3.5" />
                      {t.quiz.incorrect}
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{t.questionTypes[q.type]}</span>
                  <span aria-hidden="true">·</span>
                  <span>{q.topic}</span>
                </div>
                {q.documentId && q.sourcePages[0] && (
                  <button
                    type="button"
                    onClick={() => onOpenPdfPage(q.documentId!, q.sourcePages[0])}
                    className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>
                      {t.results.sourceRef} {t.common.page} {fmtNum(q.sourcePages[0])}
                    </span>
                  </button>
                )}
              </div>

              <p className="mt-3 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                <BidiText text={q.prompt} />
              </p>

              <div className="mt-3 space-y-1.5 text-xs text-[#475569] dark:text-[#CBD5E1]">
                <div>
                  <strong className="font-semibold">{t.quiz.correctAnswerLabel}: </strong>
                  <BidiText
                    text={
                      typeof q.correctAnswer === 'boolean'
                        ? q.correctAnswer
                          ? t.quiz.trueLabel
                          : t.quiz.falseLabel
                        : typeof q.correctAnswer === 'object'
                          ? JSON.stringify(q.correctAnswer)
                          : String(q.correctAnswer)
                    }
                  />
                </div>
                {q.explanation && (
                  <p className="leading-relaxed">
                    <BidiText text={q.explanation} />
                  </p>
                )}
              </div>

              {isOpenEnded && (
                <div className="mt-3 pt-3 border-t border-[#E3E7EE] dark:border-[#232836] flex flex-wrap items-center gap-2">
                  <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {t.quiz.manualOverride}:
                  </span>
                  <Button variant="secondary" size="sm" onClick={() => void onOverrideScore(q.id, 1)}>
                    {t.results.markCorrect}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => void onOverrideScore(q.id, 0.5)}>
                    {t.results.markPartial}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => void onOverrideScore(q.id, 0)}>
                    {t.results.markIncorrect}
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
};
