import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  RefreshCw,
  Server,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AIModelInfo, AIProviderSettings } from '../types';
import { useI18n } from '../i18n';
import { keyVault, type ProviderQuotaInfo } from '../services/ai/provider';
import { DEFAULT_OPENROUTER_MODELS, openRouterProvider } from '../services/ai/openrouter';
import { buildOpenRouterAuthUrl, isRunningInIframe } from '../services/ai/openrouterAuth';
import {
  detectLocalServerModels,
  LOCAL_SERVER_PRESETS,
  normalizeLocalServerUrl,
} from '../services/ai/localServer';
import { cn } from '../utils/cn';
import { Button, Card, Input, Select } from '../components/ui/Primitives';

interface ProvidersViewProps {
  providerSettings: AIProviderSettings;
  persistApiKeyLocally: boolean;
  onUpdateProviderSettings: (partial: Partial<AIProviderSettings>) => Promise<void>;
  onUpdatePersistKey: (persist: boolean) => Promise<void>;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, desc?: string) => void;
}

export const ProvidersView: React.FC<ProvidersViewProps> = ({
  providerSettings,
  persistApiKeyLocally,
  onUpdateProviderSettings,
  onUpdatePersistKey,
  onNotify,
}) => {
  const { t, fmtNum } = useI18n();
  const [activeTab, setActiveTab] = useState<'openrouter' | 'local'>(
    providerSettings.providerId === 'local_server' ? 'local' : 'openrouter'
  );
  const [keyInput, setKeyInput] = useState(keyVault.getKey());
  const [showKey, setShowKey] = useState(false);
  const [hasKey, setHasKey] = useState(Boolean(keyVault.getKey()));
  const [isPersisted, setIsPersisted] = useState(keyVault.isPersistedLocally());
  const [showManualKey, setShowManualKey] = useState(false);
  const [startingOauth, setStartingOauth] = useState(false);

  const [models, setModels] = useState<AIModelInfo[]>(DEFAULT_OPENROUTER_MODELS);
  const [loadingModels, setLoadingModels] = useState(false);

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [quota, setQuota] = useState<ProviderQuotaInfo | null>(null);

  // Local OpenAI-compatible server state (Ollama / LM Studio)
  const [localUrl, setLocalUrl] = useState(
    providerSettings.localServerUrl || 'http://localhost:11434/v1'
  );
  const [localModels, setLocalModels] = useState<AIModelInfo[]>([]);
  const [detectingLocal, setDetectingLocal] = useState(false);
  const [localStatus, setLocalStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const hasWebGpu = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const inIframe = isRunningInIframe();

  useEffect(() => {
    const existing = keyVault.getKey();
    setHasKey(Boolean(existing));
    setIsPersisted(keyVault.isPersistedLocally());
    if (existing) {
      void openRouterProvider.getQuota?.(existing).then((q) => setQuota(q));
    }
  }, []);

  const handleStartOAuth = async () => {
    setStartingOauth(true);
    try {
      const authUrl = await buildOpenRouterAuthUrl();
      if (inIframe && window.top) {
        window.top.location.href = authUrl;
      } else {
        window.location.href = authUrl;
      }
    } catch (err) {
      onNotify(
        'error',
        t.providers.oauthExchangeError,
        err instanceof Error ? err.message : undefined
      );
      setStartingOauth(false);
    }
  };

  const handleSaveKey = () => {
    if (!keyInput.trim()) return;
    keyVault.setKey(keyInput.trim(), persistApiKeyLocally);
    setHasKey(true);
    setIsPersisted(keyVault.isPersistedLocally());
    setTestResult(null);
    void onUpdateProviderSettings({ providerId: 'openrouter' });
    void openRouterProvider.getQuota?.(keyInput.trim()).then((q) => setQuota(q));
    onNotify('success', t.providers.keySaved);
  };

  const handleRemoveKey = () => {
    keyVault.clearKey();
    setKeyInput('');
    setHasKey(false);
    setIsPersisted(false);
    setTestResult(null);
    setQuota(null);
    onNotify('info', t.providers.keyRemoved);
  };

  const handleTogglePersist = async (checked: boolean) => {
    await onUpdatePersistKey(checked);
    const current = keyVault.getKey();
    if (current) {
      keyVault.setKey(current, checked);
      setIsPersisted(keyVault.isPersistedLocally());
    }
  };

  const handleFetchModels = async () => {
    setLoadingModels(true);
    try {
      const list = await openRouterProvider.listModels();
      setModels(list);
      onNotify('success', t.providers.modelsLoaded);
    } catch {
      onNotify('error', t.errors.networkError);
    } finally {
      setLoadingModels(false);
    }
  };

  const handleTest = async () => {
    const key = keyVault.getKey() || keyInput.trim();
    if (!key) {
      setTestResult({ ok: false, message: t.errors.invalidApiKey });
      return;
    }
    setTesting(true);
    setTestResult(null);
    const modelToUse = providerSettings.preferFreeRouting
      ? 'openrouter/free'
      : providerSettings.modelId;
    const res = await openRouterProvider.testConnection(key, modelToUse);
    setTestResult(res);
    if (res.ok) {
      const q = await openRouterProvider.getQuota?.(key);
      if (q) setQuota(q);
    }
    setTesting(false);
  };

  const handleDetectLocal = async (urlOverride?: string) => {
    const targetUrl = urlOverride ?? localUrl;
    setDetectingLocal(true);
    setLocalStatus(null);
    try {
      const clean = normalizeLocalServerUrl(targetUrl);
      setLocalUrl(clean);
      const found = await detectLocalServerModels(clean);
      setLocalModels(found);
      if (found.length > 0) {
        const chosenModel =
          found.find((m) => m.id === providerSettings.localServerModel)?.id || found[0].id;
        await onUpdateProviderSettings({
          localServerUrl: clean,
          localServerModel: chosenModel,
        });
        setLocalStatus({
          ok: true,
          message: `${fmtNum(found.length)} ${t.providers.localServerFound}`,
        });
      } else {
        setLocalStatus({ ok: false, message: 'Server responded, but no models are installed yet.' });
      }
    } catch (err) {
      setLocalModels([]);
      setLocalStatus({
        ok: false,
        message: err instanceof Error ? err.message : t.errors.networkError,
      });
    } finally {
      setDetectingLocal(false);
    }
  };

  const selectedModelInfo = models.find((m) => m.id === providerSettings.modelId);

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          {t.providers.title}
        </h2>
        <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.providers.subtitle}</p>
      </div>

      {/* Provider Tabs */}
      <div className="inline-flex flex-wrap rounded-lg bg-[#E8ECF2] dark:bg-[#1A1E28] p-1 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab('openrouter')}
          className={cn(
            'rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer transition-colors',
            activeTab === 'openrouter'
              ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#13161E] dark:text-[#F1F5F9]'
              : 'text-[#64748B] dark:text-[#94A3B8]'
          )}
        >
          {t.providers.openRouterTab}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('local')}
          className={cn(
            'rounded-md px-4 py-1.5 text-xs font-medium cursor-pointer transition-colors',
            activeTab === 'local'
              ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#13161E] dark:text-[#F1F5F9]'
              : 'text-[#64748B] dark:text-[#94A3B8]'
          )}
        >
          {t.providers.localAiTab}
        </button>
      </div>

      {activeTab === 'openrouter' ? (
        <div className="space-y-5">
          {/* Primary: One-Click OAuth PKCE Connect */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-xl">
                <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  {t.providers.oauthTitle}
                </h3>
                <p className="text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  {t.providers.oauthDesc}
                </p>
              </div>
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
                  hasKey
                    ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#052E16] dark:text-[#4ADE80]'
                    : 'bg-[#F1F5F9] text-[#475569] dark:bg-[#1A1E28] dark:text-[#94A3B8]'
                )}
              >
                {hasKey ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>{isPersisted ? t.providers.keyPersisted : t.providers.keyConfigured}</span>
                  </>
                ) : (
                  <span>{t.providers.keyNotSet}</span>
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="primary"
                onClick={() => void handleStartOAuth()}
                disabled={startingOauth}
              >
                <LogIn className="h-4 w-4" />
                <span>{t.providers.oauthConnectBtn}</span>
                <ExternalLink className="h-3.5 w-3.5 opacity-80" />
              </Button>
              {hasKey && (
                <Button variant="secondary" onClick={handleRemoveKey}>
                  <Trash2 className="h-4 w-4" />
                  <span>{t.providers.removeKey}</span>
                </Button>
              )}
            </div>

            {inIframe && (
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                {t.providers.oauthIframeNote}
              </p>
            )}

            <label className="flex items-center gap-2.5 text-xs text-[#475569] dark:text-[#CBD5E1] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={persistApiKeyLocally}
                onChange={(e) => void handleTogglePersist(e.target.checked)}
              />
              <span>{t.providers.persistKeyToggle}</span>
            </label>

            {quota && typeof quota.remaining === 'number' && (
              <div className="text-xs text-[#64748B] dark:text-[#94A3B8] border-t border-[#E3E7EE] dark:border-[#232836] pt-3 tabular-nums">
                {t.providers.quotaRemaining}: ${quota.remaining.toFixed(4)}
              </div>
            )}

            {/* Collapsible Manual API Key Fallback */}
            <div className="border-t border-[#E3E7EE] dark:border-[#232836] pt-3">
              <button
                type="button"
                onClick={() => setShowManualKey((s) => !s)}
                className="flex items-center gap-2 text-xs font-medium text-[#64748B] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:text-[#F1F5F9] cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{t.providers.manualKeyDisclosure}</span>
                <ChevronDown
                  className={cn('h-3.5 w-3.5 transition-transform', showManualKey && 'rotate-180')}
                />
              </button>

              {showManualKey && (
                <div className="mt-3 flex flex-col sm:flex-row gap-2.5">
                  <div className="relative flex-1">
                    <Input
                      type={showKey ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="off"
                      spellCheck={false}
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      placeholder={t.providers.apiKeyPlaceholder}
                      aria-label={t.providers.apiKeyLabel}
                      className="pe-10 font-mono-tabular"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((s) => !s)}
                      aria-label={showKey ? t.providers.hideKey : t.providers.showKey}
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] cursor-pointer"
                    >
                      {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <Button variant="secondary" onClick={handleSaveKey} disabled={!keyInput.trim()}>
                    {t.common.save}
                  </Button>
                </div>
              )}
            </div>
          </Card>

          {/* Security Notice */}
          <Card subtle>
            <div className="flex items-start gap-3">
              <ShieldAlert className="h-5 w-5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" />
              <div className="text-xs leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
                <div className="font-semibold text-[#0F172A] dark:text-[#F1F5F9] mb-1">
                  {t.providers.securityNoticeTitle}
                </div>
                {t.providers.securityNoticeBody}
              </div>
            </div>
          </Card>

          {/* Model & Generation Parameters */}
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                {t.providers.modelLabel}
              </h3>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleFetchModels()}
                disabled={loadingModels}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', loadingModels && 'animate-spin')} />
                <span>{loadingModels ? t.providers.fetchingModels : t.providers.fetchModels}</span>
              </Button>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-[#334155] dark:text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={providerSettings.preferFreeRouting}
                onChange={(e) =>
                  void onUpdateProviderSettings({ preferFreeRouting: e.target.checked })
                }
              />
              <span>{t.providers.freeRoutingToggle}</span>
            </label>

            <Select
              value={providerSettings.modelId}
              disabled={providerSettings.preferFreeRouting}
              aria-label={t.providers.modelLabel}
              onChange={(e) => void onUpdateProviderSettings({ modelId: e.target.value })}
            >
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.isFree ? `(${t.providers.freeTag})` : ''} —{' '}
                  {Math.round(m.contextLength / 1000)}k
                </option>
              ))}
            </Select>

            {selectedModelInfo && !providerSettings.preferFreeRouting && (
              <div className="text-xs text-[#64748B] dark:text-[#94A3B8] flex flex-wrap items-center gap-2">
                <span>
                  {t.providers.contextWindow}: {fmtNum(selectedModelInfo.contextLength)}
                </span>
                {selectedModelInfo.isFree && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#059669] dark:text-[#34D399] font-medium">
                      {t.providers.freeTag}
                    </span>
                  </>
                )}
                {selectedModelInfo.supportsJson && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{t.providers.jsonCapable}</span>
                  </>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <label className="block">
                <span className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                  {t.providers.temperatureLabel}: {providerSettings.temperature.toFixed(2)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={providerSettings.temperature}
                  onChange={(e) =>
                    void onUpdateProviderSettings({ temperature: Number(e.target.value) })
                  }
                  className="mt-2 w-full accent-[#1D4ED8]"
                />
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                  {t.providers.timeoutLabel}
                </span>
                <Input
                  type="number"
                  min={15}
                  max={180}
                  className="mt-1.5 tabular-nums"
                  value={providerSettings.requestTimeoutSeconds}
                  onChange={(e) =>
                    void onUpdateProviderSettings({
                      requestTimeoutSeconds: Math.max(
                        15,
                        Math.min(180, Number(e.target.value) || 60)
                      ),
                    })
                  }
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#E3E7EE] dark:border-[#232836]">
              <Button variant="secondary" onClick={() => void handleTest()} disabled={testing}>
                {testing ? t.providers.testing : t.providers.testConnection}
              </Button>
              {testResult && (
                <div
                  className={cn(
                    'flex items-center gap-1.5 text-xs font-medium',
                    testResult.ok
                      ? 'text-[#059669] dark:text-[#34D399]'
                      : 'text-[#DC2626] dark:text-[#F87171]'
                  )}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {testResult.ok ? t.providers.testSuccess : t.providers.testFailed}:{' '}
                    {testResult.message}
                  </span>
                </div>
              )}
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.providers.quotaNote}</p>
          </Card>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Working Key-Free Local AI Server (Ollama / LM Studio) */}
          <Card className="space-y-4">
            <div className="flex items-start gap-3">
              <Server className="h-5 w-5 text-[#1D4ED8] dark:text-[#60A5FA] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  {t.providers.localServerTitle}
                </h3>
                <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  {t.providers.localServerDesc}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {LOCAL_SERVER_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setLocalUrl(preset.url);
                    void handleDetectLocal(preset.url);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Input
                dir="ltr"
                value={localUrl}
                onChange={(e) => setLocalUrl(e.target.value)}
                placeholder="http://localhost:11434/v1"
                aria-label={t.providers.localServerUrlLabel}
                className="font-mono-tabular flex-1"
              />
              <Button
                variant="primary"
                onClick={() => void handleDetectLocal()}
                disabled={detectingLocal}
              >
                <RefreshCw className={cn('h-3.5 w-3.5', detectingLocal && 'animate-spin')} />
                <span>
                  {detectingLocal
                    ? t.providers.localServerDetecting
                    : t.providers.localServerDetectBtn}
                </span>
              </Button>
            </div>

            {localStatus && (
              <div
                className={cn(
                  'flex items-center gap-1.5 text-xs font-medium',
                  localStatus.ok
                    ? 'text-[#059669] dark:text-[#34D399]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                )}
              >
                {localStatus.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{localStatus.message}</span>
              </div>
            )}

            {localModels.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-[#E3E7EE] dark:border-[#232836]">
                <label className="block">
                  <span className="text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
                    {t.providers.localServerModelLabel}
                  </span>
                  <Select
                    className="mt-1.5"
                    value={providerSettings.localServerModel || localModels[0].id}
                    onChange={(e) =>
                      void onUpdateProviderSettings({
                        localServerUrl: localUrl,
                        localServerModel: e.target.value,
                      })
                    }
                  >
                    {localModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                </label>

                <Button
                  variant={providerSettings.providerId === 'local_server' ? 'secondary' : 'primary'}
                  size="sm"
                  onClick={() =>
                    void onUpdateProviderSettings({
                      providerId: 'local_server',
                      localServerUrl: localUrl,
                      localServerModel:
                        providerSettings.localServerModel || localModels[0].id,
                    })
                  }
                >
                  {providerSettings.providerId === 'local_server'
                    ? t.providers.localServerActiveNote
                    : t.providers.localServerSetDefault}
                </Button>
              </div>
            )}

            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
              {t.providers.localServerCorsHint}
            </p>
          </Card>

          {/* WebGPU Honest Status */}
          <Card subtle className="space-y-3">
            <div className="flex items-start gap-3">
              <Cpu className="h-5 w-5 text-[#64748B] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  {t.providers.localAiTitle}
                </h3>
                <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8] leading-relaxed">
                  {t.providers.localAiDesc}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-[#E3E7EE] dark:border-[#232836] bg-white/70 dark:bg-[#0F1218] p-3 text-xs text-[#334155] dark:text-[#CBD5E1]">
              {hasWebGpu ? t.providers.webgpuSupported : t.providers.webgpuUnsupported}
            </div>

            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              {t.providers.localAiHonestNote} {t.providers.localUnavailableStatus}
            </p>
          </Card>
        </div>
      )}
    </div>
  );
};
