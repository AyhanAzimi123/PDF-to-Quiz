import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  MessageSquareText,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
  Wand2,
  Zap,
} from 'lucide-react';
import type {
  AIProviderSettings,
  ChapterRecord,
  CognitiveCategory,
  ConcreteDifficulty,
  Difficulty,
  DocumentPageRecord,
  DocumentRecord,
  FeedbackMode,
  GenerationConfig,
  GenerationSource,
  Language,
  QuestionType,
  QuizMode,
  QuizQuestion,
  QuizRecord,
} from '../types';
import { useI18n } from '../i18n';
import { repository } from '../db/repository';
import { keyVault } from '../services/ai/provider';
import {
  buildCopyableQuizPrompt,
  generateQuizFromDocument,
  previewImportedQuizJson,
  saveImportedQuizQuestions,
  type GenerationStage,
} from '../services/quiz/generator';
import { redactSecrets } from '../services/ai/sanitize';
import { formatPageRange, parsePageRange } from '../utils/pageRange';
import { cn } from '../utils/cn';
import {
  Button,
  Card,
  EmptyState,
  Input,
  ProgressBar,
  Select,
  Textarea,
} from '../components/ui/Primitives';

interface GeneratorViewProps {
  documents: DocumentRecord[];
  initialDocId?: string;
  initialPages?: number[];
  initialChapterIds?: string[];
  providerSettings: AIProviderSettings;
  defaultLanguage: Language;
  defaultDifficulty: Difficulty;
  defaultMode: QuizMode;
  defaultFeedback: FeedbackMode;
  defaultTimerMinutes: number;
  hasSufficientAdaptiveData: boolean;
  adaptiveDifficulty: ConcreteDifficulty;
  consentGranted: boolean;
  onConsentChange: (granted: boolean) => void;
  onOpenProviders: () => void;
  onUploadClick: () => void;
  onQuizCreated: (quiz: QuizRecord, questions: QuizQuestion[]) => void;
}

const ALL_QUESTION_TYPES: QuestionType[] = [
  'multiple_choice',
  'true_false',
  'short_answer',
  'fill_blank',
  'numerical',
  'essay',
  'matching',
  'ordering',
];

const ALL_COGNITIVE: CognitiveCategory[] = [
  'memorization',
  'understanding',
  'application',
  'analysis',
  'evaluation',
  'problem_solving',
];

const STEP_KEYS = [
  'document',
  'pages',
  'types',
  'count',
  'difficulty',
  'language',
  'cognitive',
  'mode',
  'review',
  'generate',
] as const;

