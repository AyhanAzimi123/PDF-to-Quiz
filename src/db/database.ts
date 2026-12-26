import Dexie, { type Table } from 'dexie';
import type {
  AIProviderSettings,
  BookmarkRecord,
  ChapterRecord,
  DocumentBlobRecord,
  DocumentPageRecord,
  DocumentRecord,
  QuizAttemptRecord,
  QuizQuestion,
  QuizRecord,
  UserSettings,
} from '../types';

export interface AIProviderSettingsRecord extends AIProviderSettings {
  id: 'default';
}

export class PDFQuizzerDB extends Dexie {
  documents!: Table<DocumentRecord, string>;
  documentBlobs!: Table<DocumentBlobRecord, string>;
  documentPages!: Table<DocumentPageRecord, string>;
  chapters!: Table<ChapterRecord, string>;
  quizzes!: Table<QuizRecord, string>;
  questions!: Table<QuizQuestion, string>;
  quizAttempts!: Table<QuizAttemptRecord, string>;
  bookmarks!: Table<BookmarkRecord, string>;
  settings!: Table<UserSettings, string>;
  providerSettings!: Table<AIProviderSettingsRecord, string>;

  constructor() {
    super('pdf-quizzer-db');

    this.version(1).stores({
      documents: 'id, title, createdAt, updatedAt, status',
      documentBlobs: 'documentId',
      documentPages: 'id, documentId, pageNumber, [documentId+pageNumber]',
      chapters: 'id, documentId, startPage',
      quizzes: 'id, documentId, createdAt, updatedAt, mode',
      questions: 'id, quizId, documentId, type, difficulty, topic',
      quizAttempts: 'id, quizId, documentId, status, startedAt, completedAt',
      bookmarks: 'id, type, targetId, documentId, quizId, createdAt',
      settings: 'id',
      providerSettings: 'id',
    });
  }
}

export const db = new PDFQuizzerDB();

export const DEFAULT_USER_SETTINGS: UserSettings = {
  id: 'default',
  language: 'en',
  theme: 'system',
  numeralMode: 'auto',
  calendarMode: 'auto',
  fontScale: 'md',
  reducedMotion: false,
  defaultZoom: 1.0,
  ocrLanguage: 'eng+fas',
  defaultQuizMode: 'practice',
  defaultDifficulty: 'medium',
  defaultFeedbackMode: 'immediate',
  defaultTimerMinutes: 0,
  persistApiKeyLocally: false,
  externalTransferConsented: false,
  sidebarCollapsed: false,
};

export const DEFAULT_PROVIDER_SETTINGS: AIProviderSettingsRecord = {
  id: 'default',
  providerId: 'openrouter',
  modelId: 'openrouter/free',
  temperature: 0.35,
  maxTokens: 3200,
  requestTimeoutSeconds: 60,
  preferFreeRouting: true,
  localModelId: 'Llama-3.2-3B-Instruct-q4f16_1-MLC',
  localServerUrl: 'http://localhost:11434/v1',
  localServerModel: '',
};
