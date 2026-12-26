import type { ChapterRecord, DocumentPageRecord } from '../../types';
import { generateId } from '../../utils/cn';

const CHAPTER_PATTERNS: { regex: RegExp; level: number; confidence: 'high' | 'medium' }[] = [
  // English explicit chapter/unit/module
  { regex: /^(chapter|unit|module|part)\s+([0-9]+|[ivxlcdm]+)\b[:.\s–—-]*(.*)$/i, level: 1, confidence: 'high' },
  // Persian explicit chapter/section
  { regex: /^(فصل|بخش|گفتار|درس)\s+([0-9۰-۹]+|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم)[:.\s–—-]*(.*)$/, level: 1, confidence: 'high' },
  // Numbered major heading e.g. "1. Introduction" or "1 - Fundamentals"
  { regex: /^([0-9۰-۹]{1,2})\s*[.)–—-]\s+([A-Za-z\u0600-\u06FF].{2,68})$/, level: 1, confidence: 'medium' },
  // Subsection e.g. "1.2 Energy Flow"
  { regex: /^([0-9]{1,2}\.[0-9]{1,2})\s+([A-Za-z\u0600-\u06FF].{2,68})$/, level: 2, confidence: 'medium' },
];

export function detectChaptersFromPages(
  documentId: string,
  pages: Pick<DocumentPageRecord, 'pageNumber' | 'text'>[]
): ChapterRecord[] {
  if (pages.length === 0) return [];

  const candidates: {
    title: string;
    startPage: number;
    level: number;
    confidence: 'high' | 'medium' | 'low';
  }[] = [];

  for (const page of pages) {
    const lines = page.text
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/\s+/g, ' '))
      .filter((l) => l.length >= 4 && l.length <= 90);

    // Inspect top lines on each page where chapter titles normally appear
    const linesToScan = lines.slice(0, 8);
    let foundOnPage = false;

    for (const line of linesToScan) {
      // Skip lines that look like full sentences ending in a period and having many words
      if (line.endsWith('.') && line.split(' ').length > 10) continue;

      for (const rule of CHAPTER_PATTERNS) {
        if (rule.regex.test(line)) {
          candidates.push({
            title: line,
            startPage: page.pageNumber,
            level: rule.level,
            confidence: rule.confidence,
          });
          foundOnPage = true;
          break;
        }
      }
      if (foundOnPage) break;
    }
  }

  // Deduplicate exact same titles on consecutive pages
  const uniqueCandidates = candidates.filter((cand, index) => {
    if (index === 0) return true;
    const prev = candidates[index - 1];
    return !(prev.title.toLowerCase() === cand.title.toLowerCase() && cand.startPage <= prev.startPage + 1);
  });

  if (uniqueCandidates.length === 0) {
    // Provide a single honest low-confidence section covering the document
    return [
      {
        id: generateId('ch'),
        documentId,
        title: `Pages 1–${pages[pages.length - 1].pageNumber}`,
        level: 1,
        startPage: pages[0].pageNumber,
        endPage: pages[pages.length - 1].pageNumber,
        isManual: false,
        confidence: 'low',
      },
    ];
  }

  const maxPage = pages[pages.length - 1].pageNumber;
  return uniqueCandidates.map((cand, idx) => {
    const next = uniqueCandidates[idx + 1];
    const endPage = next ? Math.max(cand.startPage, next.startPage - 1) : maxPage;
    return {
      id: generateId('ch'),
      documentId,
      title: cand.title,
      level: cand.level,
      startPage: cand.startPage,
      endPage,
      isManual: false,
      confidence: cand.confidence,
    };
  });
}