export const GeneratorView: React.FC<GeneratorViewProps> = ({
  documents,
  initialDocId,
  initialPages,
  initialChapterIds,
  providerSettings,
  defaultLanguage,
  defaultDifficulty,
  defaultMode,
  defaultFeedback,
  defaultTimerMinutes,
  hasSufficientAdaptiveData,
  adaptiveDifficulty,
  consentGranted,
  onConsentChange,
  onOpenProviders,
  onUploadClick,
  onQuizCreated,
}) => {
  const { t, isRtl, fmtNum } = useI18n();
  const [step, setStep] = useState(0);

  const [config, setConfig] = useState<GenerationConfig>({
    documentId: initialDocId || documents[0]?.id || '',
    selectedPages: initialPages || [],
    selectedChapterIds: initialChapterIds || [],
    questionCount: 6,
    questionTypes: ['multiple_choice', 'true_false', 'short_answer'],
    typeCounts: {},
    difficulty: defaultDifficulty,
    language: defaultLanguage,
    cognitiveCategories: ['understanding', 'application'],
    learningObjectives: '',
    mode: defaultMode,
    feedbackMode: defaultFeedback,
    timeLimitMinutes: defaultTimerMinutes,
    quizTitle: '',
  });

  const [rangeText, setRangeText] = useState('');
  const [rangeError, setRangeError] = useState('');
  const [chapters, setChapters] = useState<ChapterRecord[]>([]);
  const [pages, setPages] = useState<DocumentPageRecord[]>([]);

  const [isGenerating, setIsGenerating] = useState(false);
  const [stage, setStage] = useState<GenerationStage>('preparing');
  const [stageDetail, setStageDetail] = useState('');
  const [genError, setGenError] = useState('');
  const [consentError, setConsentError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  // Zero-key generation source (defaults to Instant Local Engine so users need zero API key!)
  const [source, setSource] = useState<GenerationSource>(() => {
    if (providerSettings.providerId === 'local_server' && providerSettings.localServerModel) {
      return 'local_server';
    }
    if (keyVault.getKey()) return 'openrouter';
    return 'instant';
  });

  // Free AI Chat Bridge state
  const [bridgeCopied, setBridgeCopied] = useState(false);
  const [bridgeMeta, setBridgeMeta] = useState<{ charCount: number; truncated: boolean } | null>(
    null
  );
  const [bridgeRawReply, setBridgeRawReply] = useState('');
  const [bridgePreview, setBridgePreview] = useState<{
    questions: QuizQuestion[];
    rejectedCount: number;
  } | null>(null);
  const [bridgeError, setBridgeError] = useState('');

  const activeDoc = useMemo(
    () => documents.find((d) => d.id === config.documentId) || null,
    [documents, config.documentId]
  );

  // Sync doc when initial props change
  useEffect(() => {
    if (initialDocId) {
      setConfig((prev) => ({
        ...prev,
        documentId: initialDocId,
        selectedPages: initialPages?.length ? initialPages : prev.selectedPages,
        selectedChapterIds: initialChapterIds || [],
      }));
    } else if (!config.documentId && documents[0]) {
      setConfig((prev) => ({ ...prev, documentId: documents[0].id }));
    }
  }, [initialDocId, documents.length]);

  // Load chapters and pages for selected doc
  useEffect(() => {
    if (!config.documentId) {
      setChapters([]);
      setPages([]);
      return;
    }
    let active = true;
    (async () => {
      const [chs, pgs] = await Promise.all([
        repository.getChapters(config.documentId),
        repository.getDocumentPages(config.documentId),
      ]);
      if (!active) return;
      setChapters(chs);
      setPages(pgs);
      setConfig((prev) => {
        const defaultPages =
          prev.selectedPages.length > 0 &&
          prev.selectedPages.every((p) => p <= (pgs.length || 1))
            ? prev.selectedPages
            : pgs.map((p) => p.pageNumber);
        setRangeText(formatPageRange(defaultPages));
        const dTitle = documents.find((d) => d.id === config.documentId)?.title || '';
        return {
          ...prev,
          selectedPages: defaultPages,
          quizTitle: prev.quizTitle || `${dTitle} — Quiz`,
        };
      });
    })();
    return () => {
      active = false;
    };
  }, [config.documentId]);

  const extractedCharCount = useMemo(() => {
    const set = new Set(config.selectedPages);
    return pages
      .filter((p) => set.has(p.pageNumber))
      .reduce((sum, p) => sum + p.charCount, 0);
  }, [pages, config.selectedPages]);

  const applyPreset = (preset: 'quick' | 'balanced' | 'hardExam' | 'conceptual' | 'fullChapter') => {
    if (preset === 'quick') {
      setConfig((c) => ({
        ...c,
        questionCount: 5,
        questionTypes: ['multiple_choice', 'true_false'],
        difficulty: 'easy',
        mode: 'practice',
        feedbackMode: 'immediate',
        cognitiveCategories: ['memorization', 'understanding'],
      }));
    } else if (preset === 'balanced') {
      setConfig((c) => ({
        ...c,
        questionCount: 8,
        questionTypes: ['multiple_choice', 'true_false', 'fill_blank', 'matching'],
        difficulty: 'medium',
        mode: 'practice',
        feedbackMode: 'immediate',
        cognitiveCategories: ['understanding', 'application'],
      }));
    } else if (preset === 'hardExam') {
      setConfig((c) => ({
        ...c,
        questionCount: 12,
        questionTypes: ['multiple_choice', 'numerical', 'short_answer', 'essay'],
        difficulty: 'hard',
        mode: 'exam',
        feedbackMode: 'after_submit',
        timeLimitMinutes: 25,
        cognitiveCategories: ['analysis', 'evaluation', 'problem_solving'],
      }));
    } else if (preset === 'conceptual') {
      setConfig((c) => ({
        ...c,
        questionCount: 6,
        questionTypes: ['short_answer', 'essay', 'ordering'],
        difficulty: 'medium',
        mode: 'practice',
        feedbackMode: 'immediate',
        cognitiveCategories: ['understanding', 'analysis'],
      }));
    } else {
      setConfig((c) => ({
        ...c,
        questionCount: 15,
        questionTypes: ['multiple_choice', 'true_false', 'fill_blank', 'matching', 'ordering', 'short_answer'],
        difficulty: 'medium',
        mode: 'exam',
        feedbackMode: 'after_submit',
        timeLimitMinutes: 30,
        cognitiveCategories: ['memorization', 'understanding', 'application', 'analysis'],
      }));
    }
  };

  const apiKey = keyVault.getKey();
  const hasLocalServer = Boolean(
    providerSettings.localServerUrl && providerSettings.localServerModel
  );
  const requiresConsent = source === 'openrouter';
  const canLaunchCurrentSource = (() => {
    if (!activeDoc || config.selectedPages.length === 0) return false;
    if (source === 'instant') return true;
    if (source === 'local_server') return hasLocalServer;
    if (source === 'openrouter') return Boolean(apiKey);
    return Boolean(bridgePreview && bridgePreview.questions.length > 0);
  })();

  const handleGenerate = async () => {
    setGenError('');
    setConsentError('');
    if (requiresConsent && !consentGranted) {
      setConsentError(t.generator.consentRequired);
      return;
    }
    if (source === 'openrouter' && !apiKey) {
      setGenError(t.generator.noApiKeyDesc);
      return;
    }
    if (source === 'local_server' && !hasLocalServer) {
      setGenError(t.generator.noLocalServerDesc);
      return;
    }
    if (!activeDoc || config.selectedPages.length === 0) {
      setGenError(t.reader.invalidRange);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsGenerating(true);
    setStage('preparing');
    setStageDetail('');

    try {
      const result = await generateQuizFromDocument({
        config,
        source,
        apiKey,
        providerSettings,
        adaptiveDifficulty,
        signal: controller.signal,
        onStage: (s, detail) => {
          setStage(s);
          setStageDetail(detail || '');
        },
      });
      onQuizCreated(result.quiz, result.questions);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setGenError('');
      } else {
        const msg = redactSecrets(err instanceof Error ? err.message : t.errors.genericError, apiKey);
        setGenError(msg);
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
    }
  };

  const handleCopyBridgePrompt = async () => {
    setBridgeError('');
    try {
      const built = await buildCopyableQuizPrompt({ config, adaptiveDifficulty });
      await navigator.clipboard.writeText(built.prompt);
      setBridgeMeta({ charCount: built.charCount, truncated: built.truncated });
      setBridgeCopied(true);
      window.setTimeout(() => setBridgeCopied(false), 2600);
    } catch (err) {
      setBridgeError(err instanceof Error ? err.message : t.errors.genericError);
    }
  };

  const handleValidateBridgeReply = async () => {
    setBridgeError('');
    setBridgePreview(null);
    if (!bridgeRawReply.trim()) {
      setBridgeError(t.errors.malformedResponse);
      return;
    }
    try {
      const preview = await previewImportedQuizJson({
        rawResponse: bridgeRawReply,
        config,
        adaptiveDifficulty,
      });
      setBridgePreview({
        questions: preview.questions,
        rejectedCount: preview.rejectedCount,
      });
    } catch (err) {
      setBridgeError(err instanceof Error ? err.message : t.errors.malformedResponse);
    }
  };

  const handleImportBridgeQuiz = async () => {
    if (!bridgePreview || bridgePreview.questions.length === 0) return;
    setBridgeError('');
    setIsGenerating(true);
    try {
      const result = await saveImportedQuizQuestions({
        config,
        questions: bridgePreview.questions,
      });
      onQuizCreated(result.quiz, result.questions);
    } catch (err) {
      setBridgeError(err instanceof Error ? err.message : t.errors.genericError);
    } finally {
      setIsGenerating(false);
    }
  };

  if (documents.length === 0) {
    return (
      <EmptyState
        icon={<Wand2 className="h-6 w-6" />}
        title={t.generator.title}
        description={t.generator.noDocsAvailable}
        actions={
          <Button variant="primary" onClick={onUploadClick}>
            <Upload className="h-4 w-4" />
            <span>{t.generator.uploadPdf}</span>
          </Button>
        }
      />
    );
  }

  const stageProgressMap: Record<GenerationStage, number> = {
    preparing: 10,
    extracting: 22,
    chunking: 35,
    generating: 65,
    validating: 85,
    saving: 95,
    done: 100,
  };

  const canProceed = (() => {
    if (step === 0) return Boolean(config.documentId);
    if (step === 1) return config.selectedPages.length > 0 && !rangeError;
    if (step === 2) return config.questionTypes.length > 0;
    if (step === 3) return config.questionCount >= 1 && config.questionCount <= 40;
    if (step === 6) return config.cognitiveCategories.length > 0;
    return true;
  })();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          {t.generator.title}
        </h2>
        <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.generator.subtitle}</p>
      </div>

      {/* Presets Row */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] me-1">
          {t.generator.presetsTitle}:
        </span>
        {(['quick', 'balanced', 'hardExam', 'conceptual', 'fullChapter'] as const).map((p) => (
          <Button key={p} variant="secondary" size="sm" onClick={() => applyPreset(p)}>
            {t.generator.presets[p]}
          </Button>
        ))}
      </div>

      {/* Compact 10-Step Navigator */}
      <div className="flex flex-wrap items-center gap-1">
        {STEP_KEYS.map((key, idx) => {
          const active = idx === step;
          const done = idx < step;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStep(idx)}
              className={cn(
                'rounded-lg px-2 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                active
                  ? 'bg-[#1D4ED8] text-white dark:bg-[#3B82F6] dark:text-[#0B0D12]'
                  : done
                    ? 'bg-[#EBF1FE] text-[#1D4ED8] dark:bg-[#1D4ED8]/20 dark:text-[#60A5FA]'
                    : 'text-[#64748B] hover:bg-[#F1F3F6] dark:text-[#94A3B8] dark:hover:bg-[#1A1E28]'
              )}
            >
              <span className="tabular-nums me-1">{fmtNum(idx + 1)}.</span>
              {t.generator.steps[key]}
            </button>
          );
        })}
      </div>

      {/* Active Step Card */}
      <Card className="min-h-[280px]">
        {/* Step 0: Document */}
        {step === 0 && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.steps.document}
            </h3>
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">{t.generator.selectDocHint}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {documents.map((d) => {
                const selected = config.documentId === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        documentId: d.id,
                        selectedPages: [],
                        selectedChapterIds: [],
                        quizTitle: `${d.title} — Quiz`,
                      }))
                    }
                    className={cn(
                      'rounded-xl border p-4 text-start transition-colors cursor-pointer',
                      selected
                        ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15'
                        : 'border-[#E3E7EE] hover:bg-[#F8FAFC] dark:border-[#232836] dark:hover:bg-[#1A1E28]'
                    )}
                  >
                    <div
                      dir="auto"
                      className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate text-start"
                    >
                      {d.title}
                    </div>
                    <div className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      {fmtNum(d.pageCount)} {t.common.pages}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 1: Pages & Chapters */}
        {step === 1 && activeDoc && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                {t.generator.steps.pages}
              </h3>
              <div className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                {t.generator.selectedPagesSummary}: {fmtNum(config.selectedPages.length)} /{' '}
                {fmtNum(activeDoc.pageCount)} · {t.generator.extractedCharsLabel}:{' '}
                {fmtNum(extractedCharCount)}
              </div>
            </div>
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
              {t.generator.selectChaptersHint}
            </p>
            {chapters.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {chapters.map((ch) => {
                  const selected = config.selectedChapterIds.includes(ch.id);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        const chPages: number[] = [];
                        for (let p = ch.startPage; p <= ch.endPage; p++) chPages.push(p);
                        const nextIds = selected
                          ? config.selectedChapterIds.filter((id) => id !== ch.id)
                          : [...config.selectedChapterIds, ch.id];
                        const nextPages = selected
                          ? config.selectedPages.filter((p) => !chPages.includes(p))
                          : Array.from(new Set([...config.selectedPages, ...chPages])).sort(
                              (a, b) => a - b
                            );
                        setConfig((prev) => ({
                          ...prev,
                          selectedChapterIds: nextIds,
                          selectedPages: nextPages,
                        }));
                        setRangeText(formatPageRange(nextPages));
                      }}
                      className={cn(
                        'rounded-lg border p-3 text-start transition-colors cursor-pointer',
                        selected
                          ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15'
                          : 'border-[#E3E7EE] dark:border-[#232836] hover:bg-[#F8FAFC] dark:hover:bg-[#1A1E28]'
                      )}
                    >
                      <div className="text-sm font-medium text-[#0F172A] dark:text-[#F1F5F9] truncate">
                        {ch.title}
                      </div>
                      <div className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {t.common.pages} {fmtNum(ch.startPage)}–{fmtNum(ch.endPage)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2 max-w-md">
              <Input
                value={rangeText}
                onChange={(e) => setRangeText(e.target.value)}
                placeholder={t.reader.selectionPlaceholder}
                aria-label={t.reader.selectionTitle}
              />
              <Button
                variant="secondary"
                onClick={() => {
                  const res = parsePageRange(rangeText, activeDoc.pageCount);
                  if (res.error) {
                    setRangeError(t.reader.invalidRange);
                  } else {
                    setRangeError('');
                    setConfig((prev) => ({
                      ...prev,
                      selectedPages: res.pages,
                      selectedChapterIds: [],
                    }));
                  }
                }}
              >
                {t.reader.applyRange}
              </Button>
            </div>
            {rangeError && (
              <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{rangeError}</p>
            )}
          </div>
        )}

        {/* Step 2: Question Types */}
        {step === 2 && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.steps.types}
            </h3>
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
              {t.generator.questionTypesHint}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {ALL_QUESTION_TYPES.map((qType) => {
                const checked = config.questionTypes.includes(qType);
                return (
                  <label
                    key={qType}
                    className={cn(
                      'flex items-center gap-2.5 rounded-xl border p-3.5 text-sm font-medium cursor-pointer transition-colors',
                      checked
                        ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 text-[#0F172A] dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15 dark:text-[#F1F5F9]'
                        : 'border-[#E3E7EE] text-[#475569] dark:border-[#232836] dark:text-[#CBD5E1]'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        setConfig((prev) => ({
                          ...prev,
                          questionTypes: checked
                            ? prev.questionTypes.filter((x) => x !== qType)
                            : [...prev.questionTypes, qType],
                        }));
                      }}
                    />
                    <span>{t.questionTypes[qType]}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 3: Question Count */}
        {step === 3 && (
          <div className="space-y-5 max-w-md">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.steps.count}
            </h3>
            <div>
              <div className="flex items-center justify-between text-sm mb-2">
                <label htmlFor="q-count-range" className="font-medium text-[#334155] dark:text-[#CBD5E1]">
                  {t.generator.totalQuestionsLabel}
                </label>
                <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] tabular-nums">
                  {fmtNum(config.questionCount)}
                </span>
              </div>
              <input
                id="q-count-range"
                type="range"
                min={1}
                max={30}
                value={config.questionCount}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, questionCount: Number(e.target.value) }))
                }
                className="w-full accent-[#1D4ED8]"
              />
            </div>
            <label className="block">
              <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
                {t.generator.quizTitleLabel}
              </span>
              <Input
                className="mt-1.5"
                value={config.quizTitle}
                onChange={(e) => setConfig((prev) => ({ ...prev, quizTitle: e.target.value }))}
              />
            </label>
          </div>
        )}

        {/* Step 4: Difficulty */}
        {step === 4 && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.steps.difficulty}
            </h3>
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">{t.generator.difficultyHint}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['easy', 'medium', 'hard', 'adaptive'] as Difficulty[]).map((diff) => {
                const active = config.difficulty === diff;
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, difficulty: diff }))}
                    className={cn(
                      'rounded-xl border p-4 text-start transition-colors cursor-pointer',
                      active
                        ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15'
                        : 'border-[#E3E7EE] dark:border-[#232836]'
                    )}
                  >
                    <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {t.generator.difficultyLabels[diff]}
                    </div>
                    <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {t.generator.difficultyDescs[diff]}
                    </p>
                  </button>
                );
              })}
            </div>
            {config.difficulty === 'adaptive' && !hasSufficientAdaptiveData && (
              <p className="text-xs text-[#B45309] dark:text-[#FBBF24]">
                {t.generator.adaptiveInsufficient}
              </p>
            )}
          </div>
        )}

        {/* Step 5: Language */}
        {step === 5 && (
          <div className="space-y-4 max-w-md">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.steps.language}
            </h3>
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">{t.generator.languageHint}</p>
            <div className="grid grid-cols-2 gap-3">
              {(['en', 'fa'] as Language[]).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setConfig((prev) => ({ ...prev, language: lang }))}
                  className={cn(
                    'rounded-xl border p-4 text-sm font-medium cursor-pointer transition-colors',
                    config.language === lang
                      ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 text-[#0F172A] dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15 dark:text-[#F1F5F9]'
                      : 'border-[#E3E7EE] text-[#475569] dark:border-[#232836] dark:text-[#CBD5E1]'
                  )}
                >
                  {lang === 'en' ? t.common.english : t.common.persian}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 6: Cognitive Focus */}
        {step === 6 && (
          <div className="space-y-4">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.steps.cognitive}
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {ALL_COGNITIVE.map((cat) => {
                const checked = config.cognitiveCategories.includes(cat);
                return (
                  <label
                    key={cat}
                    className={cn(
                      'flex items-center gap-2.5 rounded-xl border p-3.5 text-sm cursor-pointer',
                      checked
                        ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15'
                        : 'border-[#E3E7EE] dark:border-[#232836]'
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setConfig((prev) => ({
                          ...prev,
                          cognitiveCategories: checked
                            ? prev.cognitiveCategories.filter((x) => x !== cat)
                            : [...prev.cognitiveCategories, cat],
                        }))
                      }
                    />
                    <span>{t.generator.cognitiveLabels[cat]}</span>
                  </label>
                );
              })}
            </div>
            <label className="block max-w-2xl">
              <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
                {t.generator.learningObjectivesLabel} ({t.common.optional})
              </span>
              <Textarea
                rows={3}
                className="mt-1.5"
                value={config.learningObjectives}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, learningObjectives: e.target.value }))
                }
                placeholder={t.generator.learningObjectivesPlaceholder}
              />
            </label>
          </div>
        )}

        {/* Step 7: Mode & Feedback */}
        {step === 7 && (
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.steps.mode}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['practice', 'exam', 'revision'] as QuizMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      mode: m,
                      feedbackMode: m === 'exam' ? 'after_submit' : 'immediate',
                    }))
                  }
                  className={cn(
                    'rounded-xl border p-4 text-start cursor-pointer transition-colors',
                    config.mode === m
                      ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15'
                      : 'border-[#E3E7EE] dark:border-[#232836]'
                  )}
                >
                  <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    {t.generator.modeLabels[m]}
                  </div>
                  <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {t.generator.modeDescs[m]}
                  </p>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
              <label className="block">
                <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
                  {t.settings.defaultFeedbackLabel}
                </span>
                <Select
                  className="mt-1.5"
                  value={config.feedbackMode}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, feedbackMode: e.target.value as FeedbackMode }))
                  }
                >
                  <option value="immediate">{t.generator.feedbackLabels.immediate}</option>
                  <option value="checkpoint">{t.generator.feedbackLabels.checkpoint}</option>
                  <option value="after_submit">{t.generator.feedbackLabels.after_submit}</option>
                </Select>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-[#334155] dark:text-[#CBD5E1]">
                  {t.generator.timerLabel}
                </span>
                <Input
                  type="number"
                  min={0}
                  max={240}
                  className="mt-1.5 tabular-nums"
                  value={config.timeLimitMinutes}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      timeLimitMinutes: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </label>
            </div>
          </div>
        )}

        {/* Step 8: Review & Generation Method */}
        {step === 8 && (
          <div className="space-y-5">
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {t.generator.reviewTitle}
            </h3>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-y border-[#E3E7EE] dark:border-[#232836] py-4">
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.generator.steps.document}
                </dt>
                <dd dir="auto" className="mt-0.5 font-medium text-start">
                  {activeDoc?.title}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.generator.selectedPagesSummary}
                </dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {formatPageRange(config.selectedPages)} ({fmtNum(config.selectedPages.length)})
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.common.questions}</dt>
                <dd className="mt-0.5 font-medium tabular-nums">{fmtNum(config.questionCount)}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.common.difficulty}
                </dt>
                <dd className="mt-0.5 font-medium">
                  {t.generator.difficultyLabels[config.difficulty]}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.generator.steps.mode}
                </dt>
                <dd className="mt-0.5 font-medium">{t.generator.modeLabels[config.mode]}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {t.generator.steps.types}
                </dt>
                <dd className="mt-0.5 font-medium">
                  {config.questionTypes.map((qt) => t.questionTypes[qt]).join(' · ')}
                </dd>
              </div>
            </dl>

            {/* Zero-Key Friendly Generation Method Selector */}
            <div className="space-y-2.5">
              <h4 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                {t.generator.sourceTitle}
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(
                  [
                    { id: 'instant', Icon: Zap },
                    { id: 'web_bridge', Icon: MessageSquareText },
                    { id: 'openrouter', Icon: Sparkles },
                    { id: 'local_server', Icon: Server },
                  ] as const
                ).map(({ id, Icon }) => {
                  const selected = source === id;
                  const meta = t.generator.sources[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setSource(id);
                        setGenError('');
                        setConsentError('');
                      }}
                      className={cn(
                        'rounded-xl border p-4 text-start transition-colors cursor-pointer space-y-1.5',
                        selected
                          ? 'border-[#1D4ED8] bg-[#EBF1FE]/50 dark:border-[#3B82F6] dark:bg-[#1D4ED8]/15'
                          : 'border-[#E3E7EE] hover:bg-[#F8FAFC] dark:border-[#232836] dark:hover:bg-[#1A1E28]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          <Icon className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0" />
                          <span>{meta.title}</span>
                        </div>
                        <span className="text-[11px] font-medium text-[#059669] dark:text-[#34D399] whitespace-nowrap">
                          {meta.badge}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                        {meta.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {requiresConsent && (
              <div className="rounded-xl border border-[#E3E7EE] dark:border-[#232836] bg-[#F8FAFC] dark:bg-[#0F1218] p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {t.generator.consentTitle}
                    </div>
                    <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                      {t.generator.consentDesc}
                    </p>
                  </div>
                </div>
                <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentGranted}
                    onChange={(e) => {
                      onConsentChange(e.target.checked);
                      setConsentError('');
                    }}
                    className="mt-1"
                  />
                  <span>{t.generator.consentCheckbox}</span>
                </label>
                {consentError && (
                  <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{consentError}</p>
                )}
              </div>
            )}

            {source === 'openrouter' && !apiKey && (
              <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/50 dark:bg-[#451A03]/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <KeyRound className="h-4 w-4 text-[#B45309] dark:text-[#FBBF24] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[#92400E] dark:text-[#FDE68A]">
                      {t.generator.noApiKeyTitle}
                    </div>
                    <p className="mt-0.5 text-xs text-[#78350F] dark:text-[#FCD34D]">
                      {t.generator.noApiKeyDesc}
                    </p>
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={onOpenProviders}>
                  {t.generator.configureProvider}
                </Button>
              </div>
            )}

            {source === 'local_server' && !hasLocalServer && (
              <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FEF3C7]/50 dark:bg-[#451A03]/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Server className="h-4 w-4 text-[#B45309] dark:text-[#FBBF24] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[#92400E] dark:text-[#FDE68A]">
                      {t.generator.noLocalServerTitle}
                    </div>
                    <p className="mt-0.5 text-xs text-[#78350F] dark:text-[#FCD34D]">
                      {t.generator.noLocalServerDesc}
                    </p>
                  </div>
                </div>
                <Button variant="secondary" size="sm" onClick={onOpenProviders}>
                  {t.generator.configureProvider}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Step 9: Generate */}
        {step === 9 && (
          <div className="space-y-5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                {t.generator.steps.generate}
              </h3>
              <span className="text-xs font-medium text-[#1D4ED8] dark:text-[#60A5FA]">
                {t.generator.sources[source].title} · {t.generator.sources[source].badge}
              </span>
            </div>

            {source === 'web_bridge' ? (
              <div className="space-y-5 max-w-2xl">
                <div className="rounded-xl border border-[#E3E7EE] dark:border-[#232836] p-4 space-y-3">
                  <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    {t.generator.bridgeStep1Title}
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                    {t.generator.bridgeStep1Desc}
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="primary" onClick={() => void handleCopyBridgePrompt()}>
                      {bridgeCopied ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                      <span>
                        {bridgeCopied
                          ? t.generator.bridgePromptCopied
                          : t.generator.bridgeCopyPrompt}
                      </span>
                    </Button>
                    {bridgeMeta && (
                      <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {t.generator.bridgeCharsLabel}: {fmtNum(bridgeMeta.charCount)}
                      </span>
                    )}
                  </div>
                  {bridgeMeta?.truncated && (
                    <p className="text-xs text-[#B45309] dark:text-[#FBBF24]">
                      {t.generator.bridgeTruncatedHint}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-[#E3E7EE] dark:border-[#232836] p-4 space-y-3">
                  <div className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    {t.generator.bridgeStep2Title}
                  </div>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                    {t.generator.bridgeStep2Desc}
                  </p>
                  <Textarea
                    rows={6}
                    dir="ltr"
                    value={bridgeRawReply}
                    onChange={(e) => {
                      setBridgeRawReply(e.target.value);
                      setBridgePreview(null);
                      setBridgeError('');
                    }}
                    placeholder={t.generator.bridgePastePlaceholder}
                    className="font-mono text-xs"
                  />
                  {bridgeError && (
                    <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{bridgeError}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="secondary"
                      onClick={() => void handleValidateBridgeReply()}
                      disabled={!bridgeRawReply.trim()}
                    >
                      {t.generator.bridgeValidateBtn}
                    </Button>
                    {bridgePreview && (
                      <Button
                        variant="primary"
                        onClick={() => void handleImportBridgeQuiz()}
                        disabled={isGenerating}
                      >
                        <Wand2 className="h-4 w-4" />
                        <span>{t.generator.bridgeImportBtn}</span>
                      </Button>
                    )}
                  </div>
                  {bridgePreview && (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#059669] dark:text-[#34D399] font-medium">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span className="tabular-nums">
                        {fmtNum(bridgePreview.questions.length)} {t.generator.bridgeValidCount}
                      </span>
                      {bridgePreview.rejectedCount > 0 && (
                        <span className="text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                          ({fmtNum(bridgePreview.rejectedCount)} {t.generator.bridgeRejectedNote})
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : isGenerating ? (
              <div className="space-y-3 max-w-lg">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                    {t.generator.stages[stage]}
                  </span>
                  {stageDetail && (
                    <span className="text-xs text-[#64748B] tabular-nums">{stageDetail}</span>
                  )}
                </div>
                <ProgressBar value={stageProgressMap[stage]} />
                <div className="pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => abortRef.current?.abort()}
                  >
                    {t.generator.cancelGeneration}
                  </Button>
                </div>
              </div>
            ) : genError ? (
              <div className="space-y-4 max-w-xl">
                <div className="rounded-xl border border-[#DC2626]/30 bg-[#FEE2E2]/50 dark:bg-[#450A0A]/30 p-4 flex items-start gap-3">
                  <AlertCircle className="h-5 w-5 text-[#DC2626] dark:text-[#F87171] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-sm font-semibold text-[#991B1B] dark:text-[#FCA5A5]">
                      {t.generator.errorTitle}
                    </div>
                    <p className="mt-1 text-xs text-[#7F1D1D] dark:text-[#FECACA]">{genError}</p>
                    <p className="mt-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {t.generator.retryHint}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" onClick={() => void handleGenerate()}>
                    {t.common.retry}
                  </Button>
                  {source !== 'instant' && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setSource('instant');
                        setGenError('');
                      }}
                    >
                      <Zap className="h-4 w-4" />
                      <span>{t.generator.sources.instant.title}</span>
                    </Button>
                  )}
                  <Button variant="secondary" onClick={onOpenProviders}>
                    {t.generator.configureProvider}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 max-w-xl">
                {requiresConsent && !consentGranted && (
                  <label className="flex items-start gap-2.5 text-sm cursor-pointer rounded-lg border border-[#E3E7EE] dark:border-[#232836] p-3.5">
                    <input
                      type="checkbox"
                      checked={consentGranted}
                      onChange={(e) => {
                        onConsentChange(e.target.checked);
                        setConsentError('');
                      }}
                      className="mt-1"
                    />
                    <span>{t.generator.consentCheckbox}</span>
                  </label>
                )}
                {consentError && (
                  <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{consentError}</p>
                )}
                {source === 'openrouter' && !apiKey && (
                  <div className="text-xs text-[#B45309] dark:text-[#FBBF24] flex items-center gap-2">
                    <KeyRound className="h-4 w-4 shrink-0" />
                    <span>{t.generator.noApiKeyDesc}</span>
                  </div>
                )}
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={() => void handleGenerate()}
                    disabled={!canLaunchCurrentSource}
                  >
                    {source === 'instant' ? (
                      <Zap className="h-4 w-4" />
                    ) : (
                      <Wand2 className="h-4 w-4" />
                    )}
                    <span>
                      {source === 'instant'
                        ? t.generator.startInstantGeneration
                        : t.generator.startGeneration}
                    </span>
                  </Button>
                  {source !== 'instant' && !canLaunchCurrentSource && (
                    <Button
                      variant="secondary"
                      size="lg"
                      onClick={() => setSource('instant')}
                    >
                      <Zap className="h-4 w-4" />
                      <span>{t.generator.sources.instant.title}</span>
                    </Button>
                  )}
                  {(source === 'openrouter' || source === 'local_server') && !canLaunchCurrentSource && (
                    <Button variant="secondary" size="lg" onClick={onOpenProviders}>
                      {t.generator.configureProvider}
                    </Button>
                  )}
                </div>
                {stage === 'done' && (
                  <div className="flex items-center gap-2 text-sm text-[#059669] dark:text-[#34D399]">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{t.generator.stages.done}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Wizard Footer Controls */}
      <div className="flex items-center justify-between gap-3">
        <Button
          variant="secondary"
          disabled={step === 0 || isGenerating}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          <ArrowLeft className={cn('h-4 w-4', isRtl && 'rotate-180')} />
          <span>{t.common.back}</span>
        </Button>

        {step < STEP_KEYS.length - 1 ? (
          <Button
            variant="primary"
            disabled={!canProceed}
            onClick={() => setStep((s) => Math.min(STEP_KEYS.length - 1, s + 1))}
          >
            <span>{t.common.next}</span>
            <ArrowRight className={cn('h-4 w-4', isRtl && 'rotate-180')} />
          </Button>
        ) : source === 'web_bridge' ? (
          <Button
            variant="primary"
            disabled={isGenerating || !bridgePreview?.questions.length}
            onClick={() => void handleImportBridgeQuiz()}
          >
            <Wand2 className="h-4 w-4" />
            <span>{t.generator.bridgeImportBtn}</span>
          </Button>
        ) : (
          <Button
            variant="primary"
            disabled={isGenerating || !canLaunchCurrentSource}
            onClick={() => void handleGenerate()}
          >
            {source === 'instant' ? <Zap className="h-4 w-4" /> : <Wand2 className="h-4 w-4" />}
            <span>
              {source === 'instant'
                ? t.generator.startInstantGeneration
                : t.generator.startGeneration}
            </span>
          </Button>
        )}
      </div>
    </div>
  );
};
