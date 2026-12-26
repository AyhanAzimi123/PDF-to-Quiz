import { toEnglishDigits } from './numerals';

export interface ParsedPageRange {
  pages: number[];
  error?: string;
}

/**
 * Parses a human-friendly page range expression such as:
 * "5", "10-25", "3, 7, 12-18", or Persian digits "۳، ۷، ۱۲-۱۸".
 */
export function parsePageRange(input: string, maxPage: number): ParsedPageRange {
  if (!maxPage || maxPage < 1) {
    return { pages: [], error: 'invalid_max_page' };
  }

  const normalized = toEnglishDigits(input)
    .replace(/[،؛;]/g, ',')
    .replace(/[–—−]/g, '-')
    .trim();

  if (!normalized) {
    return { pages: [] };
  }

  const parts = normalized.split(',').map((p) => p.trim()).filter(Boolean);
  const result = new Set<number>();

  for (const part of parts) {
    if (part.includes('-')) {
      const bounds = part.split('-').map((b) => b.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        return { pages: [], error: `invalid_token:${part}` };
      }
      const start = Number(bounds[0]);
      const end = Number(bounds[1]);
      if (start < 1 || end < 1 || start > maxPage || end > maxPage || start > end) {
        return { pages: [], error: `out_of_bounds:${part}` };
      }
      for (let p = start; p <= end; p++) {
        result.add(p);
      }
    } else {
      if (!/^\d+$/.test(part)) {
        return { pages: [], error: `invalid_token:${part}` };
      }
      const page = Number(part);
      if (page < 1 || page > maxPage) {
        return { pages: [], error: `out_of_bounds:${part}` };
      }
      result.add(page);
    }
  }

  return { pages: Array.from(result).sort((a, b) => a - b) };
}

/**
 * Compresses a sorted or unsorted list of page numbers into concise ranges like "1-3, 5, 8-10".
 */
export function formatPageRange(pages: number[]): string {
  const unique = Array.from(new Set(pages.filter((p) => Number.isInteger(p) && p >= 1))).sort(
    (a, b) => a - b
  );
  if (unique.length === 0) return '';

  const segments: string[] = [];
  let start = unique[0];
  let prev = unique[0];

  for (let i = 1; i < unique.length; i++) {
    const curr = unique[i];
    if (curr === prev + 1) {
      prev = curr;
    } else {
      segments.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = curr;
      prev = curr;
    }
  }
  segments.push(start === prev ? `${start}` : `${start}-${prev}`);
  return segments.join(', ');
}
