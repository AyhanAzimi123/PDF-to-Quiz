import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AIProviderSettings,
  AppView,
  BookmarkRecord,
  DocumentRecord,
  QuizAttemptRecord,
  QuizQuestion,
  QuizRecord,
  ToastMessage,
  UserSettings,
} from './types';
import { DEFAULT_PROVIDER_SETTINGS, DEFAULT_USER_SETTINGS } from './db/database';
import { repository } from './db/repository';
import { I18nProvider, useI18n } from './i18n';
import { processPdfFile } from './services/pdf/pdfService';
import { createSampleStudyPdfFile } from './services/pdf/samplePdf';
import { computeAnalytics } from './services/analytics/engine';
import { keyVault } from './services/ai/provider';
import {
  clearPendingOpenRouterAuth,
  exchangeOpenRouterAuthCode,
  hasPendingOpenRouterAuth,
} from './services/ai/openrouterAuth';
import { generateId } from './utils/cn';
import { AppShell } from './components/layout/AppShell';
import { ToastStack } from './components/ui/Toast';
import { DashboardView } from './views/DashboardView';
import { LibraryView } from './views/LibraryView';
import { ReaderView } from './views/ReaderView';
import { GeneratorView } from './views/GeneratorView';
import { QuizView } from './views/QuizView';
import { ResultsView } from './views/ResultsView';
import { RevisionView } from './views/RevisionView';
import { AnalyticsView } from './views/AnalyticsView';
import { ProvidersView } from './views/ProvidersView';
import { SettingsView } from './views/SettingsView';
import { HelpView } from './views/HelpView';

const { id: _ignoredProviderId, ...INIT_PROVIDER } = DEFAULT_PROVIDER_SETTINGS;

interface InnerAppProps {
  settings: UserSettings;
  providerSettings: AIProviderSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  onUpdateProviderSettings: (partial: Partial<AIProviderSettings>) => Promise<void>;
}

