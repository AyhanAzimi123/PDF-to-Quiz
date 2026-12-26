import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useI18n } from '../../i18n';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useI18n();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 border-b border-[#F59E0B]/30 bg-[#FEF3C7] px-4 py-2 text-xs font-medium text-[#92400E] dark:border-[#F59E0B]/20 dark:bg-[#451A03]/60 dark:text-[#FDE68A]"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>{t.app.offlineNotice}</span>
    </div>
  );
};
