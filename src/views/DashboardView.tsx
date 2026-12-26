import React from 'react';
import {
  ArrowRight,
  BookOpen,
  FilePlus2,
  FolderOpen,
  PlayCircle,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import type {
  AppView,
  DocumentRecord,
  QuizAttemptRecord,
  QuizRecord,
} from '../types';
import type { AnalyticsSummary } from '../services/analytics/engine';
import { useI18n } from '../i18n';
import { cn } from '../utils/cn';
import { Button, Card, ProgressBar } from '../components/ui/Primitives';

interface DashboardViewProps {
  documents: DocumentRecord[];
  quizzes: QuizRecord[];
  attempts: QuizAttemptRecord[];
  analytics: AnalyticsSummary;
  onNavigate: (view: AppView) => void;
  onOpenReader: (docId: string) => void;
  onStartGenerator: (docId?: string) => void;
  onContinueAttempt: (attempt: QuizAttemptRecord) => void;
  onUploadClick: () => void;
  onLoadSamplePdf: () => void;
  isLoadingSample: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  documents,
  quizzes,
  attempts,
  analytics,
  onNavigate,
  onOpenReader,
  onStartGenerator,
  onContinueAttempt,
  onUploadClick,
  onLoadSamplePdf,
  isLoadingSample,
}) => {
  const { t, isRtl, fmtNum, fmtPct, fmtDate } = useI18n();
  const isFirstTime = documents.length === 0 && quizzes.length === 0 && attempts.length === 0;
  const lastInProgress = attempts.find((a) => a.status === 'in_progress');
  const recentAttempts = attempts.slice(0, 5);
  const recentDocs = documents.slice(0, 4);

  const quizById = new Map<string, QuizRecord>();
  quizzes.forEach((q) => quizById.set(q.id, q));

  if (isFirstTime) {
    return (
      <div className="space-y-8">
        {/* Clean Hero Onboarding */}
        <section className="rounded-2xl border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E] px-6 py-10 sm:px-10 sm:py-14">
          <div className="max-w-2xl">
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] text-balance leading-tight">
              {t.dashboard.emptyTitle}
            </h2>
            <p className="mt-4 text-base text-[#475569] dark:text-[#94A3B8] leading-relaxed">
              {t.dashboard.emptyDescription}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="lg" onClick={onUploadClick}>
                <Upload className="h-4 w-4" />
                <span>{t.dashboard.uploadPdf}</span>
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={onLoadSamplePdf}
                disabled={isLoadingSample}
              >
                <FilePlus2 className="h-4 w-4" />
                <span>{isLoadingSample ? t.common.loading : t.dashboard.loadSamplePdf}</span>
              </Button>
              <Button variant="ghost" size="lg" onClick={() => onNavigate('providers')}>
                <span>{t.nav.providers}</span>
                <ArrowRight className={cn('h-4 w-4', isRtl && 'rotate-180')} />
              </Button>
            </div>
          </div>
        </section>

        {/* Three Editorial Workflow Steps */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <Card>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.dashboard.emptySteps.step1Title}
            </h3>
            <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              {t.dashboard.emptySteps.step1Desc}
            </p>
          </Card>
          <Card>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.dashboard.emptySteps.step2Title}
            </h3>
            <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              {t.dashboard.emptySteps.step2Desc}
            </p>
          </Card>
          <Card>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.dashboard.emptySteps.step3Title}
            </h3>
            <p className="mt-2 text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              {t.dashboard.emptySteps.step3Desc}
            </p>
          </Card>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header Row with Single Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            {t.dashboard.title}
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.dashboard.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="primary" size="md" onClick={() => onStartGenerator()}>
            <Wand2 className="h-4 w-4" />
            <span>{t.dashboard.primaryAction}</span>
          </Button>
          <Button variant="secondary" size="md" onClick={onUploadClick}>
            <Upload className="h-4 w-4" />
            <span>{t.dashboard.uploadPdf}</span>
          </Button>
        </div>
      </div>

      {/* Measured KPI Row (Unfabricated, Real IndexedDB Values) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            {t.dashboard.stats.documents}
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {fmtNum(documents.length)}
          </div>
        </Card>
        <Card>
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            {t.dashboard.stats.quizzes}
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {fmtNum(quizzes.length)}
          </div>
        </Card>
        <Card>
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            {t.dashboard.stats.answered}
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {fmtNum(analytics.totalAnswered)}
          </div>
        </Card>
        <Card>
          <div className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            {t.dashboard.stats.accuracy}
          </div>
          <div className="mt-2 text-2xl font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
            {analytics.totalAnswered > 0 ? fmtPct(analytics.overallAccuracy) : '—'}
          </div>
        </Card>
      </section>

      {/* Secondary Quick Actions */}
      <div className="flex flex-wrap items-center gap-2.5 border-y border-[#E3E7EE] dark:border-[#232836] py-3">
        <Button variant="ghost" size="sm" onClick={() => onNavigate('library')}>
          <FolderOpen className="h-4 w-4" />
          <span>{t.dashboard.openLibrary}</span>
        </Button>
        {lastInProgress && (
          <Button variant="ghost" size="sm" onClick={() => onContinueAttempt(lastInProgress)}>
            <PlayCircle className="h-4 w-4" />
            <span>{t.dashboard.continueLastQuiz}</span>
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => onNavigate('revision')}>
          <RotateCcw className="h-4 w-4" />
          <span>{t.dashboard.reviewMistakes}</span>
        </Button>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Documents + Recent Activity */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                {t.dashboard.recentDocuments}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('library')}
                className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                {t.common.view}
              </button>
            </div>
            {recentDocs.length === 0 ? (
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">{t.library.emptyDesc}</p>
            ) : (
              <div className="divide-y divide-[#E3E7EE] dark:divide-[#232836]">
                {recentDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        {doc.title}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                        <span className="tabular-nums">
                          {fmtNum(doc.pageCount)} {t.common.pages}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{fmtDate(doc.updatedAt)}</span>
                        {doc.lowTextPages.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#B45309] dark:text-[#FBBF24]">
                              {fmtNum(doc.lowTextPages.length)} {t.library.ocrNeededPages}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button variant="secondary" size="sm" onClick={() => onOpenReader(doc.id)}>
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{t.library.openReader}</span>
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => onStartGenerator(doc.id)}>
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{t.library.generateQuiz}</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-4">
              {t.dashboard.recentActivity}
            </h3>
            {recentAttempts.length === 0 ? (
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                {t.dashboard.noActivityYet}
              </p>
            ) : (
              <div className="divide-y divide-[#E3E7EE] dark:divide-[#232836]">
                {recentAttempts.map((attempt) => {
                  const quiz = quizById.get(attempt.quizId);
                  return (
                    <div
                      key={attempt.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                          {quiz?.title || t.nav.quiz}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                          <span>{t.generator.modeLabels[attempt.mode]}</span>
                          <span aria-hidden="true">·</span>
                          <span>{fmtDate(attempt.completedAt || attempt.startedAt, true)}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {attempt.status === 'completed' ? (
                          <span className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                            {fmtPct(attempt.scorePercent)}
                          </span>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => onContinueAttempt(attempt)}
                          >
                            {t.common.continue}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Weak Topics & Recommended Revision */}
        <div className="space-y-6">
          <Card>
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.dashboard.weakTopics}
            </h3>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              {t.dashboard.weakTopicsHint}
            </p>
            <div className="mt-4 space-y-4">
              {analytics.weakTopics.length === 0 ? (
                <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                  {t.dashboard.noWeakTopics}
                </p>
              ) : (
                analytics.weakTopics.map((topic) => (
                  <div key={topic.key} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                        {topic.label}
                      </span>
                      <span className="text-xs font-semibold text-[#B45309] dark:text-[#FBBF24] tabular-nums shrink-0">
                        {fmtPct(topic.accuracy)}
                      </span>
                    </div>
                    <ProgressBar value={topic.accuracy} tone={topic.accuracy < 50 ? 'danger' : 'warning'} />
                    <div className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      {fmtNum(topic.answered)} {t.dashboard.studyStreakLabel}
                      {topic.limitedSample ? ` · ${t.dashboard.insufficientSample}` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="mt-5">
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => onNavigate('revision')}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.dashboard.startRevision}</span>
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
