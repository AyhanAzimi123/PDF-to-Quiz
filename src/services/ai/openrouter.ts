import type { AIModelInfo } from '../../types';
import {
  createAIError,
  type AIProvider,
  type CompletionRequest,
  type CompletionResult,
  type ProviderQuotaInfo,
} from './provider';
import { redactSecrets } from './sanitize';

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

export const DEFAULT_OPENROUTER_MODELS: AIModelInfo[] = [
  {
    id: 'openrouter/free',
    name: 'OpenRouter Free Router (Auto)',
    contextLength: 128000,
    isFree: true,
    supportsJson: true,
    description: 'Automatically routes to an available zero-cost model on OpenRouter.',
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    name: 'Llama 3.3 70B Instruct (Free)',
    contextLength: 65536,
    isFree: true,
    supportsJson: true,
    description: 'Strong reasoning and bilingual support when free quota is available.',
  },
  {
    id: 'google/gemma-3-27b-it:free',
    name: 'Gemma 3 27B IT (Free)',
    contextLength: 96000,
    isFree: true,
    supportsJson: true,
    description: 'Balanced multilingual quality for English and Persian study material.',
  },
  {
    id: 'mistralai/mistral-small-3.1-24b-instruct:free',
    name: 'Mistral Small 3.1 24B (Free)',
    contextLength: 64000,
    isFree: true,
    supportsJson: true,
    description: 'Fast structured extraction and concise explanations.',
  },
  {
    id: 'qwen/qwen-2.5-72b-instruct:free',
    name: 'Qwen 2.5 72B Instruct (Free)',
    contextLength: 32768,
    isFree: true,
    supportsJson: true,
    description: 'Excellent multilingual comprehension and mathematical reasoning.',
  },
];

function classifyHttpError(status: number, bodyText: string, apiKey: string): Error {
  const safeBody = redactSecrets(bodyText, apiKey).slice(0, 240);
  if (status === 401 || status === 403) {
    return createAIError('invalid_key', safeBody || 'Invalid API key.');
  }
  if (status === 429) {
    return createAIError('rate_limit', safeBody || 'Rate limit exceeded.');
  }
  if (status === 404 || status === 502 || status === 503) {
    return createAIError('model_unavailable', safeBody || 'Selected model unavailable.');
  }
  return createAIError('unknown', safeBody || `HTTP ${status}`);
}

