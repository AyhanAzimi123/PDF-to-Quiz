export type Language = 'en' | 'fa';
export type ThemeMode = 'light' | 'dark' | 'system';
export type NumeralMode = 'auto' | 'en' | 'fa';
export type CalendarMode = 'auto' | 'gregorian' | 'jalali';
export type FontScale = 'sm' | 'md' | 'lg';

export type AppView =
  | 'dashboard'
  | 'library'
  | 'reader'
  | 'generator'
  | 'quiz'
  | 'results'
  | 'revision'
  | 'analytics'
  | 'settings'
  | 'providers'
  | 'help';

export type QuestionType =
  | 'multiple_choice'
  | 'true_false'
  | 'short_answer'
  | 'fill_blank'
  | 'numerical'
  | 'essay'
  | 'matching'
  | 'ordering';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'adaptive';
export type ConcreteDifficulty = 'easy' | 'medium' | 'hard';

export type CognitiveCategory =
  | 'memorization'
  | 'understanding'
  | 'application'
  | 'analysis'
  | 'evaluation'
  | 'problem_solving';

export type QuizMode = 'practice' | 'exam' | 'revision';
export type FeedbackMode = 'immediate' | 'checkpoint' | 'after_submit';

export type ProcessingStatus = 'pending' | 'processing' | 'ready' | 'needs_ocr' | 'error';

export interface DocumentRecord {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  createdAt: number;
  updatedAt: number;
  lastReadPage: number;
  status: ProcessingStatus;
  languageHint: 'en' | 'fa' | 'mixed' | 'unknown';
  lowTextPages: number[];
  ocrPages: number[];
  author?: string;
  subject?: string;
  errorMessage?: string;
  tags: string[];
  bookmarkedPages: number[];
  isSample?: boolean;
}

export interface DocumentBlobRecord {
  documentId: string;
  blob: Blob;
  mimeType: string;
}

export interface DocumentPageRecord {
  id: string; // `${documentId}:${pageNumber}`
  documentId: string;
  pageNumber: number;
  text: string;
  charCount: number;
  source: 'pdf_text' | 'ocr' | 'empty';
  ocrConfidence?: number;
  ocrLanguage?: string;
}

export interface ChapterRecord {
  id: string;
  documentId: string;
  title: string;
  level: number;
  startPage: number;
  endPage: number;
  isManual: boolean;
  confidence: 'high' | 'medium' | 'low';
}

export interface MatchingPair {
  id: string;
  left: string;
  right: string;
}

export interface QuizQuestion {
  id: string;
  quizId: string;
  documentId?: string;
  type: QuestionType;
  prompt: string;
  options?: string[];
  correctAnswer: string | boolean | number | string[] | Record<string, string>;
  explanation: string;
  difficulty: ConcreteDifficulty;
  cognitiveCategory: CognitiveCategory;
  sourcePages: number[];
  sourceExcerpt?: string;
  topic: string;
  chapterTitle?: string;
  rubric?: string[];
  unit?: string;
  tolerance?: number;
  blanksCount?: number;
  matchingPairs?: MatchingPair[];
  orderingItems?: string[];
  wrongOptionHints?: Record<string, string>;
}

export interface QuizRecord {
  id: string;
  title: string;
  documentId?: string;
  documentTitle?: string;
  createdAt: number;
  updatedAt: number;
  mode: QuizMode;
  feedbackMode: FeedbackMode;
  difficulty: Difficulty;
  language: Language;
  selectedPages: number[];
  selectedChapters: string[];
  questionCount: number;
  timeLimitMinutes?: number;
  providerName?: string;
  modelId?: string;
  generationWarning?: string;
  isRevisionQuiz?: boolean;
}

export type UserAnswerValue =
  | string
  | boolean
  | number
  | string[]
  | Record<string, string>
  | null;

export interface UserAnswerRecord {
  questionId: string;
  value: UserAnswerValue;
  unitInput?: string;
  flagged: boolean;
  submitted: boolean;
  isCorrect?: boolean;
  score: number; // 0 to 1
  gradingSource: 'deterministic' | 'ai' | 'manual_override' | 'pending';
  aiFeedback?: {
    suggestedScore: number;
    explanation: string;
    expectedAnswer: string;
    missingConcepts: string[];
    rubricBreakdown?: { criterion: string; met: boolean; note: string }[];
  };
  answeredAt: number;
  timeSpentSeconds: number;
}

export interface QuizAttemptRecord {
  id: string;
  quizId: string;
  documentId?: string;
  mode: QuizMode;
  startedAt: number;
  completedAt?: number;
  currentIndex: number;
  status: 'in_progress' | 'completed';
  answers: Record<string, UserAnswerRecord>;
  scorePercent: number;
  correctCount: number;
  totalCount: number;
  elapsedSeconds: number;
  checkpointSize?: number;
}

export interface BookmarkRecord {
  id: string;
  type: 'question' | 'page';
  targetId: string; // questionId or `${documentId}:${pageNumber}`
  documentId?: string;
  quizId?: string;
  pageNumber?: number;
  note?: string;
  createdAt: number;
}

export interface UserSettings {
  id: 'default';
  language: Language;
  theme: ThemeMode;
  numeralMode: NumeralMode;
  calendarMode: CalendarMode;
  fontScale: FontScale;
  reducedMotion: boolean;
  defaultZoom: number;
  ocrLanguage: 'eng' | 'fas' | 'eng+fas';
  defaultQuizMode: QuizMode;
  defaultDifficulty: Difficulty;
  defaultFeedbackMode: FeedbackMode;
  defaultTimerMinutes: number;
  persistApiKeyLocally: boolean;
  externalTransferConsented: boolean;
  sidebarCollapsed: boolean;
}

export type GenerationSource = 'instant' | 'web_bridge' | 'openrouter' | 'local_server';

export interface AIProviderSettings {
  providerId: 'openrouter' | 'local' | 'local_server';
  modelId: string;
  temperature: number;
  maxTokens: number;
  requestTimeoutSeconds: number;
  preferFreeRouting: boolean;
  localModelId: string;
  localServerUrl?: string;
  localServerModel?: string;
}

export interface AIModelInfo {
  id: string;
  name: string;
  contextLength: number;
  isFree: boolean;
  supportsJson: boolean;
  description?: string;
  pricingPrompt?: string;
  pricingCompletion?: string;
}

export interface GenerationConfig {
  documentId: string;
  selectedPages: number[];
  selectedChapterIds: string[];
  questionCount: number;
  questionTypes: QuestionType[];
  typeCounts: Partial<Record<QuestionType, number>>;
  difficulty: Difficulty;
  language: Language;
  cognitiveCategories: CognitiveCategory[];
  learningObjectives: string;
  mode: QuizMode;
  feedbackMode: FeedbackMode;
  timeLimitMinutes: number;
  quizTitle: string;
}

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
}
