import type { DocumentPageRecord } from '../../types';

/**
 * Redacts any API key-like tokens from error messages before displaying or storing.
 */
export function redactSecrets(message: string, knownKey?: string): string {
  let out = message || '';
  if (knownKey && knownKey.length >= 8) {
    out = out.split(knownKey).join('[REDACTED_KEY]');
  }
  out = out.replace(/sk-[a-zA-Z0-9_-]{12,}/g, '[REDACTED_KEY]');
  out = out.replace(/Bearer\s+[a-zA-Z0-9._-]{12,}/gi, 'Bearer [REDACTED_KEY]');
  return out;
}

/**
 * Extracts a JSON object or array from an LLM response that may include markdown fences
 * or brief surrounding prose.
 */
export function extractJsonFromResponse(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Empty AI response.');
  }

  // Try direct parse first
  try {
    return JSON.parse(trimmed);
  } catch {
    // Continue to fence/brace extraction
  }

  // Try fenced ```json ... ``` block
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    try {
      return JSON.parse(fenceMatch[1].trim());
    } catch {
      // Continue
    }
  }

  // Locate outermost JSON object or array
  const firstObj = trimmed.indexOf('{');
  const lastObj = trimmed.lastIndexOf('}');
  const firstArr = trimmed.indexOf('[');
  const lastArr = trimmed.lastIndexOf(']');

  const candidates: string[] = [];
  if (firstObj !== -1 && lastObj > firstObj) {
    candidates.push(trimmed.slice(firstObj, lastObj + 1));
  }
  if (firstArr !== -1 && lastArr > firstArr) {
    candidates.push(trimmed.slice(firstArr, lastArr + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try next
    }
  }

  throw new Error('Could not parse valid JSON from AI response.');
}

export interface ContentChunk {
  pages: number[];
  text: string;
  charCount: number;
}

/**
 * Splits selected pages into bounded context chunks while keeping page citations intact.
 */
export function chunkPagesWithCitations(
  pages: DocumentPageRecord[],
  maxChunkChars = 9000
): ContentChunk[] {
  const chunks: ContentChunk[] = [];
  let currentPages: number[] = [];
  let currentParts: string[] = [];
  let currentLen = 0;

  for (const page of pages) {
    const clean = page.text.trim();
    if (!clean) continue;

    const sectionHeader = `\n[PAGE ${page.pageNumber}]\n`;
    const body = clean.length > maxChunkChars - 100
      ? clean.slice(0, maxChunkChars - 100)
      : clean;
    const formatted = `${sectionHeader}${body}\n`;

    if (currentLen > 0 && currentLen + formatted.length > maxChunkChars) {
      chunks.push({
        pages: [...currentPages],
        text: currentParts.join('\n').trim(),
        charCount: currentLen,
      });
      currentPages = [];
      currentParts = [];
      currentLen = 0;
    }

    currentPages.push(page.pageNumber);
    currentParts.push(formatted);
    currentLen += formatted.length;
  }

  if (currentParts.length > 0) {
    chunks.push({
      pages: [...currentPages],
      text: currentParts.join('\n').trim(),
      charCount: currentLen,
    });
  }

  return chunks;
}

/**
 * Neutralizes closing delimiter tags inside untrusted PDF content to harden prompt boundaries.
 */
export function neutralizeUntrustedDocumentText(text: string): string {
  return text
    .replace(/<\/?untrusted_document_content>/gi, '[document_tag]')
    .replace(/<\/?system>/gi, '[system_tag]')
    .replace(/<\/?instructions>/gi, '[instructions_tag]');
}
