import type {
  AIProviderSettings,
  ConcreteDifficulty,
  GenerationConfig,
  GenerationSource,
  QuizQuestion,
  QuizRecord,
} from '../../types';
import { repository } from '../../db/repository';
import { generateId } from '../../utils/cn';
import { openRouterProvider } from '../ai/openrouter';
import { completeWithLocalServer } from '../ai/localServer';
import {
  buildAiGradingPrompts,
  buildQuizGenerationPrompts,
  buildSimilarQuestionPrompts,
  buildSimplifyExplanationPrompts,
} from '../ai/prompts';
import { chunkPagesWithCitations, extractJsonFromResponse } from '../ai/sanitize';
import { validateAndNormalizeQuestions } from './validator';
import { generateLocalQuestionsFromPages } from './localGenerator';

export type GenerationStage =
  | 'preparing'
  | 'extracting'
  | 'chunking'
  | 'generating'
  | 'validating'
  | 'saving'
  | 'done';

export interface GenerationResult {
  quiz: QuizRecord;
  questions: QuizQuestion[];
  warning?: string;
}

async function runConfiguredCompletion(params: {
  apiKey: string;
  providerSettings: AIProviderSettings;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxTokens: number;
  expectJson: boolean;
  signal?: AbortSignal;
}) {
  const { providerSettings, apiKey, ...rest } = params;
  if (providerSettings.providerId === 'local_server' && providerSettings.localServerUrl && providerSettings.localServerModel) {
    return completeWithLocalServer(providerSettings.localServerUrl, {
      modelId: providerSettings.localServerModel,
      timeoutMs: providerSettings.requestTimeoutSeconds * 1000,
      ...rest,
    });
  }
  return openRouterProvider.complete(apiKey, {
    modelId: providerSettings.preferFreeRouting ? 'openrouter/free' : providerSettings.modelId,
    timeoutMs: providerSettings.requestTimeoutSeconds * 1000,
    ...rest,
  });
}

