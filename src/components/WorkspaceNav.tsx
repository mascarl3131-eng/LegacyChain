import { Link2, Settings, Sparkles, ArrowUpRight } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import type { TabName } from '@/lib/store';

import { family, community } from '@/lib/workspaceNavigation';

export default function WorkspaceNav() {
  const { tab, lang, setTab, user, session, familyName, activeFamilyId, premium, setUpgradeOpen, setSideMenuOpen } = useStore();
  const button = ({id, label, icon: Icon}: {id: TabName; label: string; icon: typeof Link2}) => (
    <button type="button" key={id} onClick={() => setTab(id)}
      aria-current={tab === id ? 'page' : undefined} className={tab === id ? 'workspace-nav-link is-current' : 'workspace-nav-link'}>
      <Icon aria-hidden="true" size={20} strokeWidth={1.65} />
      <span>{t(label, lang)}</span>
    </button>
  );
  return (
    <aside className="workspace-sidebar">
      <div className="workspace-sidebar-context">
        <span className="workspace-monogram" aria-hidden="true">{(session && activeFamilyId ? familyName?.[0] : user?.first?.[0])?.toUpperCase() || 'L'}</span>
        <div>
          <span className="workspace-eyebrow">{t(session && activeFamilyId ? 'familySection' : 'guestMode', lang)}</span>
          <strong>{session && activeFamilyId ? familyName || user?.last || t('familySection',lang) : user?.first || t('guestMode',lang)}</strong>
        </div>
      </div>
      <nav className="workspace-nav" aria-label={t('familySection',lang) + ' / ' + t('legacySection',lang)}>
        <div className="workspace-eyebrow">{t('familySection',lang)}</div>
        {family.map(button)}
        <div className="workspace-eyebrow">{t('legacySection',lang)}</div>
        {community.map(button)}
      </nav>
      <div className="workspace-sidebar-footer">
        {!premium && <button className="workspace-upgrade" type="button" onClick={() => setUpgradeOpen(true)}>
          <Sparkles aria-hidden="true" size={19}/><span><strong>{t('upgradeTitle',lang)}</strong><small>{t('upgradeDesc',lang)}</small></span><ArrowUpRight aria-hidden="true" size={15}/>
        </button>}
        <button type="button" className="workspace-nav-link" onClick={() => setSideMenuOpen(true)}>
          <Settings aria-hidden="true" size={20} strokeWidth={1.65}/><span>{t('settings',lang)}</span>
        </button>
      </div>
    </aside>
  );
}