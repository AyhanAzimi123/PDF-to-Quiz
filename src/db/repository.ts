import { db, DEFAULT_PROVIDER_SETTINGS, DEFAULT_USER_SETTINGS } from './database';
import type {
  AIProviderSettings,
  BookmarkRecord,
  ChapterRecord,
  DocumentPageRecord,
  DocumentRecord,
  QuizAttemptRecord,
  QuizQuestion,
  QuizRecord,
  UserSettings,
} from '../types';
import { generateId } from '../utils/cn';

export const repository = {
  // --- Settings ---
  async getSettings(): Promise<UserSettings> {
    const existing = await db.settings.get('default');
    return existing ? { ...DEFAULT_USER_SETTINGS, ...existing } : DEFAULT_USER_SETTINGS;
  },

  async saveSettings(partial: Partial<UserSettings>): Promise<UserSettings> {
    const current = await this.getSettings();
    const next: UserSettings = { ...current, ...partial, id: 'default' };
    await db.settings.put(next);
    return next;
  },

  async getProviderSettings(): Promise<AIProviderSettings> {
    const existing = await db.providerSettings.get('default');
    if (!existing) {
      const { id: _ignored, ...rest } = DEFAULT_PROVIDER_SETTINGS;
      return rest;
    }
    const { id: _ignored, ...rest } = existing;
    return rest;
  },

  async saveProviderSettings(partial: Partial<AIProviderSettings>): Promise<AIProviderSettings> {
    const current = await this.getProviderSettings();
    const next = { ...current, ...partial, id: 'default' as const };
    await db.providerSettings.put(next);
    const { id: _ignored, ...rest } = next;
    return rest;
  },

  // --- Documents ---
  async listDocuments(): Promise<DocumentRecord[]> {
    return db.documents.orderBy('updatedAt').reverse().toArray();
  },

  async getDocument(id: string): Promise<DocumentRecord | undefined> {
    return db.documents.get(id);
  },

  async getDocumentBlob(documentId: string): Promise<Blob | undefined> {
    const record = await db.documentBlobs.get(documentId);
    return record?.blob;
  },

  async saveDocumentPackage(params: {
    doc: DocumentRecord;
    blob: Blob;
    pages: DocumentPageRecord[];
    chapters: ChapterRecord[];
  }): Promise<void> {
    await db.transaction(
      'rw',
      [db.documents, db.documentBlobs, db.documentPages, db.chapters],
      async () => {
        await db.documents.put(params.doc);
        await db.documentBlobs.put({
          documentId: params.doc.id,
          blob: params.blob,
          mimeType: params.blob.type || 'application/pdf',
        });
        await db.documentPages.where('documentId').equals(params.doc.id).delete();
        if (params.pages.length > 0) {
          await db.documentPages.bulkPut(params.pages);
        }
        await db.chapters.where('documentId').equals(params.doc.id).delete();
        if (params.chapters.length > 0) {
          await db.chapters.bulkPut(params.chapters);
        }
      }
    );
  },

  async updateDocument(id: string, changes: Partial<DocumentRecord>): Promise<void> {
    await db.documents.update(id, { ...changes, updatedAt: Date.now() });
  },

  async deleteDocument(id: string, deleteAssociatedQuizzes: boolean): Promise<void> {
    await db.transaction(
      'rw',
      [
        db.documents,
        db.documentBlobs,
        db.documentPages,
        db.chapters,
        db.quizzes,
        db.questions,
        db.quizAttempts,
        db.bookmarks,
      ],
      async () => {
        await db.documents.delete(id);
        await db.documentBlobs.delete(id);
        await db.documentPages.where('documentId').equals(id).delete();
        await db.chapters.where('documentId').equals(id).delete();
        await db.bookmarks.where('documentId').equals(id).delete();

        if (deleteAssociatedQuizzes) {
          const quizzes = await db.quizzes.where('documentId').equals(id).toArray();
          const quizIds = quizzes.map((q) => q.id);
          await db.quizzes.where('documentId').equals(id).delete();
          for (const qId of quizIds) {
            await db.questions.where('quizId').equals(qId).delete();
            await db.quizAttempts.where('quizId').equals(qId).delete();
          }
        }
      }
    );
  },

  // --- Pages & Chapters ---
  async getDocumentPages(documentId: string): Promise<DocumentPageRecord[]> {
    const pages = await db.documentPages.where('documentId').equals(documentId).toArray();
    return pages.sort((a, b) => a.pageNumber - b.pageNumber);
  },

  async getPagesByNumbers(documentId: string, pageNumbers: number[]): Promise<DocumentPageRecord[]> {
    const ids = pageNumbers.map((p) => `${documentId}:${p}`);
    const records = await db.documentPages.bulkGet(ids);
    return records
      .filter((r): r is DocumentPageRecord => Boolean(r))
      .sort((a, b) => a.pageNumber - b.pageNumber);
  },

  async updatePage(page: DocumentPageRecord): Promise<void> {
    await db.documentPages.put(page);
  },

  async getChapters(documentId: string): Promise<ChapterRecord[]> {
    const chapters = await db.chapters.where('documentId').equals(documentId).toArray();
    return chapters.sort((a, b) => a.startPage - b.startPage);
  },

  async saveChapters(documentId: string, chapters: ChapterRecord[]): Promise<void> {
    await db.transaction('rw', db.chapters, async () => {
      await db.chapters.where('documentId').equals(documentId).delete();
      if (chapters.length > 0) {
        await db.chapters.bulkPut(chapters);
      }
    });
  },

  // --- Quizzes & Questions ---
  async listQuizzes(): Promise<QuizRecord[]> {
    return db.quizzes.orderBy('createdAt').reverse().toArray();
  },

  async getQuiz(id: string): Promise<QuizRecord | undefined> {
    return db.quizzes.get(id);
  },

  async getQuizQuestions(quizId: string): Promise<QuizQuestion[]> {
    return db.questions.where('quizId').equals(quizId).toArray();
  },

  async listAllQuestions(): Promise<QuizQuestion[]> {
    return db.questions.toArray();
  },

  async saveQuizWithQuestions(quiz: QuizRecord, questions: QuizQuestion[]): Promise<void> {
    await db.transaction('rw', [db.quizzes, db.questions], async () => {
      await db.quizzes.put(quiz);
      await db.questions.where('quizId').equals(quiz.id).delete();
      if (questions.length > 0) {
        await db.questions.bulkPut(questions);
      }
    });
  },

  async addQuestionToQuiz(question: QuizQuestion): Promise<void> {
    await db.transaction('rw', [db.quizzes, db.questions], async () => {
      await db.questions.put(question);
      const quiz = await db.quizzes.get(question.quizId);
      if (quiz) {
        const count = await db.questions.where('quizId').equals(question.quizId).count();
        await db.quizzes.update(quiz.id, { questionCount: count, updatedAt: Date.now() });
      }
    });
  },

  async deleteQuiz(id: string): Promise<void> {
    await db.transaction('rw', [db.quizzes, db.questions, db.quizAttempts, db.bookmarks], async () => {
      await db.quizzes.delete(id);
      await db.questions.where('quizId').equals(id).delete();
      await db.quizAttempts.where('quizId').equals(id).delete();
      await db.bookmarks.where('quizId').equals(id).delete();
    });
  },

  // --- Attempts ---
  async listAttempts(): Promise<QuizAttemptRecord[]> {
    return db.quizAttempts.orderBy('startedAt').reverse().toArray();
  },

  async getAttempt(id: string): Promise<QuizAttemptRecord | undefined> {
    return db.quizAttempts.get(id);
  },

  async saveAttempt(attempt: QuizAttemptRecord): Promise<void> {
    await db.quizAttempts.put(attempt);
  },

  // --- Bookmarks ---
  async listBookmarks(type?: 'question' | 'page'): Promise<BookmarkRecord[]> {
    const all = type
      ? await db.bookmarks.where('type').equals(type).toArray()
      : await db.bookmarks.toArray();
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },

  async toggleQuestionBookmark(params: {
    questionId: string;
    quizId: string;
    documentId?: string;
  }): Promise<boolean> {
    const existing = await db.bookmarks
      .where('targetId')
      .equals(params.questionId)
      .and((b) => b.type === 'question')
      .first();
    if (existing) {
      await db.bookmarks.delete(existing.id);
      return false;
    }
    await db.bookmarks.put({
      id: generateId('bm'),
      type: 'question',
      targetId: params.questionId,
      quizId: params.quizId,
      documentId: params.documentId,
      createdAt: Date.now(),
    });
    return true;
  },

  async removeBookmark(id: string): Promise<void> {
    await db.bookmarks.delete(id);
  },

  // --- Storage & Cleanup ---
  async getStorageUsage(): Promise<{ usage: number; quota: number; estimatedLocalBytes: number }> {
    let usage = 0;
    let quota = 0;
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        usage = est.usage ?? 0;
        quota = est.quota ?? 0;
      } catch {
        // Fallback below
      }
    }
    const docs = await db.documents.toArray();
    const estimatedLocalBytes = docs.reduce((sum, d) => sum + (d.fileSize || 0), 0);
    return {
      usage: usage || estimatedLocalBytes,
      quota: quota || 500 * 1024 * 1024,
      estimatedLocalBytes,
    };
  },

  async clearAllData(): Promise<void> {
    await db.transaction(
      'rw',
      [
        db.documents,
        db.documentBlobs,
        db.documentPages,
        db.chapters,
        db.quizzes,
        db.questions,
        db.quizAttempts,
        db.bookmarks,
        db.settings,
        db.providerSettings,
      ],
      async () => {
        await Promise.all([
          db.documents.clear(),
          db.documentBlobs.clear(),
          db.documentPages.clear(),
          db.chapters.clear(),
          db.quizzes.clear(),
          db.questions.clear(),
          db.quizAttempts.clear(),
          db.bookmarks.clear(),
          db.settings.clear(),
          db.providerSettings.clear(),
        ]);
      }
    );
  },
};
