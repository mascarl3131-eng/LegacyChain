import { useStore } from '@/lib/store';
import { t, LANGS } from '@/lib/i18n';
import type { TabName } from '@/lib/store';
import { Diamond,Link2,X,Sparkles,QrCode } from 'lucide-react';
import { useEffect,useRef,useState } from 'react';
import GetAppButton from '@/components/GetAppButton';
import ThemeControl from '@/components/ThemeControl';
import DeviceBackup from '@/components/DeviceBackup';
import ShareAppDialog from '@/components/ShareAppDialog';

import { family, community } from '@/lib/workspaceNavigation';

const LEGAL_LINKS = [
  ['privacyPolicy', '/legal/privacy.html'],
  ['termsPolicy', '/legal/terms.html'],
  ['cookiesPolicy', '/legal/cookies.html'],
  ['dataDeletionPolicy', '/legal/data-deletion.html'],
  ['refundPolicy', '/legal/refund.html'],
] as const;

function SectionTitle({ children }: { children: string }) {
  return <div style={{ fontSize: '0.75rem', letterSpacing: '0.08em', color: 'var(--menu-muted)', padding: '0.55rem 1.2rem 0.35rem', textTransform: 'uppercase', fontWeight: 700 }}>{children}</div>;
}

function Divider() {
  return <div style={{ height: 1, background: 'var(--menu-border)', margin: '0.55rem 1.2rem' }} />;
}

