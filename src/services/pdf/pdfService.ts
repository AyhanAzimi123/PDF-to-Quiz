import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ChapterRecord, DocumentPageRecord, DocumentRecord } from '../../types';
import { detectTextLanguage, generateId } from '../../utils/cn';
import { detectChaptersFromPages } from './chapterDetector';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export const MAX_PDF_SIZE_BYTES = 120 * 1024 * 1024; // 120 MB browser safety limit
export const LOW_TEXT_THRESHOLD = 35;

export interface PdfValidationResult {
  valid: boolean;
  errorCode?: 'type' | 'header' | 'size' | 'password' | 'corrupt';
}

export async function validatePdfFile(file: File): Promise<PdfValidationResult> {
  const lowerName = file.name.toLowerCase();
  if (file.type && file.type !== 'application/pdf' && !lowerName.endsWith('.pdf')) {
    return { valid: false, errorCode: 'type' };
  }
  if (!file.type && !lowerName.endsWith('.pdf')) {
    return { valid: false, errorCode: 'type' };
  }
  if (file.size > MAX_PDF_SIZE_BYTES) {
    return { valid: false, errorCode: 'size' };
  }
  if (file.size < 16) {
    return { valid: false, errorCode: 'header' };
  }

  try {
    const headerBuf = await file.slice(0, 8).arrayBuffer();
    const headerStr = new TextDecoder('ascii').decode(headerBuf);
    if (!headerStr.includes('%PDF-')) {
      return { valid: false, errorCode: 'header' };
    }
  } catch {
    return { valid: false, errorCode: 'corrupt' };
  }

  return { valid: true };
}

export interface ProcessPdfProgress {
  stage: 'loading' | 'extracting' | 'chapters';
  currentPage: number;
  totalPages: number;
}

export interface ProcessedPdfResult {
  doc: DocumentRecord;
  pages: DocumentPageRecord[];
  chapters: ChapterRecord[];
}

export async function loadPdfDocument(blob: Blob): Promise<pdfjsLib.PDFDocumentProxy> {
  const data = new Uint8Array(await blob.arrayBuffer());
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
  });
  return loadingTask.promise;
}

export async function destroyPdfProxy(pdf: pdfjsLib.PDFDocumentProxy | null): Promise<void> {
  if (!pdf) return;
  const candidate = pdf as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> };
  if (typeof candidate.destroy === 'function') {
    await candidate.destroy();
  } else if (typeof candidate.cleanup === 'function') {
    await candidate.cleanup();
  }
}

/**
 * Reconstructs readable line breaks from PDF.js text items using Y coordinates.
 */
