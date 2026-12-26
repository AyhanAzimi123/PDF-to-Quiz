import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  Clock,
  Flag,
  HelpCircle,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  AIProviderSettings,
  QuizAttemptRecord,
  QuizQuestion,
  QuizRecord,
  UserAnswerRecord,
  UserAnswerValue,
} from '../types';
import { useI18n } from '../i18n';
import { repository } from '../db/repository';
import { keyVault } from '../services/ai/provider';
import { gradeAnswerDeterministically } from '../services/quiz/grader';
import {
  evaluateOpenEndedWithAi,
  generateSimilarQuestionWithAi,
  simplifyExplanationWithAi,
} from '../services/quiz/generator';
import { cn } from '../utils/cn';
import { BidiText, Button, Card, Dialog, EmptyState, ProgressBar } from '../components/ui/Primitives';
import { QuestionRenderer } from '../components/quiz/QuestionRenderer';

interface QuizViewProps {
  quiz: QuizRecord | null;
  questions: QuizQuestion[];
  attempt: QuizAttemptRecord | null;
  bookmarkedIds: Set<string>;
  providerSettings: AIProviderSettings;
  onAttemptChange: (attempt: QuizAttemptRecord) => Promise<void>;
  onCompleteQuiz: (attempt: QuizAttemptRecord) => Promise<void>;
  onToggleBookmark: (question: QuizQuestion) => Promise<void>;
  onOpenPdfPage: (docId: string, page: number) => void;
  onQuestionAdded: (q: QuizQuestion) => void;
  onGoToGenerator: () => void;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, desc?: string) => void;
}

