import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useI18n } from '../../i18n';
import { Button, Dialog } from '../ui/Primitives';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useI18n();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <Button
        variant={compact ? 'secondary' : 'primary'}
        size="sm"
        onClick={() => {
          void install();
        }}
      >
        <Download className="h-3.5 w-3.5" />
        <span>{t.app.installApp}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button variant="secondary" size="sm" onClick={() => setShowIOSGuide(true)}>
          <Smartphone className="h-3.5 w-3.5" />
          <span>{t.app.installIOS}</span>
        </Button>

        <Dialog
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title={t.app.iosGuideTitle}
          closeLabel={t.common.close}
          maxWidth="max-w-sm"
        >
          <ol className="space-y-2.5 text-sm text-[#475569] dark:text-[#CBD5E1] list-decimal ps-5">
            <li>{t.app.iosGuideStep1}</li>
            <li>{t.app.iosGuideStep2}</li>
          </ol>
          <div className="mt-5 flex justify-end">
            <Button variant="primary" size="sm" onClick={() => setShowIOSGuide(false)}>
              {t.common.close}
            </Button>
          </div>
        </Dialog>
      </>
    );
  }

  return null;
};
