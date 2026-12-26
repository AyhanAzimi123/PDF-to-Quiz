import React, { useMemo, useState } from 'react';
import { BookmarkMinus, BookOpen, PlayCircle, RotateCcw } from 'lucide-react';
import type {
  BookmarkRecord,
  DocumentRecord,
  QuestionType,
  QuizAttemptRecord,
  QuizQuestion,
} from '../types';
import type { AnalyticsSummary } from '../services/analytics/engine';
import { useI18n } from '../i18n';
import { cn } from '../utils/cn';
import { BidiText, Button, Card, EmptyState, ProgressBar, Select } from '../components/ui/Primitives';

interface RevisionViewProps {
  documents: DocumentRecord[];
  questions: QuizQuestion[];
  attempts: QuizAttemptRecord[];
  bookmarks: BookmarkRecord[];
  analytics: AnalyticsSummary;
  onPracticeQuestions: (title: string, selectedQuestions: QuizQuestion[]) => void;
  onRemoveBookmark: (bookmarkId: string) => Promise<void>;
  onOpenPdfPage: (docId: string, page: number) => void;
}

export const RevisionView: React.FC<RevisionViewProps> = ({
  documents,
  questions,
  attempts,
  bookmarks,
  analytics,
  onPracticeQuestions,
  onRemoveBookmark,
  onOpenPdfPage,
}) => {
  const { t, fmtNum, fmtPct, fmtDate } = useI18n();
  const [tab, setTab] = useState<'incorrect' | 'bookmarks' | 'weakTopics' | 'history'>('incorrect');
  const [docFilter, setDocFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<'all' | QuestionType>('all');
  const [diffFilter, setDiffFilter] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');

  const questionMap = useMemo(() => {
    const map = new Map<string, QuizQuestion>();
    questions.forEach((q) => map.set(q.id, q));
    return map;
  }, [questions]);

  const incorrectQuestions = useMemo(() => {
    const ids = new Set<string>();
    for (const att of attempts) {
      for (const ans of Object.values(att.answers)) {
        if (ans.submitted && ans.gradingSource !== 'pending' && !ans.isCorrect) {
          ids.add(ans.questionId);
        }
      }
    }
    return Array.from(ids)
      .map((id) => questionMap.get(id))
      .filter((q): q is QuizQuestion => Boolean(q))
      .filter((q) => (docFilter === 'all' ? true : q.documentId === docFilter))
      .filter((q) => (typeFilter === 'all' ? true : q.type === typeFilter))
      .filter((q) => (diffFilter === 'all' ? true : q.difficulty === diffFilter));
  }, [attempts, questionMap, docFilter, typeFilter, diffFilter]);

  const bookmarkedItems = useMemo(
    () =>
      bookmarks
        .filter((b) => b.type === 'question')
        .map((b) => ({ bookmark: b, question: questionMap.get(b.targetId) }))
        .filter((x): x is { bookmark: BookmarkRecord; question: QuizQuestion } => Boolean(x.question))
        .filter((x) => (docFilter === 'all' ? true : x.question.documentId === docFilter)),
    [bookmarks, questionMap, docFilter]
  );

  const revisionAttempts = useMemo(
    () => attempts.filter((a) => a.mode === 'revision'),
    [attempts]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            {t.revision.title}
          </h2>
          <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.revision.subtitle}</p>
        </div>
        {incorrectQuestions.length > 0 && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => onPracticeQuestions(t.revision.retrySelected, incorrectQuestions)}
          >
            <PlayCircle className="h-4 w-4" />
            <span>{t.revision.retrySelected}</span>
          </Button>
        )}
      </div>

      {/* Tabs + Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-lg bg-[#E8ECF2] dark:bg-[#1A1E28] p-1 gap-1">
          {(['incorrect', 'bookmarks', 'weakTopics', 'history'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
                tab === k
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#13161E] dark:text-[#F1F5F9]'
                  : 'text-[#64748B] dark:text-[#94A3B8]'
              )}
            >
              {t.revision.tabs[k]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Select
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value)}
            aria-label={t.revision.filterDoc}
            className="w-40"
          >
            <option value="all">{t.revision.filterDoc}</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </Select>
          <Select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as typeof typeFilter)}
            aria-label={t.revision.filterType}
            className="w-36"
          >
            <option value="all">{t.revision.filterType}</option>
            {(Object.keys(t.questionTypes) as QuestionType[]).map((qt) => (
              <option key={qt} value={qt}>
                {t.questionTypes[qt]}
              </option>
            ))}
          </Select>
          <Select
            value={diffFilter}
            onChange={(e) => setDiffFilter(e.target.value as typeof diffFilter)}
            aria-label={t.revision.filterDifficulty}
            className="w-36"
          >
            <option value="all">{t.revision.filterDifficulty}</option>
            <option value="easy">{t.generator.difficultyLabels.easy}</option>
            <option value="medium">{t.generator.difficultyLabels.medium}</option>
            <option value="hard">{t.generator.difficultyLabels.hard}</option>
          </Select>
        </div>
      </div>

      {/* Tab Content */}
      {tab === 'incorrect' && (
        incorrectQuestions.length === 0 ? (
          <EmptyState
            icon={<RotateCcw className="h-6 w-6" />}
            title={t.revision.tabs.incorrect}
            description={t.revision.emptyIncorrect}
          />
        ) : (
          <div className="space-y-3">
            {incorrectQuestions.map((q) => (
              <Card key={q.id}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  <span>
                    {t.questionTypes[q.type]} · {t.generator.difficultyLabels[q.difficulty]} · {q.topic}
                  </span>
                  {q.documentId && q.sourcePages[0] && (
                    <button
                      type="button"
                      onClick={() => onOpenPdfPage(q.documentId!, q.sourcePages[0])}
                      className="inline-flex items-center gap-1 font-medium text-[#1D4ED8] dark:text-[#60A5FA] hover:underline cursor-pointer"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>
                        {t.common.page} {fmtNum(q.sourcePages[0])}
                      </span>
                    </button>
                  )}
                </div>
                <p className="mt-2.5 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  <BidiText text={q.prompt} />
                </p>
                {q.explanation && (
                  <p className="mt-2 text-xs text-[#475569] dark:text-[#CBD5E1]">
                    <BidiText text={q.explanation} />
                  </p>
                )}
              </Card>
            ))}
          </div>
        )
      )}

      {tab === 'bookmarks' && (
        bookmarkedItems.length === 0 ? (
          <EmptyState
            icon={<RotateCcw className="h-6 w-6" />}
            title={t.revision.tabs.bookmarks}
            description={t.revision.emptyBookmarks}
          />
        ) : (
          <div className="space-y-3">
            {bookmarkedItems.map(({ bookmark, question }) => (
              <Card key={bookmark.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {t.questionTypes[question.type]} · {question.topic}
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                      <BidiText text={question.prompt} />
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRemoveBookmark(bookmark.id)}
                    aria-label={t.revision.removeBookmark}
                    className="rounded-lg p-2 text-[#64748B] hover:bg-[#F1F3F6] dark:hover:bg-[#1A1E28] cursor-pointer"
                  >
                    <BookmarkMinus className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === 'weakTopics' && (
        analytics.weakTopics.length === 0 ? (
          <EmptyState
            icon={<RotateCcw className="h-6 w-6" />}
            title={t.revision.tabs.weakTopics}
            description={t.revision.emptyWeakTopics}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {analytics.weakTopics.map((topic) => {
              const topicQs = questions.filter((q) => q.topic === topic.key);
              return (
                <Card key={topic.key} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {topic.label}
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                      {fmtPct(topic.accuracy)}
                    </span>
                  </div>
                  <ProgressBar value={topic.accuracy} tone={topic.accuracy < 50 ? 'danger' : 'warning'} />
                  <div className="flex items-center justify-between gap-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    <span className="tabular-nums">
                      {t.revision.sampleSizeNote} {fmtNum(topic.answered)} {t.revision.answersWord}
                      {topic.limitedSample ? ` · ${t.analytics.limitedSample}` : ''}
                    </span>
                    {topicQs.length > 0 && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onPracticeQuestions(topic.label, topicQs)}
                      >
                        {t.revision.practiceTopic}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      )}

      {tab === 'history' && (
        revisionAttempts.length === 0 ? (
          <EmptyState
            icon={<RotateCcw className="h-6 w-6" />}
            title={t.revision.tabs.history}
            description={t.revision.emptyHistory}
          />
        ) : (
          <div className="divide-y divide-[#E3E7EE] dark:divide-[#232836] rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E]">
            {revisionAttempts.map((a) => (
              <div key={a.id} className="flex items-center justify-between p-4 text-sm">
                <div>
                  <div className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    {t.generator.modeLabels.revision}
                  </div>
                  <div className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {fmtDate(a.completedAt || a.startedAt, true)}
                  </div>
                </div>
                <span className="font-semibold tabular-nums">{fmtPct(a.scorePercent)}</span>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
};
