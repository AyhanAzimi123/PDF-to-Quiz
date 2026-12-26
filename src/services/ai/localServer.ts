import type { AIModelInfo } from '../../types';
import {
  createAIError,
  type CompletionRequest,
  type CompletionResult,
} from './provider';

export const LOCAL_SERVER_PRESETS = [
  { id: 'ollama', label: 'Ollama', url: 'http://localhost:11434/v1' },
  { id: 'lmstudio', label: 'LM Studio', url: 'http://localhost:1234/v1' },
] as const;

export function normalizeLocalServerUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw createAIError('network', 'Local server URL is empty.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw createAIError('network', 'Enter a valid http://localhost or https:// endpoint URL.');
  }
  const isHttp = parsed.protocol === 'http:';
  const isHttps = parsed.protocol === 'https:';
  const isLoopback =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '[::1]';

  if (!isHttps && !(isHttp && isLoopback)) {
    throw createAIError(
      'network',
      'Only local http://localhost endpoints or secure https:// URLs are allowed.'
    );
  }
  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

export async function detectLocalServerModels(
  rawUrl: string,
  timeoutMs = 3500
): Promise<AIModelInfo[]> {
  const baseUrl = normalizeLocalServerUrl(rawUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw createAIError('network', `Local server responded with HTTP ${res.status}.`);
    }
    const json = (await res.json()) as {
      data?: Array<{ id?: string; owned_by?: string }>;
    };
    const items = Array.isArray(json.data) ? json.data : [];
    return items
      .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
      .map((m) => ({
        id: m.id as string,
        name: m.id as string,
        contextLength: 8192,
        isFree: true,
        supportsJson: true,
        description: m.owned_by ? `Local model (${m.owned_by})` : 'Local server model',
      }));
  } catch (err) {
    if (err instanceof Error && err.name === 'AIProviderError') throw err;
    throw createAIError(
      'network',
      'Could not reach a running local server. Start Ollama or LM Studio with CORS enabled and try again.'
    );
  } finally {
    window.clearTimeout(timer);
  }
}

export async function completeWithLocalServer(
  rawUrl: string,
  req: CompletionRequest
): Promise<CompletionResult> {
  const baseUrl = normalizeLocalServerUrl(rawUrl);
  if (!req.modelId.trim()) {
    throw createAIError('model_unavailable', 'Select a local model before generating.');
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), req.timeoutMs);
    const onExternalAbort = () => controller.abort();
    req.signal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const body: Record<string, unknown> = {
        model: req.modelId,
        messages: [
          { role: 'system', content: req.systemPrompt },
          { role: 'user', content: req.userPrompt },
        ],
        temperature: req.temperature,
        max_tokens: req.maxTokens,
      };
      if (req.expectJson && attempt === 0) {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        if (res.status === 400 && req.expectJson && attempt === 0) {
          continue;
        }
        throw createAIError('network', `Local AI server returned HTTP ${res.status}.`);
      }

      const data = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data?.choices?.[0]?.message?.content;
      if (!content || typeof content !== 'string') {
        throw createAIError('unknown', 'Local AI server returned an empty response.');
      }
      return {
        text: content,
        modelUsed: data.model || req.modelId,
      };
    } catch (err) {
      if (req.signal?.aborted) {
        throw createAIError('aborted', 'Request cancelled by user.');
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw createAIError('timeout', 'Local AI request timed out.');
      }
      if (err instanceof TypeError) {
        throw createAIError(
          'network',
          'Could not connect to local AI server. Verify it is running and allows browser CORS.'
        );
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
      req.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw createAIError('unknown', 'Local AI request failed.');
}