export async function generateQuizFromDocument(params: {
  config: GenerationConfig;
  source?: GenerationSource;
  apiKey: string;
  providerSettings: AIProviderSettings;
  adaptiveDifficulty: ConcreteDifficulty;
  onStage: (stage: GenerationStage, detail?: string) => void;
  signal?: AbortSignal;
}): Promise<GenerationResult> {
  const {
    config,
    source = 'instant',
    apiKey,
    providerSettings,
    adaptiveDifficulty,
    onStage,
    signal,
  } = params;

  onStage('preparing');
  const doc = await repository.getDocument(config.documentId);
  if (!doc) {
    throw new Error('Document not found.');
  }

  onStage('extracting');
  const pages = await repository.getPagesByNumbers(config.documentId, config.selectedPages);
  const nonEmptyPages = pages.filter((p) => p.text.trim().length > 0);
  if (nonEmptyPages.length === 0) {
    throw new Error('Selected pages contain no extractable text. Run OCR or pick other pages.');
  }

  const targetDifficulty: ConcreteDifficulty =
    config.difficulty === 'adaptive' ? adaptiveDifficulty : config.difficulty;
  const quizId = generateId('quiz');
  const targetCount = Math.max(1, config.questionCount);

  // --- Mode 1: Instant Local Study Engine (Zero Key, Offline, Immediate) ---
  if (source === 'instant') {
    onStage('generating', `0 / ${targetCount}`);
    const generated = generateLocalQuestionsFromPages({
      pages: nonEmptyPages.map((p) => ({ pageNumber: p.pageNumber, text: p.text })),
      quizId,
      documentId: config.documentId,
      questionCount: targetCount,
      questionTypes: config.questionTypes,
      difficulty: targetDifficulty,
      language: config.language,
      cognitiveCategories: config.cognitiveCategories,
      defaultTopic: doc.title.slice(0, 32),
    });

    if (generated.length === 0) {
      throw new Error(
        'Not enough structured sentences were found on these pages to build instant questions. Select more pages or use the Free AI Chat Bridge.'
      );
    }

    onStage('validating');
    const warning =
      generated.length < targetCount
        ? `Generated ${generated.length} of ${targetCount} grounded questions from the available text.`
        : undefined;

    onStage('saving');
    const now = Date.now();
    const quiz: QuizRecord = {
      id: quizId,
      title: config.quizTitle.trim() || `${doc.title} — Quiz`,
      documentId: doc.id,
      documentTitle: doc.title,
      createdAt: now,
      updatedAt: now,
      mode: config.mode,
      feedbackMode: config.feedbackMode,
      difficulty: config.difficulty,
      language: config.language,
      selectedPages: [...config.selectedPages],
      selectedChapters: [...config.selectedChapterIds],
      questionCount: generated.length,
      timeLimitMinutes: config.timeLimitMinutes > 0 ? config.timeLimitMinutes : undefined,
      providerName: 'Instant Local Engine',
      modelId: 'offline-extractive',
      generationWarning: warning,
    };
    await repository.saveQuizWithQuestions(quiz, generated);
    onStage('done');
    return { quiz, questions: generated, warning };
  }

  // --- Mode 2 & 3: OpenRouter or Key-Free Local AI Server (Ollama / LM Studio) ---
  onStage('chunking');
  const chunks = chunkPagesWithCitations(nonEmptyPages, 9500);
  if (chunks.length === 0) {
    throw new Error('No readable text chunks available.');
  }

  const allValid: QuizQuestion[] = [];
  const seenPrompts = new Set<string>();
  const maxChunksToCall = Math.min(chunks.length, targetCount);
  const activeChunks = chunks.slice(0, maxChunksToCall);

  const perChunkBase = Math.floor(targetCount / activeChunks.length);
  let remainder = targetCount % activeChunks.length;
  let lastModelUsed =
    source === 'local_server'
      ? providerSettings.localServerModel || 'local-model'
      : providerSettings.modelId;

  onStage('generating', `0 / ${targetCount}`);

  for (let i = 0; i < activeChunks.length; i++) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const chunk = activeChunks[i];
    const askCount = Math.max(1, perChunkBase + (remainder > 0 ? 1 : 0));
    if (remainder > 0) remainder--;

    const { systemPrompt, userPrompt } = buildQuizGenerationPrompts({
      chunkText: chunk.text,
      chunkPages: chunk.pages,
      count: askCount,
      questionTypes: config.questionTypes,
      difficulty: targetDifficulty,
      language: config.language,
      cognitiveCategories: config.cognitiveCategories,
      learningObjectives: config.learningObjectives,
    });

    const completion =
      source === 'local_server'
        ? await completeWithLocalServer(providerSettings.localServerUrl || 'http://localhost:11434/v1', {
            modelId: providerSettings.localServerModel || '',
            systemPrompt,
            userPrompt,
            temperature: providerSettings.temperature,
            maxTokens: providerSettings.maxTokens,
            timeoutMs: providerSettings.requestTimeoutSeconds * 1000,
            expectJson: true,
            signal,
          })
        : await openRouterProvider.complete(apiKey, {
            modelId: providerSettings.preferFreeRouting ? 'openrouter/free' : providerSettings.modelId,
            systemPrompt,
            userPrompt,
            temperature: providerSettings.temperature,
            maxTokens: providerSettings.maxTokens,
            timeoutMs: providerSettings.requestTimeoutSeconds * 1000,
            expectJson: true,
            signal,
          });
    lastModelUsed = completion.modelUsed;

    onStage('validating');
    const json = extractJsonFromResponse(completion.text);
    const validated = validateAndNormalizeQuestions(json, {
      quizId,
      documentId: config.documentId,
      allowedPages: config.selectedPages,
      fallbackDifficulty: targetDifficulty,
      fallbackCognitive: config.cognitiveCategories[0] || 'understanding',
      defaultTopic: doc.title.slice(0, 32),
    });

    for (const q of validated.validQuestions) {
      const key = q.prompt.toLowerCase().trim();
      if (!seenPrompts.has(key) && allValid.length < targetCount) {
        seenPrompts.add(key);
        allValid.push(q);
      }
    }

    onStage('generating', `${allValid.length} / ${targetCount}`);
    if (allValid.length >= targetCount) break;
  }

  if (allValid.length === 0) {
    throw new Error('Malformed AI response: no valid questions passed schema validation.');
  }

  const warning =
    allValid.length < targetCount
      ? `Generated ${allValid.length} of ${targetCount} requested valid questions.`
      : undefined;

  onStage('saving');
  const now = Date.now();
  const quiz: QuizRecord = {
    id: quizId,
    title: config.quizTitle.trim() || `${doc.title} — Quiz`,
    documentId: doc.id,
    documentTitle: doc.title,
    createdAt: now,
    updatedAt: now,
    mode: config.mode,
    feedbackMode: config.feedbackMode,
    difficulty: config.difficulty,
    language: config.language,
    selectedPages: [...config.selectedPages],
    selectedChapters: [...config.selectedChapterIds],
    questionCount: allValid.length,
    timeLimitMinutes: config.timeLimitMinutes > 0 ? config.timeLimitMinutes : undefined,
    providerName: source === 'local_server' ? 'Local AI Server' : 'OpenRouter',
    modelId: lastModelUsed,
    generationWarning: warning,
  };

  await repository.saveQuizWithQuestions(quiz, allValid);
  onStage('done');
  return { quiz, questions: allValid, warning };
}

