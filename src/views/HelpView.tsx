import React from 'react';
import { Keyboard, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { useI18n } from '../i18n';
import { Card } from '../components/ui/Primitives';
import { PWAInstallButton } from '../components/pwa/PWAInstallButton';

export const HelpView: React.FC = () => {
  const { t } = useI18n();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          {t.help.title}
        </h2>
        <p className="mt-1 text-sm text-[#64748B] dark:text-[#94A3B8]">{t.help.subtitle}</p>
      </div>

      <Card className="space-y-3">
        <h3 className="text-base font-semibold">{t.help.gettingStartedTitle}</h3>
        <ol className="space-y-2 list-decimal ps-5 text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
          {t.help.gettingStartedSteps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#1D4ED8] dark:text-[#60A5FA]" />
          <h3 className="text-base font-semibold">{t.help.privacyTitle}</h3>
        </div>
        <ul className="space-y-2 list-disc ps-5 text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
          {t.help.privacyPoints.map((pt, i) => (
            <li key={i}>{pt}</li>
          ))}
        </ul>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#059669] dark:text-[#34D399]">
            <WifiOff className="h-4 w-4" />
            <span>{t.help.offlineAvailable}</span>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
            {t.help.offlineList}
          </p>
        </Card>
        <Card className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
            <Wifi className="h-4 w-4" />
            <span>{t.help.onlineRequired}</span>
          </div>
          <p className="text-xs text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
            {t.help.onlineList}
          </p>
        </Card>
      </div>

      <Card className="space-y-3">
        <div className="flex items-center gap-2">
          <Keyboard className="h-4 w-4 text-[#64748B]" />
          <h3 className="text-base font-semibold">{t.help.shortcutsTitle}</h3>
        </div>
        <div className="divide-y divide-[#E3E7EE] dark:divide-[#232836] text-sm">
          {t.help.shortcuts.map((s, idx) => (
            <div key={idx} className="flex items-center justify-between py-2.5 gap-4">
              <span className="text-[#475569] dark:text-[#CBD5E1]">{s.desc}</span>
              <kbd className="rounded border border-[#D8DEE8] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F1218] px-2 py-0.5 font-mono-tabular text-xs">
                {s.key}
              </kbd>
            </div>
          ))}
        </div>
      </Card>

      <Card className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold">{t.help.installTitle}</h3>
          <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">{t.help.installDesc}</p>
        </div>
        <PWAInstallButton />
      </Card>
    </div>
  );
};