const PDFQuizzerApp: React.FC<InnerAppProps> = ({
  settings,
  providerSettings,
  onUpdateSettings,
  onUpdateProviderSettings,
}) => {
  const { t } = useI18n();
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [quizzes, setQuizzes] = useState<QuizRecord[]>([]);
  const [allQuestions, setAllQuestions] = useState<QuizQuestion[]>([]);
  const [attempts, setAttempts] = useState<QuizAttemptRecord[]>([]);
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [storageUsage, setStorageUsage] = useState({ usage: 0, quota: 500 * 1024 * 1024 });

  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [readerJumpPage, setReaderJumpPage] = useState<number | undefined>(undefined);
  const [genPrefill, setGenPrefill] = useState<{
    docId?: string;
    pages?: number[];
    chapterIds?: string[];
  }>({});

  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [activeResultsAttemptId, setActiveResultsAttemptId] = useState<string | null>(null);

  const [processingState, setProcessingState] = useState<{
    active: boolean;
    stage: string;
    current: number;
    total: number;
  } | null>(null);
  const processingAbortRef = useRef<AbortController | null>(null);
  const globalUploadRef = useRef<HTMLInputElement | null>(null);
  const [isLoadingSample, setIsLoadingSample] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = generateId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    []
  );

  // Sync theme, font scale, and reduced motion onto <html>
  const [systemDark, setSystemDark] = useState(
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const effectiveTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', effectiveTheme === 'dark');
    document.documentElement.dataset.fontScale = settings.fontScale;
    document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion);
  }, [effectiveTheme, settings.fontScale, settings.reducedMotion]);

  const reloadAll = useCallback(async () => {
    const [docs, qs, allQs, atts, bms, storage] = await Promise.all([
      repository.listDocuments(),
      repository.listQuizzes(),
      repository.listAllQuestions(),
      repository.listAttempts(),
      repository.listBookmarks(),
      repository.getStorageUsage(),
    ]);
    setDocuments(docs);
    setQuizzes(qs);
    setAllQuestions(allQs);
    setAttempts(atts);
    setBookmarks(bms);
    setStorageUsage(storage);
  }, []);

  useEffect(() => {
    void reloadAll();
  }, [reloadAll]);

  // Automatically complete OpenRouter one-click OAuth PKCE return callback
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) return;
    if (!hasPendingOpenRouterAuth()) {
      clearPendingOpenRouterAuth();
      return;
    }
    (async () => {
      try {
        const key = await exchangeOpenRouterAuthCode(code);
        keyVault.setKey(key, settings.persistApiKeyLocally);
        await onUpdateProviderSettings({ providerId: 'openrouter' });
        const cleanUrl = `${window.location.pathname}${window.location.hash}`;
        window.history.replaceState({}, document.title, cleanUrl);
        setActiveView('providers');
        notify('success', t.providers.oauthConnectedSuccess);
      } catch (err) {
        const cleanUrl = `${window.location.pathname}${window.location.hash}`;
        window.history.replaceState({}, document.title, cleanUrl);
        notify(
          'error',
          t.providers.oauthExchangeError,
          err instanceof Error ? err.message : undefined
        );
      }
    })();
  }, []);

  const analytics = useMemo(
    () => computeAnalytics(attempts, allQuestions),
    [attempts, allQuestions]
  );

  const bookmarkedQuestionIds = useMemo(
    () => new Set(bookmarks.filter((b) => b.type === 'question').map((b) => b.targetId)),
    [bookmarks]
  );

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === activeDocId) || documents[0] || null,
    [documents, activeDocId]
  );

  const activeQuiz = useMemo(
    () => quizzes.find((q) => q.id === activeQuizId) || null,
    [quizzes, activeQuizId]
  );

  const activeQuizQuestions = useMemo(
    () => (activeQuizId ? allQuestions.filter((q) => q.quizId === activeQuizId) : []),
    [allQuestions, activeQuizId]
  );

  const activeAttempt = useMemo(
    () => attempts.find((a) => a.id === activeAttemptId) || null,
    [attempts, activeAttemptId]
  );

  const resultsAttempt = useMemo(
    () =>
      attempts.find((a) => a.id === activeResultsAttemptId) ||
      attempts.find((a) => a.status === 'completed') ||
      null,
    [attempts, activeResultsAttemptId]
  );

  const resultsQuiz = useMemo(
    () => (resultsAttempt ? quizzes.find((q) => q.id === resultsAttempt.quizId) || null : null),
    [resultsAttempt, quizzes]
  );

  const resultsQuestions = useMemo(
    () => (resultsQuiz ? allQuestions.filter((q) => q.quizId === resultsQuiz.id) : []),
    [resultsQuiz, allQuestions]
  );

  // --- PDF Upload & Processing ---
  const handleUploadFile = async (file: File, isSample = false) => {
    const controller = new AbortController();
    processingAbortRef.current = controller;
    setProcessingState({ active: true, stage: 'loading', current: 0, total: 0 });
    try {
      const processed = await processPdfFile(file, {
        signal: controller.signal,
        isSample,
        onProgress: (p) => {
          setProcessingState({
            active: true,
            stage: p.stage,
            current: p.currentPage,
            total: p.totalPages,
          });
        },
      });
      await repository.saveDocumentPackage({
        doc: processed.doc,
        blob: file,
        pages: processed.pages,
        chapters: processed.chapters,
      });
      await reloadAll();
      setActiveDocId(processed.doc.id);
      setReaderJumpPage(1);
      if (isSample) {
        notify('success', t.dashboard.samplePdfLoaded);
      } else {
        notify('success', processed.doc.title, `${processed.doc.pageCount} ${t.common.pages}`);
      }
      setActiveView('library');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        notify('info', t.library.cancelProcessing);
      } else if (err instanceof Error && err.name === 'PdfValidationError') {
        const msgMap: Record<string, string> = {
          type: t.library.validationTypeError,
          header: t.library.validationHeaderError,
          size: t.library.validationSizeError,
          password: t.library.validationPasswordError,
          corrupt: t.library.validationCorruptError,
        };
        notify('error', msgMap[err.message] || t.library.validationCorruptError);
      } else if (err instanceof Error && err.name === 'QuotaExceededError') {
        notify('error', t.library.quotaError);
      } else {
        notify('error', t.library.validationCorruptError);
      }
    } finally {
      setProcessingState(null);
      processingAbortRef.current = null;
    }
  };

  const handleLoadSamplePdf = async () => {
    if (isLoadingSample) return;
    setIsLoadingSample(true);
    try {
      const file = createSampleStudyPdfFile();
      await handleUploadFile(file, true);
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleOpenReader = (docId: string, page?: number) => {
    setActiveDocId(docId);
    setReaderJumpPage(page);
    setActiveView('reader');
  };

  const handleStartGenerator = (docId?: string, pages?: number[], chapterIds?: string[]) => {
    setGenPrefill({ docId, pages, chapterIds });
    setActiveView('generator');
  };

  const startQuizAttempt = async (quiz: QuizRecord, questions: QuizQuestion[]) => {
    const attempt: QuizAttemptRecord = {
      id: generateId('att'),
      quizId: quiz.id,
      documentId: quiz.documentId,
      mode: quiz.mode,
      startedAt: Date.now(),
      currentIndex: 0,
      status: 'in_progress',
      answers: {},
      scorePercent: 0,
      correctCount: 0,
      totalCount: questions.length,
      elapsedSeconds: 0,
    };
    await repository.saveAttempt(attempt);
    await reloadAll();
    setActiveQuizId(quiz.id);
    setActiveAttemptId(attempt.id);
    setActiveView('quiz');
  };

  const handlePracticeCustomSet = async (title: string, selectedQuestions: QuizQuestion[]) => {
    if (selectedQuestions.length === 0) return;
    const quizId = generateId('rev');
    const now = Date.now();
    const cloned: QuizQuestion[] = selectedQuestions.map((q) => ({
      ...q,
      id: generateId('q'),
      quizId,
    }));
    const revQuiz: QuizRecord = {
      id: quizId,
      title,
      documentId: selectedQuestions[0].documentId,
      createdAt: now,
      updatedAt: now,
      mode: 'revision',
      feedbackMode: 'immediate',
      difficulty: 'medium',
      language: settings.language,
      selectedPages: [],
      selectedChapters: [],
      questionCount: cloned.length,
      isRevisionQuiz: true,
    };
    await repository.saveQuizWithQuestions(revQuiz, cloned);
    await startQuizAttempt(revQuiz, cloned);
  };

  const handleOverrideScore = async (questionId: string, score: number) => {
    if (!resultsAttempt) return;
    const prev = resultsAttempt.answers[questionId];
    if (!prev) return;
    const nextAnswers = {
      ...resultsAttempt.answers,
      [questionId]: {
        ...prev,
        score,
        isCorrect: score >= 0.75,
        gradingSource: 'manual_override' as const,
      },
    };
    const vals = Object.values(nextAnswers);
    const sum = vals.reduce((s, a) => s + a.score, 0);
    const correctCount = vals.filter((a) => a.isCorrect).length;
    const updated: QuizAttemptRecord = {
      ...resultsAttempt,
      answers: nextAnswers,
      correctCount,
      scorePercent: resultsAttempt.totalCount > 0 ? Math.round((sum / resultsAttempt.totalCount) * 100) : 0,
    };
    await repository.saveAttempt(updated);
    await reloadAll();
    notify('success', t.results.overrideSaved);
  };

  const handleClearAllData = async () => {
    keyVault.clearKey();
    await repository.clearAllData();
    setActiveDocId(null);
    setActiveQuizId(null);
    setActiveAttemptId(null);
    setActiveResultsAttemptId(null);
    await reloadAll();
    notify('info', t.settings.dataCleared);
  };

  return (
    <AppShell
      activeView={activeView}
      onNavigate={setActiveView}
      sidebarCollapsed={settings.sidebarCollapsed}
      onToggleCollapse={() => void onUpdateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })}
      theme={settings.theme}
      effectiveTheme={effectiveTheme}
      onChangeTheme={(theme) => void onUpdateSettings({ theme })}
      onChangeLanguage={(language) => void onUpdateSettings({ language })}
      hasActiveQuiz={Boolean(activeQuiz && activeAttempt)}
      hasResults={Boolean(resultsAttempt)}
    >
      <input
        ref={globalUploadRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleUploadFile(file);
          e.target.value = '';
        }}
      />

      {activeView === 'dashboard' && (
        <DashboardView
          documents={documents}
          quizzes={quizzes}
          attempts={attempts}
          analytics={analytics}
          onNavigate={setActiveView}
          onOpenReader={(docId) => handleOpenReader(docId)}
          onStartGenerator={(docId) => handleStartGenerator(docId)}
          onContinueAttempt={(att) => {
            setActiveQuizId(att.quizId);
            setActiveAttemptId(att.id);
            setActiveView('quiz');
          }}
          onUploadClick={() => globalUploadRef.current?.click()}
          onLoadSamplePdf={() => void handleLoadSamplePdf()}
          isLoadingSample={isLoadingSample}
        />
      )}

      {activeView === 'library' && (
        <LibraryView
          documents={documents}
          quizzes={quizzes}
          storageUsage={storageUsage}
          processingState={processingState}
          onCancelProcessing={() => processingAbortRef.current?.abort()}
          onUploadFile={(file) => void handleUploadFile(file)}
          onLoadSamplePdf={() => void handleLoadSamplePdf()}
          onOpenReader={(docId) => handleOpenReader(docId)}
          onStartGenerator={(docId) => handleStartGenerator(docId)}
          onRenameDocument={async (docId, newTitle) => {
            await repository.updateDocument(docId, { title: newTitle });
            await reloadAll();
          }}
          onDeleteDocument={async (docId, deleteQuizzes) => {
            await repository.deleteDocument(docId, deleteQuizzes);
            if (activeDocId === docId) setActiveDocId(null);
            await reloadAll();
          }}
          onOpenSettings={() => setActiveView('settings')}
        />
      )}

      {activeView === 'reader' && (
        <ReaderView
          document={activeDoc}
          initialPage={readerJumpPage}
          defaultZoom={settings.defaultZoom}
          defaultOcrLang={settings.ocrLanguage}
          onGoToLibrary={() => setActiveView('library')}
          onGenerateQuiz={(docId, pages, chIds) => handleStartGenerator(docId, pages, chIds)}
          onDocumentUpdated={reloadAll}
          onNotify={notify}
        />
      )}

      {activeView === 'generator' && (
        <GeneratorView
          documents={documents}
          initialDocId={genPrefill.docId}
          initialPages={genPrefill.pages}
          initialChapterIds={genPrefill.chapterIds}
          providerSettings={providerSettings}
          defaultLanguage={settings.language}
          defaultDifficulty={settings.defaultDifficulty}
          defaultMode={settings.defaultQuizMode}
          defaultFeedback={settings.defaultFeedbackMode}
          defaultTimerMinutes={settings.defaultTimerMinutes}
          hasSufficientAdaptiveData={analytics.hasSufficientAdaptiveData}
          adaptiveDifficulty={analytics.recommendedAdaptiveDifficulty}
          consentGranted={settings.externalTransferConsented}
          onConsentChange={(granted) => void onUpdateSettings({ externalTransferConsented: granted })}
          onOpenProviders={() => setActiveView('providers')}
          onUploadClick={() => globalUploadRef.current?.click()}
          onQuizCreated={(quiz, qs) => {
            void startQuizAttempt(quiz, qs);
          }}
        />
      )}

      {activeView === 'quiz' && (
        <QuizView
          quiz={activeQuiz}
          questions={activeQuizQuestions}
          attempt={activeAttempt}
          bookmarkedIds={bookmarkedQuestionIds}
          providerSettings={providerSettings}
          onAttemptChange={async (next) => {
            await repository.saveAttempt(next);
            setAttempts((prev) => prev.map((a) => (a.id === next.id ? next : a)));
          }}
          onCompleteQuiz={async (finalAttempt) => {
            await repository.saveAttempt(finalAttempt);
            await reloadAll();
            setActiveResultsAttemptId(finalAttempt.id);
            setActiveView('results');
          }}
          onToggleBookmark={async (q) => {
            await repository.toggleQuestionBookmark({
              questionId: q.id,
              quizId: q.quizId,
              documentId: q.documentId,
            });
            await reloadAll();
          }}
          onOpenPdfPage={(docId, page) => handleOpenReader(docId, page)}
          onQuestionAdded={(q) => setAllQuestions((prev) => [...prev, q])}
          onGoToGenerator={() => setActiveView('generator')}
          onNotify={notify}
        />
      )}

      {activeView === 'results' && (
        <ResultsView
          attempt={resultsAttempt}
          quiz={resultsQuiz}
          questions={resultsQuestions}
          onOverrideScore={handleOverrideScore}
          onRetryIncorrect={() => {
            if (!resultsAttempt) return;
            const missed = resultsQuestions.filter((q) => !resultsAttempt.answers[q.id]?.isCorrect);
            void handlePracticeCustomSet(t.results.retryIncorrect, missed);
          }}
          onRetakeQuiz={() => {
            if (!resultsQuiz) return;
            void startQuizAttempt(resultsQuiz, resultsQuestions);
          }}
          onOpenPdfPage={(docId, page) => handleOpenReader(docId, page)}
          onOpenAnalytics={() => setActiveView('analytics')}
          onOpenRevision={() => setActiveView('revision')}
        />
      )}

      {activeView === 'revision' && (
        <RevisionView
          documents={documents}
          questions={allQuestions}
          attempts={attempts}
          bookmarks={bookmarks}
          analytics={analytics}
          onPracticeQuestions={(title, qs) => void handlePracticeCustomSet(title, qs)}
          onRemoveBookmark={async (id) => {
            await repository.removeBookmark(id);
            await reloadAll();
          }}
          onOpenPdfPage={(docId, page) => handleOpenReader(docId, page)}
        />
      )}

      {activeView === 'analytics' && (
        <AnalyticsView
          analytics={analytics}
          onGoToGenerator={() => setActiveView('generator')}
        />
      )}

      {activeView === 'providers' && (
        <ProvidersView
          providerSettings={providerSettings}
          persistApiKeyLocally={settings.persistApiKeyLocally}
          onUpdateProviderSettings={onUpdateProviderSettings}
          onUpdatePersistKey={(persist) => onUpdateSettings({ persistApiKeyLocally: persist })}
          onNotify={notify}
        />
      )}

      {activeView === 'settings' && (
        <SettingsView
          settings={settings}
          storageUsage={storageUsage}
          onUpdateSettings={onUpdateSettings}
          onOpenProviders={() => setActiveView('providers')}
          onDataChanged={reloadAll}
          onClearAllData={handleClearAllData}
          onNotify={notify}
        />
      )}

      {activeView === 'help' && <HelpView />}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
        closeLabel={t.common.close}
      />
    </AppShell>
  );
};

export default function App() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_USER_SETTINGS);
  const [providerSettings, setProviderSettings] = useState<AIProviderSettings>(INIT_PROVIDER);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [s, p] = await Promise.all([
          repository.getSettings(),
          repository.getProviderSettings(),
        ]);
        setSettings(s);
        setProviderSettings(p);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const handleUpdateSettings = useCallback(async (partial: Partial<UserSettings>) => {
    const next = await repository.saveSettings(partial);
    setSettings(next);
  }, []);

  const handleUpdateProviderSettings = useCallback(async (partial: Partial<AIProviderSettings>) => {
    const next = await repository.saveProviderSettings(partial);
    setProviderSettings(next);
  }, []);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] dark:bg-[#0B0D12] text-sm text-[#64748B]">
        Loading...
      </div>
    );
  }

  return (
    <I18nProvider
      language={settings.language}
      numeralMode={settings.numeralMode}
      calendarMode={settings.calendarMode}
    >
      <PDFQuizzerApp
        settings={settings}
        providerSettings={providerSettings}
        onUpdateSettings={handleUpdateSettings}
        onUpdateProviderSettings={handleUpdateProviderSettings}
      />
    </I18nProvider>
  );
}