export default function SideMenu() {
  const {
    sideMenuOpen, setSideMenuOpen, tab, setTab, lang, setLang, premium,
    setUpgradeOpen, setInviteOpen, user, session, loginWithGoogle, logout, activeFamilyId,
  } = useStore();

  const drawerRef = useRef<HTMLDivElement>(null);
  const [shareOpen,setShareOpen]=useState(false);
  useEffect(() => {
    if (!sideMenuOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setSideMenuOpen(false); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(drawerRef.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],select:not([disabled]),input:not([disabled])') || []).filter(node => node.getClientRects().length > 0);
      if (!items.length) return;
      const first = items[0], last = items[items.length-1];
      if (e.shiftKey && (document.activeElement === first || !drawerRef.current?.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !drawerRef.current?.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown',close);
    drawerRef.current?.querySelector('button')?.focus();
    return () => {document.removeEventListener('keydown',close); requestAnimationFrame(() => { if (!document.querySelector('dialog[open]')) (previous && previous !== document.body ? previous : document.querySelector<HTMLElement>('.workspace-menu-toggle'))?.focus(); });};
  }, [sideMenuOpen,setSideMenuOpen]);

  const handleTab = (id: TabName) => {
    setTab(id);
    setSideMenuOpen(false);
  };

  const refreshApp = () => {
    setSideMenuOpen(false);
    window.location.reload();
  };

  const renderMenuItem = ({ id, icon: Icon, label }: { id: TabName; icon: typeof Link2; label: string }) => (
    <button type="button" key={id} onClick={() => handleTab(id)} className="workspace-drawer-item" aria-current={tab === id ? 'page' : undefined}>
      <Icon aria-hidden="true" size={20} strokeWidth={1.65} /> {t(label, lang)}
    </button>
  );

  return (
    <>
      {sideMenuOpen && <div onClick={() => setSideMenuOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 1099, background: 'rgba(16,19,15,0.62)' }} />}
      <div
        ref={drawerRef} className="workspace-drawer" aria-hidden={!sideMenuOpen} role="dialog" aria-modal={sideMenuOpen || undefined} aria-label={t('settings',lang)}
        style={{
          position: 'fixed', top: 0, left: sideMenuOpen ? 0 : -280, width: 260, height: '100%', zIndex: 1100,
          background: 'var(--menu-bg)', borderRight: '1px solid var(--menu-border)', transition: 'transform 0.24s, visibility 0.24s',
          overflowY: 'auto', padding: '1.5rem 0 2rem', pointerEvents: sideMenuOpen ? 'auto' : 'none',
          visibility: sideMenuOpen ? 'visible' : 'hidden',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 1.2rem 1.2rem', borderBottom: '1px solid var(--menu-border)', marginBottom: '0.5rem' }}>
          <span className="font-display workspace-brand" style={{ fontSize: '0.9rem', color: 'var(--menu-active)', fontWeight: 700 }}><Diamond size={19} aria-hidden="true"/> LEGACYCHAIN</span>
          <button type="button" aria-label={t('close', lang)} onClick={() => setSideMenuOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--menu-muted)', fontSize: '1.35rem', cursor: 'pointer' }}><X size={22} aria-hidden="true" /></button>
        </div>

        <SectionTitle>{t('legacySection', lang)}</SectionTitle>
        {community.map(renderMenuItem)}
        <button type="button" className="workspace-drawer-item" onClick={()=>{setShareOpen(true);setSideMenuOpen(false);}}>
          <QrCode size={20} strokeWidth={1.65} aria-hidden="true"/>{t('shareApp',lang)}
        </button>

        <Divider />
        <SectionTitle>{t('familySection', lang)}</SectionTitle>
        {family.map(renderMenuItem)}

        <Divider />
        <SectionTitle>{t('accountSection', lang)}</SectionTitle>
        <div style={{ margin: '0.25rem 1.2rem 0.8rem', padding: '0.85rem', borderRadius: 10, background: 'var(--menu-bg-soft)', border: '1px solid var(--menu-border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: session ? '0.65rem' : '0.5rem' }}>
            <div style={{ width: 34, height: 34, borderRadius: '50%', background: session ? 'linear-gradient(135deg,var(--menu-active),var(--menu-accent))' : 'rgba(230,195,106,0.14)', border: session ? 'none' : '1px solid rgba(230,195,106,0.36)', color: session ? '#10130F' : 'var(--menu-active)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '0.78rem', flexShrink: 0 }}>
              {user?.first?.[0]?.toUpperCase() || '?'}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.8rem', color: session ? 'var(--menu-accent)' : 'var(--menu-active)', letterSpacing: '0.03em', fontWeight: 700, marginBottom: '0.18rem' }}>{session ? t('connectedAs', lang) : t('guestMode', lang)}</div>
              <div style={{ fontSize: '0.87rem', color: 'var(--menu-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{session?.user.email || user?.name || t('guestMode', lang)}</div>
            </div>
          </div>

          {sideMenuOpen && session && activeFamilyId && (
            <DeviceBackup key={JSON.stringify([session.user.id, activeFamilyId])} userId={session.user.id} familyId={activeFamilyId} />
          )}
          {session ? (
            <button type="button" onClick={() => void logout()} style={{ width: '100%', padding: '0.55rem', borderRadius: 7, border: '1px solid var(--menu-border)', background: 'var(--menu-bg-soft)', color: 'var(--menu-text)', fontFamily: 'var(--body-font)', fontSize: '0.72rem', cursor: 'pointer' }}>{t('logoutBtn', lang)}</button>
          ) : (
            <>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.55, margin: '0 0 0.65rem' }}>{t('guestModeDesc', lang)}</p>
              <button type="button" onClick={() => void loginWithGoogle()} style={{ width: '100%', padding: '0.58rem', borderRadius: 7, border: '1px solid rgba(255,255,255,0.9)', background: '#fff', color: '#252525', fontFamily: 'var(--body-font)', fontSize: '0.72rem', cursor: 'pointer' }}>G&nbsp;&nbsp;{t('googleLogin', lang)}</button>
            </>
          )}
        </div>

        <Divider />
        <SectionTitle>{t('settings', lang)}</SectionTitle>
        <div style={{ padding: '0.25rem 1.2rem 0.65rem' }}>
          <ThemeControl />
        </div>
        <div style={{ padding: '0.55rem 1.2rem' }}>
          <GetAppButton variant="menu" />
        </div>
        <button type="button" onClick={() => { setInviteOpen(true); setSideMenuOpen(false); }} style={{ width: '100%', border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', gap: '0.7rem', padding: '0.82rem 1.2rem', fontFamily: 'var(--body-font)', fontSize: '0.86rem', color: 'var(--menu-text)', cursor: 'pointer', letterSpacing: '0.01em', textAlign: 'left' }}>+ {t('inviteBtn', lang)}</button>
        <button type="button" onClick={refreshApp} style={{ width: '100%', border: 'none', background: 'transparent', display: 'flex', alignItems: 'center', gap: '0.7rem', padding: '0.82rem 1.2rem', fontFamily: 'var(--body-font)', fontSize: '0.86rem', color: 'var(--menu-text)', cursor: 'pointer', letterSpacing: '0.01em', textAlign: 'left' }}>↻ {t('refreshApp', lang)}</button>

        <div style={{ padding: '0.6rem 1.2rem' }}>
          <select className="language-select" aria-label={t('languageLabel',lang)} value={lang} onChange={(e) => setLang(e.target.value as typeof lang)} style={{ width: '100%', border: '1px solid var(--menu-border)', fontFamily: 'var(--body-font)', fontSize: '0.78rem', padding: '0.52rem 0.7rem', borderRadius: 6, cursor: 'pointer' }}>
            {Object.values(LANGS).map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </div>

        {!premium && (
          <div className="workspace-drawer-upgrade">
            <p>{t('upgradeDesc',lang)}</p>
            <button type="button" onClick={() => { setUpgradeOpen(true); setSideMenuOpen(false); }}><Sparkles size={17} aria-hidden="true"/> {t('unlockBtn',lang)}</button>
          </div>
        )}

        <Divider />
        <SectionTitle>{t('legalDocuments', lang)}</SectionTitle>
        <div style={{ display: 'grid', gap: '.5rem', padding: '.45rem 1.2rem 0' }}>
          {LEGAL_LINKS.map(([labelKey, href]) => <a key={href} href={href} style={{ color: 'var(--menu-text)', fontSize: '.64rem', textDecoration: 'none', lineHeight: 1.35 }}>{t(labelKey, lang)}</a>)}
          <a href="/support.html" style={{ color: 'var(--menu-text)', fontSize: '.7rem' }}>{t('supportLabel',lang)}</a>
        </div>
      </div>
      {shareOpen && <ShareAppDialog lang={lang} onClose={()=>setShareOpen(false)} returnFocusSelector='.workspace-menu-toggle'/>}
    </>
  );
}