export async function buildCopyableQuizPrompt(params: {
  config: GenerationConfig;
  adaptiveDifficulty: ConcreteDifficulty;
}): Promise<{ prompt: string; pageCount: number; charCount: number; truncated: boolean }> {
  const { config, adaptiveDifficulty } = params;
  const pages = await repository.getPagesByNumbers(config.documentId, config.selectedPages);
  const nonEmptyPages = pages.filter((p) => p.text.trim().length > 0);
  if (nonEmptyPages.length === 0) {
    throw new Error('Selected pages contain no extractable text.');
  }

  const chunks = chunkPagesWithCitations(nonEmptyPages, 12000);
  const primary = chunks[0];
  const targetDifficulty: ConcreteDifficulty =
    config.difficulty === 'adaptive' ? adaptiveDifficulty : config.difficulty;

  const { systemPrompt, userPrompt } = buildQuizGenerationPrompts({
    chunkText: primary.text,
    chunkPages: primary.pages,
    count: Math.max(1, config.questionCount),
    questionTypes: config.questionTypes,
    difficulty: targetDifficulty,
    language: config.language,
    cognitiveCategories: config.cognitiveCategories,
    learningObjectives: config.learningObjectives,
  });

  const combined = `${systemPrompt}\n\n${userPrompt}\n\nIMPORTANT: Reply ONLY with the valid JSON object inside a single \`\`\`json code block so it can be pasted straight back into PDF Quizzer.`;
  return {
    prompt: combined,
    pageCount: primary.pages.length,
    charCount: combined.length,
    truncated: chunks.length > 1,
  };
}

export async function previewImportedQuizJson(params: {
  rawResponse: string;
  config: GenerationConfig;
  adaptiveDifficulty: ConcreteDifficulty;
}): Promise<{ questions: QuizQuestion[]; rejectedCount: number; targetDifficulty: ConcreteDifficulty }> {
  const doc = await repository.getDocument(params.config.documentId);
  if (!doc) throw new Error('Document not found.');

  const targetDifficulty: ConcreteDifficulty =
    params.config.difficulty === 'adaptive' ? params.adaptiveDifficulty : params.config.difficulty;

  const json = extractJsonFromResponse(params.rawResponse);
  const quizId = generateId('quiz');
  const validated = validateAndNormalizeQuestions(json, {
    quizId,
    documentId: params.config.documentId,
    allowedPages: params.config.selectedPages,
    fallbackDifficulty: targetDifficulty,
    fallbackCognitive: params.config.cognitiveCategories[0] || 'understanding',
    defaultTopic: doc.title.slice(0, 32),
  });

  if (validated.validQuestions.length === 0) {
    throw new Error('No valid questions were found in the pasted reply. Make sure you copied the full JSON response.');
  }

  return {
    questions: validated.validQuestions,
    rejectedCount: validated.rejectedCount,
    targetDifficulty,
  };
}

export async function saveImportedQuizQuestions(params: {
  config: GenerationConfig;
  questions: QuizQuestion[];
}): Promise<GenerationResult> {
  const { config, questions } = params;
  const doc = await repository.getDocument(config.documentId);
  if (!doc) throw new Error('Document not found.');
  if (questions.length === 0) throw new Error('No valid questions to save.');

  const quizId = questions[0].quizId || generateId('quiz');
  const normalizedQuestions = questions.map((q) => ({ ...q, quizId }));
  const now = Date.now();
  const quiz: QuizRecord = {
    id: quizId,
    title: config.quizTitle.trim() || `${doc.title} — Quiz`,
    documentId: doc.id,
    documentTitle: doc.title,
    createdAt: now,
    updatedAt: now,
    mode: config.mode,
    feedbackMode: config.feedbackMode,
    difficulty: config.difficulty,
    language: config.language,
    selectedPages: [...config.selectedPages],
    selectedChapters: [...config.selectedChapterIds],
    questionCount: normalizedQuestions.length,
    timeLimitMinutes: config.timeLimitMinutes > 0 ? config.timeLimitMinutes : undefined,
    providerName: 'Free AI Chat Bridge',
    modelId: 'imported-json',
  };

  await repository.saveQuizWithQuestions(quiz, normalizedQuestions);
  return { quiz, questions: normalizedQuestions };
}

