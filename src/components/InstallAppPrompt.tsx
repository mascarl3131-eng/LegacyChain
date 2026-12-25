import { rememberPreference } from '../lib/preferences';
import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { useInstallApp } from '@/lib/installApp';

export default function InstallAppPrompt() {
  const { page, tab, lang } = useStore();
  const { canInstall, isIos, isStandalone, showHelp, install } = useInstallApp();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('legacychain-install-dismissed') === '1');

  // Show the install suggestion on the home tab only, never over a family editor.
  if (page !== 'app' || tab !== 'humanity' || dismissed || isStandalone) return null;
  if (!canInstall && !isIos) return null;

  const close = () => {
    setDismissed(true);
    rememberPreference('legacychain-install-dismissed', '1');
  };

  return (
    <div className="install-app-prompt" role="region" aria-label={t('installAppTitle',lang)}>
      <button type="button" onClick={close} className="install-close" aria-label={t('close', lang)}><X size={14} /></button>
      <img src="/legacychain-icon.svg" alt="" />
      <div>
        <strong>{t('installAppTitle', lang)}</strong>
        <span>{showHelp ? t('installIosHelp', lang) : t('installAppDesc', lang)}</span>
      </div>
      <button
        type="button"
        className="install-action"
        onClick={async () => {
          const outcome = await install();
          if (outcome === 'accepted') close();
        }}
      >
        {isIos ? <Share size={15} /> : <Download size={15} />}
        {t('installAppBtn', lang)}
      </button>
    </div>
  );
}
