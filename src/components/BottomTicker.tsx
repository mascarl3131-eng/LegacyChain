import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { ShieldCheck, UserRound } from 'lucide-react';

export default function BottomTicker() {
  const { page, lang, session, user } = useStore();
  if (page !== 'app') return null;
  return (
    <footer className="bottom-ticker workspace-status">
      <span>{session ? <ShieldCheck size={13} aria-hidden="true"/> : <UserRound size={13} aria-hidden="true"/>}
        {session ? [t('connectedAs',lang),user?.first].filter(Boolean).join(' ') : t('guestMode',lang)}</span>
      <span>LEGACYCHAIN</span>
      <a href="/legal/privacy.html">{t('privacyPolicy',lang)}</a>
    </footer>
  );
}