function itemsToReadableText(items: Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>): string {
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;

  for (const item of items) {
    const text = item.str ?? '';
    const y = item.transform ? Math.round(item.transform[5]) : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = text;
    } else {
      if (currentLine && text && !currentLine.endsWith(' ') && !text.startsWith(' ')) {
        currentLine += ' ';
      }
      currentLine += text;
    }
    if (item.hasEOL) {
      if (currentLine.trim()) lines.push(currentLine.trim());
      currentLine = '';
      lastY = null;
    } else if (y !== null) {
      lastY = y;
    }
  }

  if (currentLine.trim()) lines.push(currentLine.trim());
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function processPdfFile(
  file: File,
  options: {
    onProgress?: (progress: ProcessPdfProgress) => void;
    signal?: AbortSignal;
    isSample?: boolean;
  } = {}
): Promise<ProcessedPdfResult> {
  const validation = await validatePdfFile(file);
  if (!validation.valid) {
    const err = new Error(validation.errorCode || 'corrupt');
    err.name = 'PdfValidationError';
    throw err;
  }

  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    options.onProgress?.({ stage: 'loading', currentPage: 0, totalPages: 0 });
    pdf = await loadPdfDocument(file);
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    const name = error instanceof Error ? error.name : '';
    if (name === 'PasswordException' || msg.includes('password')) {
      const err = new Error('password');
      err.name = 'PdfValidationError';
      throw err;
    }
    const err = new Error('corrupt');
    err.name = 'PdfValidationError';
    throw err;
  }

  try {
    const docId = generateId('doc');
    const totalPages = pdf.numPages;

    let metaTitle = '';
    let author = '';
    let subject = '';
    try {
      const metadata = await pdf.getMetadata();
      const info = metadata?.info as Record<string, unknown> | undefined;
      if (info) {
        if (typeof info.Title === 'string') metaTitle = info.Title.trim();
        if (typeof info.Author === 'string') author = info.Author.trim();
        if (typeof info.Subject === 'string') subject = info.Subject.trim();
      }
    } catch {
      // Metadata optional
    }

    const pages: DocumentPageRecord[] = [];
    const lowTextPages: number[] = [];
    let sampleText = '';

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (options.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      options.onProgress?.({
        stage: 'extracting',
        currentPage: pageNum,
        totalPages,
      });

      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      const extracted = itemsToReadableText(
        textContent.items as Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>
      );
      const charCount = extracted.replace(/\s+/g, '').length;

      if (charCount < LOW_TEXT_THRESHOLD) {
        lowTextPages.push(pageNum);
      }
      if (sampleText.length < 4000 && extracted) {
        sampleText += `\n${extracted}`;
      }

      pages.push({
        id: `${docId}:${pageNum}`,
        documentId: docId,
        pageNumber: pageNum,
        text: extracted,
        charCount,
        source: charCount > 0 ? 'pdf_text' : 'empty',
      });
    }

    options.onProgress?.({ stage: 'chapters', currentPage: totalPages, totalPages });

    // Try PDF outline first, then fall back to heuristic heading detection
    let chapters: ChapterRecord[] = [];
    try {
      const outline = await pdf.getOutline();
      if (outline && outline.length > 0) {
        const outlineChapters: ChapterRecord[] = [];
        for (const item of outline) {
          let destPage = 1;
          if (typeof item.dest === 'string') {
            const destArr = await pdf.getDestination(item.dest);
            if (destArr && destArr[0]) {
              destPage = (await pdf.getPageIndex(destArr[0])) + 1;
            }
          } else if (Array.isArray(item.dest) && item.dest[0]) {
            destPage = (await pdf.getPageIndex(item.dest[0])) + 1;
          }
          outlineChapters.push({
            id: generateId('ch'),
            documentId: docId,
            title: item.title || `Section ${outlineChapters.length + 1}`,
            level: 1,
            startPage: Math.max(1, Math.min(totalPages, destPage)),
            endPage: totalPages,
            isManual: false,
            confidence: 'high',
          });
        }
        outlineChapters.sort((a, b) => a.startPage - b.startPage);
        chapters = outlineChapters.map((ch, idx) => ({
          ...ch,
          endPage: outlineChapters[idx + 1]
            ? Math.max(ch.startPage, outlineChapters[idx + 1].startPage - 1)
            : totalPages,
        }));
      }
    } catch {
      // Fall back to heading detection
    }

    if (chapters.length === 0) {
      chapters = detectChaptersFromPages(docId, pages);
    }

    const cleanFileNameTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    const now = Date.now();
    const status =
      lowTextPages.length > 0 && lowTextPages.length >= Math.ceil(totalPages * 0.5)
        ? 'needs_ocr'
        : 'ready';

    const doc: DocumentRecord = {
      id: docId,
      title: metaTitle || cleanFileNameTitle || file.name,
      fileName: file.name,
      fileSize: file.size,
      pageCount: totalPages,
      createdAt: now,
      updatedAt: now,
      lastReadPage: 1,
      status,
      languageHint: detectTextLanguage(sampleText),
      lowTextPages,
      ocrPages: [],
      author: author || undefined,
      subject: subject || undefined,
      tags: [],
      bookmarkedPages: [],
      isSample: options.isSample,
    };

    return { doc, pages, chapters };
  } finally {
    await destroyPdfProxy(pdf);
  }
}

export async function renderPdfPageToCanvas(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number,
  renderTaskRef?: { current: pdfjsLib.RenderTask | null }
): Promise<void> {
  if (renderTaskRef?.current) {
    try {
      renderTaskRef.current.cancel();
    } catch {
      // Ignore canceled task
    }
    renderTaskRef.current = null;
  }

  const page = await pdf.getPage(pageNumber);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width * dpr);
  canvas.height = Math.floor(viewport.height * dpr);
  canvas.style.width = `${Math.floor(viewport.width)}px`;
  canvas.style.height = `${Math.floor(viewport.height)}px`;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, viewport.width, viewport.height);

  const task = page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  });
  if (renderTaskRef) {
    renderTaskRef.current = task;
  }
  try {
    await task.promise;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name !== 'RenderingCancelledException') {
      throw err;
    }
  } finally {
    if (renderTaskRef?.current === task) {
      renderTaskRef.current = null;
    }
  }
}
