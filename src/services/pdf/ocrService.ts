export interface OcrResult {
  text: string;
  confidence: number;
  language: string;
}

/**
 * Dynamically imports Tesseract.js only when the user explicitly requests OCR
 * so the main application bundle remains fast and lightweight.
 */
export async function runOcrOnCanvas(
  canvas: HTMLCanvasElement,
  language: 'eng' | 'fas' | 'eng+fas',
  onProgress?: (progress: number, status: string) => void
): Promise<OcrResult> {
  const Tesseract = await import('tesseract.js');
  const worker = await Tesseract.createWorker(language, 1, {
    logger: (msg) => {
      if (typeof msg.progress === 'number') {
        onProgress?.(Math.round(msg.progress * 100), msg.status || 'recognizing');
      }
    },
  });

  try {
    const { data } = await worker.recognize(canvas);
    return {
      text: (data.text || '').trim(),
      confidence: Math.round(data.confidence || 0),
      language,
    };
  } finally {
    await worker.terminate();
  }
}