export const openRouterProvider: AIProvider = {
  id: 'openrouter',
  name: 'OpenRouter',

  async complete(apiKey: string, req: CompletionRequest): Promise<CompletionResult> {
    if (!apiKey.trim()) {
      throw createAIError('invalid_key', 'OpenRouter API key is missing.');
    }

    const attempts = 2;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < attempts; attempt++) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), req.timeoutMs);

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

        if (req.expectJson) {
          body.response_format = { type: 'json_object' };
        }

        const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey.trim()}`,
            'Content-Type': 'application/json',
            'X-Title': 'PDF Quizzer',
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        if (!res.ok) {
          const errText = await res.text().catch(() => '');
          // Fallback without response_format if the chosen model rejects json_object
          if (res.status === 400 && req.expectJson && attempt === 0) {
            req.expectJson = false;
            continue;
          }
          const classified = classifyHttpError(res.status, errText, apiKey);
          if ((res.status === 429 || res.status === 503) && attempt === 0 && !req.signal?.aborted) {
            await new Promise((r) => setTimeout(r, 1200));
            lastError = classified;
            continue;
          }
          throw classified;
        }

        const data = (await res.json()) as {
          model?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data?.choices?.[0]?.message?.content;
        if (!content || typeof content !== 'string') {
          throw createAIError('unknown', 'Provider returned an empty completion.');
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
          throw createAIError('timeout', 'Request timed out.');
        }
        if (err instanceof TypeError) {
          throw createAIError('network', 'Network error while contacting OpenRouter.');
        }
        lastError = err instanceof Error ? err : createAIError('unknown', 'Unknown AI error.');
        if (attempt === attempts - 1) throw lastError;
      } finally {
        window.clearTimeout(timeoutId);
        req.signal?.removeEventListener('abort', onExternalAbort);
      }
    }

    throw lastError || createAIError('unknown', 'AI request failed.');
  },

  async listModels(): Promise<AIModelInfo[]> {
    try {
      const res = await fetch(`${OPENROUTER_BASE}/models`);
      if (!res.ok) return DEFAULT_OPENROUTER_MODELS;
      const json = (await res.json()) as {
        data?: Array<{
          id: string;
          name?: string;
          context_length?: number;
          description?: string;
          pricing?: { prompt?: string; completion?: string };
          supported_parameters?: string[];
        }>;
      };
      if (!Array.isArray(json.data)) return DEFAULT_OPENROUTER_MODELS;

      const mapped: AIModelInfo[] = json.data
        .filter((m) => m.id && typeof m.id === 'string')
        .map((m) => {
          const promptPrice = Number(m.pricing?.prompt ?? '1');
          const compPrice = Number(m.pricing?.completion ?? '1');
          const isFree =
            m.id.endsWith(':free') ||
            m.id === 'openrouter/free' ||
            (promptPrice === 0 && compPrice === 0);
          return {
            id: m.id,
            name: m.name || m.id,
            contextLength: m.context_length || 8192,
            isFree,
            supportsJson:
              !Array.isArray(m.supported_parameters) ||
              m.supported_parameters.includes('response_format') ||
              m.supported_parameters.includes('structured_outputs'),
            description: m.description?.slice(0, 140),
            pricingPrompt: m.pricing?.prompt,
            pricingCompletion: m.pricing?.completion,
          };
        });

      const freeFirst = mapped
        .filter((m) => m.isFree)
        .sort((a, b) => (b.contextLength || 0) - (a.contextLength || 0))
        .slice(0, 25);

      const paidTop = mapped
        .filter((m) => !m.isFree)
        .sort((a, b) => (b.contextLength || 0) - (a.contextLength || 0))
        .slice(0, 15);

      const hasFreeRouter = freeFirst.some((m) => m.id === 'openrouter/free');
      return [
        ...(hasFreeRouter ? [] : [DEFAULT_OPENROUTER_MODELS[0]]),
        ...freeFirst,
        ...paidTop,
      ];
    } catch {
      return DEFAULT_OPENROUTER_MODELS;
    }
  },

  async testConnection(apiKey: string, modelId: string): Promise<{ ok: boolean; message: string }> {
    try {
      const result = await this.complete(apiKey, {
        modelId,
        systemPrompt: 'Reply strictly with OK.',
        userPrompt: 'Connection check.',
        temperature: 0,
        maxTokens: 16,
        timeoutMs: 20000,
        expectJson: false,
      });
      return { ok: true, message: `Connected (${result.modelUsed})` };
    } catch (err) {
      const safe = redactSecrets(err instanceof Error ? err.message : 'Failed', apiKey);
      return { ok: false, message: safe };
    }
  },

  async getQuota(apiKey: string): Promise<ProviderQuotaInfo | null> {
    if (!apiKey.trim()) return null;
    try {
      const res = await fetch(`${OPENROUTER_BASE}/auth/key`, {
        headers: { Authorization: `Bearer ${apiKey.trim()}` },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        data?: {
          label?: string;
          limit?: number | null;
          usage?: number | null;
          limit_remaining?: number | null;
          is_free_tier?: boolean;
        };
      };
      if (!json.data) return null;
      return {
        label: json.data.label,
        limit: json.data.limit ?? undefined,
        usage: json.data.usage ?? undefined,
        remaining: json.data.limit_remaining ?? undefined,
        isFreeTier: json.data.is_free_tier,
      };
    } catch {
      return null;
    }
  },
};
