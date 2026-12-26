import React, { useRef, useState } from 'react';
import { Download, HardDrive, Trash2, Upload } from 'lucide-react';
import type {
  CalendarMode,
  Difficulty,
  FeedbackMode,
  FontScale,
  Language,
  NumeralMode,
  QuizMode,
  ThemeMode,
  UserSettings,
} from '../types';
import { useI18n } from '../i18n';
import { exportBackupJson, importBackupJson, type ConflictMode } from '../db/backup';
import { cn } from '../utils/cn';
import { Button, Card, Dialog, ProgressBar, Select } from '../components/ui/Primitives';

interface SettingsViewProps {
  settings: UserSettings;
  storageUsage: { usage: number; quota: number };
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  onOpenProviders: () => void;
  onDataChanged: () => Promise<void>;
  onClearAllData: () => Promise<void>;
  onNotify: (type: 'info' | 'success' | 'warning' | 'error', title: string, desc?: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  storageUsage,
  onUpdateSettings,
  onOpenProviders,
  onDataChanged,
  onClearAllData,
  onNotify,
}) => {
  const { t, fmtBytes } = useI18n();
  const [cat, setCat] = useState<'general' | 'quiz' | 'pdf' | 'privacy' | 'accessibility'>('general');
  const [includePdfs, setIncludePdfs] = useState(false);
  const [conflictMode, setConflictMode] = useState<ConflictMode>('skip');
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [busyExport, setBusyExport] = useState(false);
  const importRef = useRef<HTMLInputElement | null>(null);

  const usagePct =
    storageUsage.quota > 0
      ? Math.min(100, Math.round((storageUsage.usage / storageUsage.quota) * 100))
      : 0;

  const handleExport = async () => {
    setBusyExport(true);
    try {
      const json = await exportBackupJson(includePdfs);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pdf-quizzer-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('success', t.settings.exportTitle);
    } catch (err) {
      onNotify('error', t.errors.genericError, err instanceof Error ? err.message : undefined);
    } finally {
      setBusyExport(false);
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const summary = await importBackupJson(text, conflictMode);
      await onDataChanged();
      onNotify(
        'success',
        t.settings.importSuccess,
        `${summary.documentsImported} docs · ${summary.quizzesImported} quizzes · ${summary.attemptsImported} attempts`
      );
    } catch (err) {
      onNotify('error', t.settings.importError, err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          {t.settings.title}
        </h2>
        <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.settings.subtitle}</p>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap rounded-lg bg-[#E8ECF2] dark:bg-[#1A1E28] p-1 gap-1 w-full sm:w-fit">
        {(['general', 'quiz', 'pdf', 'privacy', 'accessibility'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setCat(k)}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap',
              cat === k
                ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#13161E] dark:text-[#F1F5F9]'
                : 'text-[#64748B] dark:text-[#94A3B8]'
            )}
          >
            {t.settings.categories[k]}
          </button>
        ))}
      </div>

      {cat === 'general' && (
        <Card className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-sm font-medium">{t.settings.languageLabel}</span>
              <Select
                className="mt-1.5"
                value={settings.language}
                onChange={(e) => void onUpdateSettings({ language: e.target.value as Language })}
              >
                <option value="en">English</option>
                <option value="fa">فارسی (Persian)</option>
              </Select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">{t.settings.themeLabel}</span>
              <Select
                className="mt-1.5"
                value={settings.theme}
                onChange={(e) => void onUpdateSettings({ theme: e.target.value as ThemeMode })}
              >
                <option value="system">{t.settings.themeSystem}</option>
                <option value="light">{t.settings.themeLight}</option>
                <option value="dark">{t.settings.themeDark}</option>
              </Select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">{t.settings.numeralLabel}</span>
              <Select
                className="mt-1.5"
                value={settings.numeralMode}
                onChange={(e) =>
                  void onUpdateSettings({ numeralMode: e.target.value as NumeralMode })
                }
              >
                <option value="auto">{t.settings.numeralAuto}</option>
                <option value="en">{t.settings.numeralEn}</option>
                <option value="fa">{t.settings.numeralFa}</option>
              </Select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">{t.settings.calendarLabel}</span>
              <Select
                className="mt-1.5"
                value={settings.calendarMode}
                onChange={(e) =>
                  void onUpdateSettings({ calendarMode: e.target.value as CalendarMode })
                }
              >
                <option value="auto">{t.settings.calendarAuto}</option>
                <option value="gregorian">{t.settings.calendarGregorian}</option>
                <option value="jalali">{t.settings.calendarJalali}</option>
              </Select>
            </label>
          </div>

          <div className="pt-2 border-t border-[#E3E7EE] dark:border-[#232836]">
            <Button variant="secondary" size="sm" onClick={onOpenProviders}>
              {t.settings.aiProviderShortcut}
            </Button>
          </div>
        </Card>
      )}

      {cat === 'quiz' && (
        <Card className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm font-medium">{t.settings.defaultQuizModeLabel}</span>
            <Select
              className="mt-1.5"
              value={settings.defaultQuizMode}
              onChange={(e) =>
                void onUpdateSettings({ defaultQuizMode: e.target.value as QuizMode })
              }
            >
              <option value="practice">{t.generator.modeLabels.practice}</option>
              <option value="exam">{t.generator.modeLabels.exam}</option>
              <option value="revision">{t.generator.modeLabels.revision}</option>
            </Select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">{t.settings.defaultDifficultyLabel}</span>
            <Select
              className="mt-1.5"
              value={settings.defaultDifficulty}
              onChange={(e) =>
                void onUpdateSettings({ defaultDifficulty: e.target.value as Difficulty })
              }
            >
              <option value="easy">{t.generator.difficultyLabels.easy}</option>
              <option value="medium">{t.generator.difficultyLabels.medium}</option>
              <option value="hard">{t.generator.difficultyLabels.hard}</option>
              <option value="adaptive">{t.generator.difficultyLabels.adaptive}</option>
            </Select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">{t.settings.defaultFeedbackLabel}</span>
            <Select
              className="mt-1.5"
              value={settings.defaultFeedbackMode}
              onChange={(e) =>
                void onUpdateSettings({ defaultFeedbackMode: e.target.value as FeedbackMode })
              }
            >
              <option value="immediate">{t.generator.feedbackLabels.immediate}</option>
              <option value="checkpoint">{t.generator.feedbackLabels.checkpoint}</option>
              <option value="after_submit">{t.generator.feedbackLabels.after_submit}</option>
            </Select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">{t.settings.defaultTimerLabel}</span>
            <Select
              className="mt-1.5"
              value={String(settings.defaultTimerMinutes)}
              onChange={(e) =>
                void onUpdateSettings({ defaultTimerMinutes: Number(e.target.value) })
              }
            >
              <option value="0">0</option>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="30">30</option>
              <option value="60">60</option>
            </Select>
          </label>
        </Card>
      )}

      {cat === 'pdf' && (
        <Card className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm font-medium">{t.settings.defaultZoomLabel}</span>
            <Select
              className="mt-1.5"
              value={String(settings.defaultZoom)}
              onChange={(e) => void onUpdateSettings({ defaultZoom: Number(e.target.value) })}
            >
              <option value="0.85">85%</option>
              <option value="1">100%</option>
              <option value="1.15">115%</option>
              <option value="1.35">135%</option>
              <option value="1.5">150%</option>
            </Select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">{t.settings.ocrLanguageLabel}</span>
            <Select
              className="mt-1.5"
              value={settings.ocrLanguage}
              onChange={(e) =>
                void onUpdateSettings({
                  ocrLanguage: e.target.value as UserSettings['ocrLanguage'],
                })
              }
            >
              <option value="eng+fas">English + فارسی</option>
              <option value="eng">English</option>
              <option value="fas">فارسی</option>
            </Select>
          </label>
        </Card>
      )}

      {cat === 'privacy' && (
        <div className="space-y-4">
          <Card>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <HardDrive className="h-4 w-4 text-[#64748B]" />
              <span>{t.settings.storageUsageLabel}</span>
            </div>
            <div className="mt-2 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
              {fmtBytes(storageUsage.usage)} / {fmtBytes(storageUsage.quota)}
            </div>
            <ProgressBar value={usagePct} className="mt-2" />
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-semibold">{t.settings.exportTitle}</h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.settings.exportDesc}</p>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={includePdfs}
                onChange={(e) => setIncludePdfs(e.target.checked)}
              />
              <span>{t.settings.includePdfsToggle}</span>
            </label>
            <Button variant="secondary" size="sm" onClick={() => void handleExport()} disabled={busyExport}>
              <Download className="h-3.5 w-3.5" />
              <span>{t.settings.exportButton}</span>
            </Button>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-semibold">{t.settings.importTitle}</h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.settings.importDesc}</p>
            <label className="block max-w-xs">
              <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                {t.settings.conflictModeLabel}
              </span>
              <Select
                className="mt-1"
                value={conflictMode}
                onChange={(e) => setConflictMode(e.target.value as ConflictMode)}
              >
                <option value="skip">{t.settings.conflictSkip}</option>
                <option value="overwrite">{t.settings.conflictOverwrite}</option>
              </Select>
            </label>
            <input
              ref={importRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
                e.target.value = '';
              }}
            />
            <Button variant="secondary" size="sm" onClick={() => importRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              <span>{t.settings.importButton}</span>
            </Button>
          </Card>

          <Card className="space-y-3 border-[#DC2626]/30">
            <h3 className="text-sm font-semibold text-[#DC2626] dark:text-[#F87171]">
              {t.settings.clearDataTitle}
            </h3>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{t.settings.clearDataDesc}</p>
            <Button variant="danger" size="sm" onClick={() => setClearDialogOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t.settings.clearDataButton}</span>
            </Button>
          </Card>
        </div>
      )}

      {cat === 'accessibility' && (
        <Card className="space-y-5">
          <label className="block max-w-xs">
            <span className="text-sm font-medium">{t.settings.fontScaleLabel}</span>
            <Select
              className="mt-1.5"
              value={settings.fontScale}
              onChange={(e) => void onUpdateSettings({ fontScale: e.target.value as FontScale })}
            >
              <option value="sm">{t.settings.fontScaleSm}</option>
              <option value="md">{t.settings.fontScaleMd}</option>
              <option value="lg">{t.settings.fontScaleLg}</option>
            </Select>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.reducedMotion}
              onChange={(e) => void onUpdateSettings({ reducedMotion: e.target.checked })}
              className="mt-1"
            />
            <div>
              <div className="text-sm font-medium">{t.settings.reducedMotionLabel}</div>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                {t.settings.reducedMotionDesc}
              </p>
            </div>
          </label>
        </Card>
      )}

      <Dialog
        open={clearDialogOpen}
        onClose={() => setClearDialogOpen(false)}
        title={t.settings.clearDataTitle}
        description={t.settings.clearDataConfirm}
        closeLabel={t.common.close}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setClearDialogOpen(false)}>
            {t.common.cancel}
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              setClearDialogOpen(false);
              await onClearAllData();
            }}
          >
            {t.common.delete}
          </Button>
        </div>
      </Dialog>
    </div>
  );
};
