import { Check } from 'lucide-react';
import { t } from '@/lib/i18n';
import { useStore, type ThemeName } from '@/lib/store';

const OPTIONS: { id: ThemeName; title: string; subtitle: string; colors: string[] }[] = [
  { id: 'heritage', title: 'Heritage', subtitle: 'heritageThemeDesc', colors: ['#091424', '#F7F1DF', '#EDCA87'] },
  { id: 'paper', title: 'Papier', subtitle: 'paperThemeDesc', colors: ['#FDFCF7', '#285C53', '#835926'] },
];

export default function ThemeChoicePage() {
  const { page, theme, setTheme, setPage, lang } = useStore();
  if (page !== 'theme') return null;

  const choose = (nextTheme: ThemeName) => {
    setTheme(nextTheme);
    setPage('app');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 6,
        display: 'grid',
        placeItems: 'center',
        padding: '1.2rem',
        overflowY: 'auto',
      }}
    >
      <section
        className="glass-card"
        style={{
          width: 'min(420px, 92vw)',
          padding: '1.2rem',
          textAlign: 'center',
          background: 'var(--glass)',
          borderColor: 'var(--glass-border)',
        }}
      >
        <div className="font-display" style={{ color: 'var(--text)', fontSize: '1.05rem', letterSpacing: '.08em', marginBottom: '.35rem' }}>
          {t('chooseTheme',lang)}
        </div>
        <p style={{ margin: '0 0 1rem', color: 'var(--text-soft)', fontSize: '.68rem', lineHeight: 1.65 }}>
          {t('changeThemeLater',lang)}
        </p>

        <div style={{ display: 'grid', gap: '.75rem' }}>
          {OPTIONS.map(option => {
            const active = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                className="theme-choice-option"
                onClick={() => choose(option.id)}
                style={{
                  minHeight: 88,
                  display: 'grid',
                  gridTemplateColumns: '64px 1fr 24px',
                  alignItems: 'center',
                  gap: '.8rem',
                  padding: '.85rem',
                  borderRadius: 10,
                  border: active ? '2px solid var(--menu-active)' : '1px solid var(--glass-border)',
                  background: active ? 'var(--menu-bg-soft)' : 'var(--glass)',
                  color: 'var(--text)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontFamily: 'var(--body-font)',
                }}
              >
                <span style={{ display: 'flex', width: 62, height: 46, borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(0,0,0,.18)' }}>
                  {option.colors.map(color => <span key={color} style={{ flex: 1, background: color }} />)}
                </span>
                <span>
                  <strong style={{ display: 'block', color: 'var(--text)', fontSize: '.92rem', marginBottom: '.18rem' }}>{option.title}</strong>
                  <span style={{ display: 'block', color: 'var(--text-soft)', fontSize: '.64rem', lineHeight: 1.45 }}>{t(option.subtitle,lang)}</span>
                </span>
                {active && <Check size={18} color="var(--menu-active)" />}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
