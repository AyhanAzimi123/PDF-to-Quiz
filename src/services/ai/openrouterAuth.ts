const PKCE_VERIFIER_STORAGE_KEY = 'pdf_quizzer_openrouter_pkce_verifier';
const OPENROUTER_AUTH_URL = 'https://openrouter.ai/auth';
const OPENROUTER_KEYS_URL = 'https://openrouter.ai/api/v1/auth/keys';

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateCodeVerifier(length = 64): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes).slice(0, Math.min(128, Math.max(43, length)));
}

export async function deriveCodeChallengeS256(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function hasPendingOpenRouterAuth(): boolean {
  try {
    return Boolean(window.sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function getOpenRouterCallbackUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.hash = '';
  return url.toString();
}

export async function buildOpenRouterAuthUrl(callbackUrl?: string): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Secure Web Crypto API is required for one-click OpenRouter sign-in.');
  }
  const verifier = generateCodeVerifier(64);
  const challenge = await deriveCodeChallengeS256(verifier);
  window.sessionStorage.setItem(PKCE_VERIFIER_STORAGE_KEY, verifier);

  const authUrl = new URL(OPENROUTER_AUTH_URL);
  authUrl.searchParams.set('callback_url', callbackUrl || getOpenRouterCallbackUrl());
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  return authUrl.toString();
}

export async function exchangeOpenRouterAuthCode(code: string): Promise<string> {
  const cleanCode = code.trim();
  if (!cleanCode) {
    throw new Error('Missing authorization code from OpenRouter.');
  }
  let verifier = '';
  try {
    verifier = window.sessionStorage.getItem(PKCE_VERIFIER_STORAGE_KEY) || '';
  } catch {
    throw new Error('Could not access session storage to verify OpenRouter sign-in.');
  }
  if (!verifier) {
    throw new Error('Sign-in session expired or did not originate in this browser tab. Please try again.');
  }

  try {
    const res = await fetch(OPENROUTER_KEYS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        code: cleanCode,
        code_verifier: verifier,
        code_challenge_method: 'S256',
      }),
    });

    if (!res.ok) {
      throw new Error(`OpenRouter authorization exchange failed (HTTP ${res.status}).`);
    }

    const data = (await res.json()) as { key?: string };
    if (!data?.key || typeof data.key !== 'string') {
      throw new Error('OpenRouter did not return a user key.');
    }
    return data.key.trim();
  } finally {
    try {
      window.sessionStorage.removeItem(PKCE_VERIFIER_STORAGE_KEY);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function clearPendingOpenRouterAuth(): void {
  try {
    window.sessionStorage.removeItem(PKCE_VERIFIER_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
