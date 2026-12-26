import { z } from 'zod';
import { db } from './database';

export const BACKUP_SCHEMA_VERSION = 1;

const backupSchema = z.object({
  schemaVersion: z.number().int().positive(),
  exportedAt: z.number(),
  app: z.literal('pdf-quizzer'),
  includesBlobs: z.boolean().optional(),
  data: z.object({
    documents: z.array(z.any()).default([]),
    documentPages: z.array(z.any()).default([]),
    chapters: z.array(z.any()).default([]),
    quizzes: z.array(z.any()).default([]),
    questions: z.array(z.any()).default([]),
    quizAttempts: z.array(z.any()).default([]),
    bookmarks: z.array(z.any()).default([]),
    settings: z.any().optional(),
    providerSettings: z.any().optional(),
    documentBlobsBase64: z
      .array(
        z.object({
          documentId: z.string(),
          mimeType: z.string(),
          dataUrl: z.string(),
        })
      )
      .optional(),
  }),
});

export type ConflictMode = 'skip' | 'overwrite';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/pdf'): Blob {
  const parts = dataUrl.split(',');
  if (parts.length !== 2) {
    throw new Error('Invalid base64 data URL');
  }
  const mimeMatch = parts[0].match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function exportBackupJson(includePdfs: boolean): Promise<string> {
  const [
    documents,
    documentPages,
    chapters,
    quizzes,
    questions,
    quizAttempts,
    bookmarks,
    settings,
    providerSettings,
  ] = await Promise.all([
    db.documents.toArray(),
    db.documentPages.toArray(),
    db.chapters.toArray(),
    db.quizzes.toArray(),
    db.questions.toArray(),
    db.quizAttempts.toArray(),
    db.bookmarks.toArray(),
    db.settings.get('default'),
    db.providerSettings.get('default'),
  ]);

  let documentBlobsBase64:
    | { documentId: string; mimeType: string; dataUrl: string }[]
    | undefined;

  if (includePdfs) {
    const blobs = await db.documentBlobs.toArray();
    documentBlobsBase64 = [];
    for (const item of blobs) {
      const dataUrl = await blobToDataUrl(item.blob);
      documentBlobsBase64.push({
        documentId: item.documentId,
        mimeType: item.mimeType || 'application/pdf',
        dataUrl,
      });
    }
  }

  const payload = {
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: Date.now(),
    app: 'pdf-quizzer' as const,
    includesBlobs: includePdfs,
    data: {
      documents,
      documentPages,
      chapters,
      quizzes,
      questions,
      quizAttempts,
      bookmarks,
      settings,
      providerSettings,
      documentBlobsBase64,
    },
  };

  return JSON.stringify(payload, null, 2);
}

export interface ImportSummary {
  documentsImported: number;
  quizzesImported: number;
  attemptsImported: number;
  skippedCount: number;
}

export async function importBackupJson(
  rawJson: string,
  conflictMode: ConflictMode
): Promise<ImportSummary> {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON syntax.');
  }

  const validated = backupSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new Error('Backup schema validation failed.');
  }

  const { data } = validated.data;
  const summary: ImportSummary = {
    documentsImported: 0,
    quizzesImported: 0,
    attemptsImported: 0,
    skippedCount: 0,
  };

  const hasValidId = (item: unknown): item is { id: string } =>
    Boolean(item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string');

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
      for (const doc of data.documents) {
        if (!hasValidId(doc)) continue;
        const exists = await db.documents.get(doc.id);
        if (exists && conflictMode === 'skip') {
          summary.skippedCount++;
          continue;
        }
        await db.documents.put(doc as never);
        summary.documentsImported++;
      }

      if (data.documentBlobsBase64) {
        for (const item of data.documentBlobsBase64) {
          if (!item.documentId) continue;
          const exists = await db.documentBlobs.get(item.documentId);
          if (exists && conflictMode === 'skip') continue;
          const blob = dataUrlToBlob(item.dataUrl, item.mimeType);
          await db.documentBlobs.put({
            documentId: item.documentId,
            mimeType: item.mimeType,
            blob,
          });
        }
      }

      for (const page of data.documentPages) {
        if (!hasValidId(page)) continue;
        const exists = await db.documentPages.get(page.id);
        if (exists && conflictMode === 'skip') continue;
        await db.documentPages.put(page as never);
      }

      for (const chapter of data.chapters) {
        if (!hasValidId(chapter)) continue;
        const exists = await db.chapters.get(chapter.id);
        if (exists && conflictMode === 'skip') continue;
        await db.chapters.put(chapter as never);
      }

      for (const quiz of data.quizzes) {
        if (!hasValidId(quiz)) continue;
        const exists = await db.quizzes.get(quiz.id);
        if (exists && conflictMode === 'skip') {
          summary.skippedCount++;
          continue;
        }
        await db.quizzes.put(quiz as never);
        summary.quizzesImported++;
      }

      for (const q of data.questions) {
        if (!hasValidId(q)) continue;
        const exists = await db.questions.get(q.id);
        if (exists && conflictMode === 'skip') continue;
        await db.questions.put(q as never);
      }

      for (const att of data.quizAttempts) {
        if (!hasValidId(att)) continue;
        const exists = await db.quizAttempts.get(att.id);
        if (exists && conflictMode === 'skip') {
          summary.skippedCount++;
          continue;
        }
        await db.quizAttempts.put(att as never);
        summary.attemptsImported++;
      }

      for (const bm of data.bookmarks) {
        if (!hasValidId(bm)) continue;
        const exists = await db.bookmarks.get(bm.id);
        if (exists && conflictMode === 'skip') continue;
        await db.bookmarks.put(bm as never);
      }

      if (data.settings && typeof data.settings === 'object') {
        const exists = await db.settings.get('default');
        if (!exists || conflictMode === 'overwrite') {
          await db.settings.put({ ...data.settings, id: 'default' } as never);
        }
      }

      if (data.providerSettings && typeof data.providerSettings === 'object') {
        const exists = await db.providerSettings.get('default');
        if (!exists || conflictMode === 'overwrite') {
          await db.providerSettings.put({ ...data.providerSettings, id: 'default' } as never);
        }
      }
    }
  );

  return summary;
}