export const QuizView: React.FC<QuizViewProps> = ({
  quiz,
  questions,
  attempt,
  bookmarkedIds,
  providerSettings,
  onAttemptChange,
  onCompleteQuiz,
  onToggleBookmark,
  onOpenPdfPage,
  onQuestionAdded,
  onGoToGenerator,
  onNotify,
}) => {
  const { t, isRtl, fmtNum, fmtDuration, language } = useI18n();
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [simplifiedMap, setSimplifiedMap] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<string>('');
  const [checkpointRevealed, setCheckpointRevealed] = useState<Record<number, boolean>>({});
  const [elapsed, setElapsed] = useState(attempt?.elapsedSeconds || 0);

  // Sync elapsed clock
  useEffect(() => {
    setElapsed(attempt?.elapsedSeconds || 0);
  }, [attempt?.id]);

  useEffect(() => {
    if (!attempt || attempt.status === 'completed') return;
    const id = window.setInterval(() => {
      setElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [attempt?.id, attempt?.status]);

  // Auto-submit on exam timer expiry
  const timeLimitSecs = (quiz?.timeLimitMinutes || 0) * 60;
  const remainingSecs = timeLimitSecs > 0 ? Math.max(0, timeLimitSecs - elapsed) : null;

  useEffect(() => {
    if (remainingSecs === 0 && timeLimitSecs > 0 && attempt && attempt.status === 'in_progress') {
      void finalizeQuiz();
    }
  }, [remainingSecs]);

  // Keyboard shortcuts (1-4 for MCQ, F for flag, Arrow keys)
  useEffect(() => {
    if (!quiz || !attempt || questions.length === 0) return;
    const currentQ = questions[attempt.currentIndex];
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (e.key === 'f' || e.key === 'F') {
        void toggleFlag(currentQ.id);
      } else if (['1', '2', '3', '4'].includes(e.key) && currentQ.type === 'multiple_choice') {
        const idx = Number(e.key) - 1;
        const opt = currentQ.options?.[idx];
        const existing = attempt.answers[currentQ.id];
        if (opt && !(quiz.feedbackMode === 'immediate' && existing?.submitted)) {
          void handleAnswerChange(currentQ.id, opt);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [quiz, attempt, questions]);

  if (!quiz || !attempt || questions.length === 0) {
    return (
      <EmptyState
        icon={<HelpCircle className="h-6 w-6" />}
        title={t.quiz.noActiveQuiz}
        description={t.generator.subtitle}
        actions={
          <Button variant="primary" onClick={onGoToGenerator}>
            {t.quiz.goToGenerator}
          </Button>
        }
      />
    );
  }

  const currentIdx = Math.max(0, Math.min(questions.length - 1, attempt.currentIndex));
  const currentQuestion = questions[currentIdx];
  const answerRecord: UserAnswerRecord = attempt.answers[currentQuestion.id] || {
    questionId: currentQuestion.id,
    value: null,
    flagged: false,
    submitted: false,
    score: 0,
    gradingSource: 'pending',
    answeredAt: Date.now(),
    timeSpentSeconds: 0,
  };

  const checkpointSize = Math.max(2, Math.ceil(questions.length / 2));
  const isExamMode = quiz.mode === 'exam';
  const showImmediateFeedback =
    !isExamMode && quiz.feedbackMode === 'immediate' && answerRecord.submitted;
  const isCheckpointQuestion =
    !isExamMode &&
    quiz.feedbackMode === 'checkpoint' &&
    (currentIdx + 1) % checkpointSize === 0 &&
    checkpointRevealed[Math.floor(currentIdx / checkpointSize)];
  const revealFeedbackNow = showImmediateFeedback || Boolean(isCheckpointQuestion);

  const persistAttempt = async (next: QuizAttemptRecord) => {
    const withTime = { ...next, elapsedSeconds: elapsed };
    await onAttemptChange(withTime);
  };

  const handleAnswerChange = async (value: UserAnswerValue, unitInput?: string) => {
    const updatedAns: UserAnswerRecord = {
      ...answerRecord,
      value,
      unitInput,
      answeredAt: Date.now(),
    };
    await persistAttempt({
      ...attempt,
      answers: { ...attempt.answers, [currentQuestion.id]: updatedAns },
    });
  };

  const toggleFlag = async (questionId: string) => {
    const prev = attempt.answers[questionId] || {
      questionId,
      value: null,
      flagged: false,
      submitted: false,
      score: 0,
      gradingSource: 'pending' as const,
      answeredAt: Date.now(),
      timeSpentSeconds: 0,
    };
    await persistAttempt({
      ...attempt,
      answers: {
        ...attempt.answers,
        [questionId]: { ...prev, flagged: !prev.flagged },
      },
    });
  };

  const handleCheckCurrentAnswer = async () => {
    const graded = gradeAnswerDeterministically(
      currentQuestion,
      answerRecord.value,
      answerRecord.unitInput
    );
    const updatedAns: UserAnswerRecord = {
      ...answerRecord,
      submitted: true,
      isCorrect: graded.isCorrect,
      score: graded.score,
      gradingSource: graded.gradingSource,
      answeredAt: Date.now(),
    };
    await persistAttempt({
      ...attempt,
      answers: { ...attempt.answers, [currentQuestion.id]: updatedAns },
    });
  };

  const handleRetryCurrent = async () => {
    const reset: UserAnswerRecord = {
      ...answerRecord,
      submitted: false,
      isCorrect: undefined,
      score: 0,
      gradingSource: 'pending',
    };
    await persistAttempt({
      ...attempt,
      answers: { ...attempt.answers, [currentQuestion.id]: reset },
    });
  };

  const canUseAiActions = () => {
    const isLocalReady =
      providerSettings.providerId === 'local_server' &&
      Boolean(providerSettings.localServerUrl && providerSettings.localServerModel);
    return isLocalReady || Boolean(keyVault.getKey());
  };

  const handleAiEvaluate = async () => {
    const apiKey = keyVault.getKey();
    if (!canUseAiActions()) {
      onNotify('warning', t.generator.noApiKeyTitle, t.generator.noApiKeyDesc);
      return;
    }
    setBusyAction('grade');
    try {
      const fb = await evaluateOpenEndedWithAi({
        question: currentQuestion,
        userAnswer: String(answerRecord.value ?? ''),
        apiKey,
        providerSettings,
        language,
      });
      const updatedAns: UserAnswerRecord = {
        ...answerRecord,
        submitted: true,
        score: fb.suggestedScore,
        isCorrect: fb.suggestedScore >= 0.75,
        gradingSource: 'ai',
        aiFeedback: fb,
      };
      await persistAttempt({
        ...attempt,
        answers: { ...attempt.answers, [currentQuestion.id]: updatedAns },
      });
    } catch (err) {
      onNotify('error', t.errors.genericError, err instanceof Error ? err.message : undefined);
    } finally {
      setBusyAction('');
    }
  };

  const handleSimplify = async () => {
    const apiKey = keyVault.getKey();
    if (!canUseAiActions()) {
      onNotify('warning', t.generator.noApiKeyTitle, t.generator.noApiKeyDesc);
      return;
    }
    setBusyAction('simplify');
    try {
      const text = await simplifyExplanationWithAi({
        question: currentQuestion,
        apiKey,
        providerSettings,
        language,
      });
      setSimplifiedMap((m) => ({ ...m, [currentQuestion.id]: text }));
    } catch (err) {
      onNotify('error', t.errors.genericError, err instanceof Error ? err.message : undefined);
    } finally {
      setBusyAction('');
    }
  };

  const handleGenerateSimilar = async () => {
    const apiKey = keyVault.getKey();
    if (!canUseAiActions()) {
      onNotify('warning', t.generator.noApiKeyTitle, t.generator.noApiKeyDesc);
      return;
    }
    setBusyAction('similar');
    try {
      const newQ = await generateSimilarQuestionWithAi({
        question: currentQuestion,
        apiKey,
        providerSettings,
        language,
      });
      await repository.addQuestionToQuiz(newQ);
      onQuestionAdded(newQ);
      onNotify('success', t.common.done, t.quiz.generateSimilar);
    } catch (err) {
      onNotify('error', t.errors.genericError, err instanceof Error ? err.message : undefined);
    } finally {
      setBusyAction('');
    }
  };

  const finalizeQuiz = async () => {
    const nextAnswers: Record<string, UserAnswerRecord> = { ...attempt.answers };
    let scoreSum = 0;
    let correctCount = 0;

    for (const q of questions) {
      const existing = nextAnswers[q.id];
      if (existing?.gradingSource === 'ai' || existing?.gradingSource === 'manual_override') {
        scoreSum += existing.score;
        if (existing.isCorrect) correctCount++;
        nextAnswers[q.id] = { ...existing, submitted: true };
        continue;
      }
      const val = existing?.value ?? null;
      const graded = gradeAnswerDeterministically(q, val, existing?.unitInput);
      nextAnswers[q.id] = {
        questionId: q.id,
        value: val,
        unitInput: existing?.unitInput,
        flagged: existing?.flagged ?? false,
        submitted: true,
        isCorrect: graded.isCorrect,
        score: graded.score,
        gradingSource: graded.gradingSource,
        answeredAt: existing?.answeredAt ?? Date.now(),
        timeSpentSeconds: existing?.timeSpentSeconds ?? 0,
      };
      scoreSum += graded.score;
      if (graded.isCorrect) correctCount++;
    }

    const finalAttempt: QuizAttemptRecord = {
      ...attempt,
      answers: nextAnswers,
      status: 'completed',
      completedAt: Date.now(),
      elapsedSeconds: elapsed,
      correctCount,
      totalCount: questions.length,
      scorePercent: questions.length > 0 ? Math.round((scoreSum / questions.length) * 100) : 0,
    };
    setConfirmSubmitOpen(false);
    await onCompleteQuiz(finalAttempt);
  };

  const unansweredCount = questions.filter((q) => {
    const a = attempt.answers[q.id];
    if (!a || a.value === null || a.value === undefined) return true;
    if (typeof a.value === 'string') return a.value.trim() === '';
    if (Array.isArray(a.value)) return a.value.every((v) => !String(v).trim());
    if (typeof a.value === 'object') return Object.keys(a.value).length === 0;
    return false;
  }).length;

  const isBookmarked = bookmarkedIds.has(currentQuestion.id);
  const progressPct = ((currentIdx + 1) / questions.length) * 100;

  return (
    <div className="space-y-5">
      {/* Quiz Top Bar */}
      <Card padded={false} className="px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {quiz.title}
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              <span>{t.generator.modeLabels[quiz.mode]}</span>
              <span aria-hidden="true">·</span>
              <span>
                {t.quiz.questionOf} {fmtNum(currentIdx + 1)} {t.common.of} {fmtNum(questions.length)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {remainingSecs !== null && (
              <div
                className={cn(
                  'inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums',
                  remainingSecs < 60
                    ? 'text-[#DC2626] dark:text-[#F87171]'
                    : 'text-[#0F172A] dark:text-[#F1F5F9]'
                )}
              >
                <Clock className="h-4 w-4" />
                <span>{fmtDuration(remainingSecs)}</span>
              </div>
            )}
            <Button variant="primary" size="sm" onClick={() => setConfirmSubmitOpen(true)}>
              {t.quiz.submitQuiz}
            </Button>
          </div>
        </div>
        <div className="mt-2.5">
          <ProgressBar value={progressPct} />
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Question Area */}
        <div className="lg:col-span-8 space-y-4">
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E3E7EE] dark:border-[#232836]">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <span>{t.questionTypes[currentQuestion.type]}</span>
                <span aria-hidden="true">·</span>
                <span>{t.generator.difficultyLabels[currentQuestion.difficulty]}</span>
                <span aria-hidden="true">·</span>
                <span>{currentQuestion.topic}</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void toggleFlag(currentQuestion.id)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer',
                    answerRecord.flagged
                      ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FDE68A]'
                      : 'text-[#64748B] hover:bg-[#F1F3F6] dark:text-[#94A3B8] dark:hover:bg-[#1A1E28]'
                  )}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{answerRecord.flagged ? t.quiz.flagged : t.quiz.flagForReview}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void onToggleBookmark(currentQuestion)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer',
                    isBookmarked
                      ? 'bg-[#EBF1FE] text-[#1D4ED8] dark:bg-[#1D4ED8]/20 dark:text-[#60A5FA]'
                      : 'text-[#64748B] hover:bg-[#F1F3F6] dark:text-[#94A3B8] dark:hover:bg-[#1A1E28]'
                  )}
                >
                  {isBookmarked ? (
                    <BookmarkCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Bookmark className="h-3.5 w-3.5" />
                  )}
                  <span>{isBookmarked ? t.quiz.bookmarked : t.quiz.bookmark}</span>
                </button>
              </div>
            </div>

            <div className="mt-5 text-base sm:text-lg font-medium text-[#0F172A] dark:text-[#F1F5F9] leading-relaxed">
              <BidiText text={currentQuestion.prompt} />
            </div>

            <div className="mt-6">
              <QuestionRenderer
                question={currentQuestion}
                value={answerRecord.value}
                unitInput={answerRecord.unitInput}
                disabled={revealFeedbackNow}
                onChange={(val, unit) => void handleAnswerChange(val, unit)}
              />
            </div>

            {/* Practice Mode Action Bar */}
            {!isExamMode && (
              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                {!revealFeedbackNow &&
                  (currentQuestion.type === 'short_answer' || currentQuestion.type === 'essay' ? (
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busyAction === 'grade' || !String(answerRecord.value || '').trim()}
                      onClick={() => void handleAiEvaluate()}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {busyAction === 'grade' ? t.quiz.gradingWithAi : t.quiz.gradeWithAi}
                      </span>
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleCheckCurrentAnswer()}
                    >
                      {t.quiz.submitAnswer}
                    </Button>
                  ))}

                {revealFeedbackNow && (
                  <Button variant="secondary" size="sm" onClick={() => void handleRetryCurrent()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t.quiz.retryQuestion}</span>
                  </Button>
                )}

                {quiz.feedbackMode === 'checkpoint' &&
                  (currentIdx + 1) % checkpointSize === 0 &&
                  !isCheckpointQuestion && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        setCheckpointRevealed((prev) => ({
                          ...prev,
                          [Math.floor(currentIdx / checkpointSize)]: true,
                        }))
                      }
                    >
                      {t.quiz.revealCheckpoint}
                    </Button>
                  )}
              </div>
            )}

            {/* Explanation & Source Reference Panel (NEVER shown in Exam Mode before submission) */}
            {revealFeedbackNow && (
              <div className="mt-6 rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-[#F8FAFC] dark:bg-[#0F1218] p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  {answerRecord.gradingSource === 'pending' ? (
                    <span className="text-[#B45309] dark:text-[#FBBF24]">
                      {t.quiz.pendingAiReview}
                    </span>
                  ) : answerRecord.isCorrect ? (
                    <span className="inline-flex items-center gap-1.5 text-[#059669] dark:text-[#34D399]">
                      <CheckCircle2 className="h-4 w-4" />
                      {t.quiz.correct}
                    </span>
                  ) : answerRecord.score > 0 ? (
                    <span className="text-[#B45309] dark:text-[#FBBF24]">
                      {t.quiz.partial} ({fmtNum(Math.round(answerRecord.score * 100))}%)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[#DC2626] dark:text-[#F87171]">
                      <XCircle className="h-4 w-4" />
                      {t.quiz.incorrect}
                    </span>
                  )}
                </div>

                <div className="text-xs text-[#475569] dark:text-[#CBD5E1]">
                  <strong className="font-semibold">{t.quiz.correctAnswerLabel}:</strong>{' '}
                  <BidiText
                    text={
                      typeof currentQuestion.correctAnswer === 'boolean'
                        ? currentQuestion.correctAnswer
                          ? t.quiz.trueLabel
                          : t.quiz.falseLabel
                        : typeof currentQuestion.correctAnswer === 'object'
                          ? JSON.stringify(currentQuestion.correctAnswer)
                          : String(currentQuestion.correctAnswer)
                    }
                  />
                </div>

                {currentQuestion.explanation && (
                  <p className="text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                    <BidiText text={currentQuestion.explanation} />
                  </p>
                )}

                {answerRecord.aiFeedback && (
                  <div className="space-y-2 border-t border-[#E3E7EE] dark:border-[#232836] pt-2.5 text-xs">
                    <p className="text-[#64748B] dark:text-[#94A3B8]">{t.quiz.aiGradeNote}</p>
                    <p className="text-[#334155] dark:text-[#CBD5E1]">
                      {answerRecord.aiFeedback.explanation}
                    </p>
                    {answerRecord.aiFeedback.missingConcepts.length > 0 && (
                      <div>
                        <span className="font-semibold">{t.quiz.missingConcepts}: </span>
                        {answerRecord.aiFeedback.missingConcepts.join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {currentQuestion.sourceExcerpt && (
                  <blockquote className="rounded-lg border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E] px-3 py-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                    <div className="font-semibold text-[#334155] dark:text-[#CBD5E1] mb-0.5">
                      {t.quiz.sourceExcerptLabel}
                    </div>
                    <BidiText text={currentQuestion.sourceExcerpt} />
                  </blockquote>
                )}

                {simplifiedMap[currentQuestion.id] && (
                  <div className="rounded-lg border border-[#1D4ED8]/20 bg-[#EBF1FE]/50 dark:bg-[#1D4ED8]/10 px-3 py-2 text-xs text-[#0F172A] dark:text-[#F1F5F9]">
                    <BidiText text={simplifiedMap[currentQuestion.id]} />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {currentQuestion.documentId && currentQuestion.sourcePages[0] && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        onOpenPdfPage(currentQuestion.documentId!, currentQuestion.sourcePages[0])
                      }
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>
                        {t.quiz.viewInPdf} ({t.common.page}{' '}
                        {fmtNum(currentQuestion.sourcePages[0])})
                      </span>
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyAction === 'simplify'}
                    onClick={() => void handleSimplify()}
                  >
                    {busyAction === 'simplify' ? t.quiz.explaining : t.quiz.explainSimply}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={busyAction === 'similar'}
                    onClick={() => void handleGenerateSimilar()}
                  >
                    {busyAction === 'similar' ? t.quiz.generatingSimilar : t.quiz.generateSimilar}
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Prev / Next Navigation */}
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="secondary"
              disabled={currentIdx === 0}
              onClick={() => void persistAttempt({ ...attempt, currentIndex: currentIdx - 1 })}
            >
              <ArrowLeft className={cn('h-4 w-4', isRtl && 'rotate-180')} />
              <span>{t.quiz.previous}</span>
            </Button>
            {currentIdx < questions.length - 1 ? (
              <Button
                variant="primary"
                onClick={() => void persistAttempt({ ...attempt, currentIndex: currentIdx + 1 })}
              >
                <span>{t.quiz.next}</span>
                <ArrowRight className={cn('h-4 w-4', isRtl && 'rotate-180')} />
              </Button>
            ) : (
              <Button variant="primary" onClick={() => setConfirmSubmitOpen(true)}>
                {t.quiz.submitQuiz}
              </Button>
            )}
          </div>
        </div>

        {/* Question Navigator Sidebar */}
        <Card className="lg:col-span-4">
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            {t.quiz.navigator}
          </h3>
          <div className="mt-3 grid grid-cols-5 sm:grid-cols-6 lg:grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const rec = attempt.answers[q.id];
              const isCurr = idx === currentIdx;
              const isFlag = rec?.flagged;
              const hasVal =
                rec &&
                rec.value !== null &&
                rec.value !== undefined &&
                (typeof rec.value === 'string' ? rec.value.trim() !== '' : true);

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => void persistAttempt({ ...attempt, currentIndex: idx })}
                  aria-label={`${t.common.question} ${idx + 1}`}
                  className={cn(
                    'relative h-10 rounded-lg border text-xs font-semibold tabular-nums transition-colors cursor-pointer',
                    isCurr
                      ? 'border-[#1D4ED8] bg-[#1D4ED8] text-white dark:border-[#3B82F6] dark:bg-[#3B82F6] dark:text-[#0B0D12]'
                      : isFlag
                        ? 'border-[#D97706] bg-[#FEF3C7] text-[#92400E] dark:bg-[#451A03] dark:text-[#FDE68A]'
                        : !isExamMode && rec?.submitted
                          ? rec.isCorrect
                            ? 'border-[#059669]/40 bg-[#D1FAE5] text-[#065F46] dark:bg-[#064E3B]/40 dark:text-[#6EE7B7]'
                            : 'border-[#DC2626]/40 bg-[#FEE2E2] text-[#991B1B] dark:bg-[#450A0A]/40 dark:text-[#FCA5A5]'
                          : hasVal
                            ? 'border-[#1D4ED8]/40 bg-[#EBF1FE] text-[#1D4ED8] dark:bg-[#1D4ED8]/20 dark:text-[#60A5FA]'
                            : 'border-[#E3E7EE] bg-white text-[#475569] dark:border-[#232836] dark:bg-[#0F1218] dark:text-[#94A3B8]'
                  )}
                >
                  {fmtNum(idx + 1)}
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Submit Confirmation Dialog */}
      <Dialog
        open={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        title={t.quiz.submitConfirmTitle}
        description={t.quiz.submitConfirmDesc}
        closeLabel={t.common.close}
      >
        <div className="space-y-4">
          {unansweredCount > 0 && (
            <p className="text-sm font-medium text-[#B45309] dark:text-[#FBBF24] tabular-nums">
              {fmtNum(unansweredCount)} {t.quiz.unansweredWarning}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirmSubmitOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button variant="primary" onClick={() => void finalizeQuiz()}>
              {t.quiz.submitQuiz}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
