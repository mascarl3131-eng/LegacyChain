import { useRef, useCallback } from 'react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { Menu, Diamond, MessageCircleQuestion } from 'lucide-react';
import { workspaceItems } from '@/lib/workspaceNavigation';

export default function AppNav({ onReport }: {onReport: () => void}) {
  const { user, session, premium, setSideMenuOpen, setPage, lang, tab } = useStore();
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleLogoDown = useCallback(() => {
    longPressRef.current = setTimeout(() => {
      const pwd = prompt(t('adminPassword', lang));
      if (pwd === 'legacy2025') setPage('admin');
    }, 1500);
  }, [lang, setPage]);

  const handleLogoUp = useCallback(() => {
    if (longPressRef.current) clearTimeout(longPressRef.current);
  }, []);

  if (!user) return null;

  return (
    <nav
      className="app-nav"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 46,
        zIndex: 999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 1rem',
        background: 'var(--nav-bg)',
        borderBottom: '1px solid var(--nav-border)',
      }}
    >
      <button
        onClick={() => setSideMenuOpen(true)}
        style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '0.4rem 0.3rem', display: 'flex', flexDirection: 'column', gap: 5 }}
        className="workspace-menu-toggle" aria-label="Menu"
      >
        <Menu aria-hidden="true" size={23} strokeWidth={1.8} />
      </button>

      <div
        className="font-display workspace-brand"
        style={{ fontSize: '0.88rem', color: 'var(--menu-active)', letterSpacing: '0.05em', cursor: 'pointer', userSelect: 'none', fontWeight: 700 }}
        onMouseDown={handleLogoDown}
        onMouseUp={handleLogoUp}
        onMouseLeave={handleLogoUp}
        onTouchStart={handleLogoDown}
        onTouchEnd={handleLogoUp}
      >
        <Diamond aria-hidden="true" size={21} strokeWidth={1.6} /> LEGACYCHAIN
      </div>

      <span className="workspace-page-label">{t(workspaceItems.find(item => item.id === tab)?.label || 'navHumanity',lang)}</span>
      <div className="workspace-account" style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
        <button type="button" className="workspace-assistance" onClick={onReport}
          aria-label={t('reportBug', lang)} title={t('reportBug', lang)}>
          <MessageCircleQuestion size={21} strokeWidth={1.65} aria-hidden="true"/>
        </button>
        <button
          type="button"
          onClick={() => setSideMenuOpen(true)}
          aria-label={t('accountSection', lang)}
          style={{
            border: 'none',
            padding: 0,
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: session ? 'linear-gradient(135deg,var(--menu-active),var(--menu-accent))' : 'rgba(230,195,106,0.14)',
            outline: session ? 'none' : '1px solid rgba(230,195,106,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1rem',
            fontWeight: 700,
            color: session ? '#10130F' : 'var(--menu-active)',
            cursor: 'pointer',
          }}
        >
          {user.first?.[0]?.toUpperCase() || 'L'}
        </button>
        <span className="workspace-account-name">{user.first}</span>
        {premium && (
          <span
            title="Premium"
            aria-label="Premium"
            style={{
              width: 22,
              height: 22,
              borderRadius: 6,
              background: 'linear-gradient(135deg,#F4D06F,#A67C32)',
              color: '#10130F',
              fontSize: '0.6rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 12px rgba(255,215,0,.25)',
            }}
          >
            P
          </span>
        )}
      </div>
    </nav>
  );
}
