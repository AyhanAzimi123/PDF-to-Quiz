export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function safeUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isPersianText(text: string): boolean {
  const sample = text.slice(0, 500);
  const persianMatches = sample.match(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/g);
  const latinMatches = sample.match(/[A-Za-z]/g);
  const faCount = persianMatches ? persianMatches.length : 0;
  const enCount = latinMatches ? latinMatches.length : 0;
  return faCount > enCount && faCount >= 3;
}

export function detectTextLanguage(text: string): 'en' | 'fa' | 'mixed' | 'unknown' {
  const sample = text.slice(0, 4000);
  const faCount = (sample.match(/[\u0600-\u06FF]/g) || []).length;
  const enCount = (sample.match(/[A-Za-z]/g) || []).length;
  if (faCount < 10 && enCount < 10) return 'unknown';
  if (faCount > 15 && enCount > 15) {
    const ratio = faCount / (faCount + enCount);
    if (ratio > 0.2 && ratio < 0.8) return 'mixed';
  }
  return faCount > enCount ? 'fa' : 'en';
}