export async function evaluateOpenEndedWithAi(params: {
  question: QuizQuestion;
  userAnswer: string;
  apiKey: string;
  providerSettings: AIProviderSettings;
  language: 'en' | 'fa';
}): Promise<{
  suggestedScore: number;
  explanation: string;
  expectedAnswer: string;
  missingConcepts: string[];
  rubricBreakdown?: { criterion: string; met: boolean; note: string }[];
}> {
  const { systemPrompt, userPrompt } = buildAiGradingPrompts({
    question: params.question,
    userAnswer: params.userAnswer,
    language: params.language,
  });

  const completion = await runConfiguredCompletion({
    apiKey: params.apiKey,
    providerSettings: params.providerSettings,
    systemPrompt,
    userPrompt,
    temperature: 0.2,
    maxTokens: 900,
    expectJson: true,
  });

  const parsed = extractJsonFromResponse(completion.text) as Record<string, unknown>;
  const rawScore = Number(parsed?.suggestedScore ?? 0);
  const clamped = Number.isFinite(rawScore) ? Math.max(0, Math.min(1, rawScore)) : 0;

  return {
    suggestedScore: clamped,
    explanation: typeof parsed?.explanation === 'string' ? parsed.explanation : '',
    expectedAnswer:
      typeof parsed?.expectedAnswer === 'string'
        ? parsed.expectedAnswer
        : String(params.question.correctAnswer),
    missingConcepts: Array.isArray(parsed?.missingConcepts)
      ? parsed.missingConcepts.map(String)
      : [],
    rubricBreakdown: Array.isArray(parsed?.rubricBreakdown)
      ? parsed.rubricBreakdown.map((item) => {
          const obj = item as Record<string, unknown>;
          return {
            criterion: String(obj?.criterion ?? ''),
            met: Boolean(obj?.met),
            note: String(obj?.note ?? ''),
          };
        })
      : undefined,
  };
}

export async function simplifyExplanationWithAi(params: {
  question: QuizQuestion;
  apiKey: string;
  providerSettings: AIProviderSettings;
  language: 'en' | 'fa';
}): Promise<string> {
  const { systemPrompt, userPrompt } = buildSimplifyExplanationPrompts({
    question: params.question,
    language: params.language,
  });
  const completion = await runConfiguredCompletion({
    apiKey: params.apiKey,
    providerSettings: params.providerSettings,
    systemPrompt,
    userPrompt,
    temperature: 0.4,
    maxTokens: 600,
    expectJson: false,
  });
  return completion.text.trim();
}

export async function generateSimilarQuestionWithAi(params: {
  question: QuizQuestion;
  apiKey: string;
  providerSettings: AIProviderSettings;
  language: 'en' | 'fa';
}): Promise<QuizQuestion> {
  const { systemPrompt, userPrompt } = buildSimilarQuestionPrompts({
    question: params.question,
    language: params.language,
  });
  const completion = await runConfiguredCompletion({
    apiKey: params.apiKey,
    providerSettings: params.providerSettings,
    systemPrompt,
    userPrompt,
    temperature: 0.5,
    maxTokens: 1200,
    expectJson: true,
  });
  const json = extractJsonFromResponse(completion.text);
  const validated = validateAndNormalizeQuestions(json, {
    quizId: params.question.quizId,
    documentId: params.question.documentId,
    allowedPages: params.question.sourcePages,
    fallbackDifficulty: params.question.difficulty,
    fallbackCognitive: params.question.cognitiveCategory,
    defaultTopic: params.question.topic,
  });
  if (validated.validQuestions.length === 0) {
    throw new Error('Could not generate a valid similar question.');
  }
  return validated.validQuestions[0];
}
