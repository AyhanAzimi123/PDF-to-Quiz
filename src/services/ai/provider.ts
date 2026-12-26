import type { AIModelInfo } from '../../types';

export interface CompletionRequest {
  modelId: string;
  systemPrompt: string;
  userPrompt: string;
  temperature: number;
  maxTokens: number;
  timeoutMs: number;
  expectJson?: boolean;
  signal?: AbortSignal;
}

export interface CompletionResult {
  text: string;
  modelUsed: string;
}

export interface ProviderQuotaInfo {
  label?: string;
  limit?: number;
  usage?: number;
  remaining?: number;
  isFreeTier?: boolean;
}

export interface AIProviderError extends Error {
  code:
    | 'invalid_key'
    | 'rate_limit'
    | 'model_unavailable'
    | 'network'
    | 'timeout'
    | 'aborted'
    | 'unknown';
}

export interface AIProvider {
  id: 'openrouter' | 'local';
  name: string;
  complete(apiKey: string, req: CompletionRequest): Promise<CompletionResult>;
  listModels(apiKey?: string): Promise<AIModelInfo[]>;
  testConnection(apiKey: string, modelId: string): Promise<{ ok: boolean; message: string }>;
  getQuota?(apiKey: string): Promise<ProviderQuotaInfo | null>;
}

// --- Secure Client-Side API Key Manager (In-Memory by default, opt-in localStorage) ---
const STORAGE_KEY = 'pdf_quizzer_openrouter_key_optin';
let inMemoryApiKey = '';

export const keyVault = {
  getKey(): string {
    if (inMemoryApiKey) return inMemoryApiKey;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        inMemoryApiKey = saved;
        return saved;
      }
    } catch {
      // Storage blocked
    }
    return '';
  },

  setKey(key: string, persistLocally: boolean): void {
    const clean = key.trim();
    inMemoryApiKey = clean;
    try {
      if (persistLocally && clean) {
        window.localStorage.setItem(STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  },

  isPersistedLocally(): boolean {
    try {
      return Boolean(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      return false;
    }
  },

  clearKey(): void {
    inMemoryApiKey = '';
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
};

export function createAIError(
  code: AIProviderError['code'],
  message: string
): AIProviderError {
  const err = new Error(message) as AIProviderError;
  err.name = 'AIProviderError';
  err.code = code;
  return err;
}
