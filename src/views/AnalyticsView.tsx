import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import type { AnalyticsSummary } from '../services/analytics/engine';
import type { QuestionType } from '../types';
import { useI18n } from '../i18n';
import { Button, Card, EmptyState, ProgressBar } from '../components/ui/Primitives';

interface AnalyticsViewProps {
  analytics: AnalyticsSummary;
  onGoToGenerator: () => void;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ analytics, onGoToGenerator }) => {
  const { t, fmtNum, fmtPct, fmtDuration, fmtDate } = useI18n();

  if (analytics.totalAnswered === 0) {
    return (
      <EmptyState
        icon={<BarChart3 className="h-6 w-6" />}
        title={t.analytics.emptyTitle}
        description={t.analytics.emptyDesc}
        actions={
          <Button variant="primary" onClick={onGoToGenerator}>
            {t.analytics.goToGenerator}
          </Button>
        }
      />
    );
  }

  const typeChartData = analytics.byType.map((item) => ({
    name: t.questionTypes[item.key as QuestionType] || item.label,
    accuracy: item.accuracy,
    answered: item.answered,
  }));

  const diffChartData = analytics.byDifficulty.map((item) => ({
    name:
      item.key === 'easy'
        ? t.generator.difficultyLabels.easy
        : item.key === 'hard'
          ? t.generator.difficultyLabels.hard
          : t.generator.difficultyLabels.medium,
    accuracy: item.accuracy,
    answered: item.answered,
  }));

  const trendChartData = analytics.trend.map((pt) => ({
    name: fmtDate(pt.timestamp),
    accuracy: pt.accuracy,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          {t.analytics.title}
        </h2>
        <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.analytics.subtitle}</p>
      </div>

      {/* Overview KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.analytics.overview.attempts}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {fmtNum(analytics.totalAttempts)}
          </div>
        </Card>
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.analytics.overview.answered}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {fmtNum(analytics.totalAnswered)}
          </div>
        </Card>
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.analytics.overview.accuracy}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {fmtPct(analytics.overallAccuracy)}
          </div>
        </Card>
        <Card>
          <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.analytics.overview.timeTotal}</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums">
            {fmtDuration(analytics.totalTimeSeconds)}
          </div>
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {trendChartData.length > 0 && (
          <Card>
            <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-4">
              {t.analytics.charts.trendTitle}
            </h3>
            <div className="h-[240px] w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E3E7EE" opacity={0.4} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="accuracy"
                    stroke="#1D4ED8"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        <Card>
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-4">
            {t.analytics.charts.byTypeTitle}
          </h3>
          <div className="h-[240px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={typeChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3E7EE" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="accuracy" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-4">
            {t.analytics.charts.byDifficultyTitle}
          </h3>
          <div className="h-[240px] w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={diffChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E3E7EE" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip />
                <Bar dataKey="accuracy" fill="#059669" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            {t.analytics.weakTopicsTitle}
          </h3>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
            {t.analytics.weakTopicsDisclaimer}
          </p>
          <div className="mt-4 space-y-3.5">
            {analytics.byTopic.slice(0, 6).map((item) => (
              <div key={item.key} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    {item.label}
                  </span>
                  <span className="tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                    {fmtPct(item.accuracy)} · {fmtNum(item.answered)}
                    {item.limitedSample ? ` · ${t.analytics.limitedSample}` : ''}
                  </span>
                </div>
                <ProgressBar
                  value={item.accuracy}
                  tone={item.accuracy >= 75 ? 'success' : item.accuracy >= 50 ? 'warning' : 'danger'}
                />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
