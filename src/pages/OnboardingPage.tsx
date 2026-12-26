import { rememberPreference } from '../lib/preferences';
import { useCallback, useEffect, useState } from 'react';
import { Languages } from 'lucide-react';
import { useStore } from '@/lib/store';
import { LANGS, t, type LangCode } from '@/lib/i18n';
import './onboarding.css';

export default function OnboardingPage() {
  const { page, setPage, lang, setLang } = useStore();
  const [choosingLanguage, setChoosingLanguage] = useState(false);

  const finish = useCallback(() => {
    rememberPreference('legacychain-onboarding', '1');
    setPage('landing');
  }, [setPage]);

  useEffect(() => {
    if (page !== 'onboarding' || choosingLanguage) return;
    // The welcome is a brief, optional introduction, not a loading gate.
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const timer = window.setTimeout(finish, media.matches ? 0 : 1500);
    return () => window.clearTimeout(timer);
  }, [page, choosingLanguage, finish]);

  if (page !== 'onboarding') return null;
  return (
    <main className="welcome-heritage" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="welcome-controls">
        <label className="welcome-language">
          <Languages size={18} aria-hidden="true" />
          <select className="language-select" aria-label={t('languageLabel',lang)} value={lang}
            onFocus={() => setChoosingLanguage(true)}
            onBlur={() => setChoosingLanguage(false)}
            onChange={event => setLang(event.target.value as LangCode)}>
            {Object.values(LANGS).map(language => (
              <option key={language.code} value={language.code}>{language.label}</option>
            ))}
          </select>
        </label>
        <button type="button" className="welcome-skip" onClick={finish}>{t('skip', lang)}</button>
      </header>
      <section className="welcome-center" aria-labelledby="welcome-title">
        <div className="welcome-emblem" aria-hidden="true">
                    <svg viewBox="0 0 512 512" width="112" height="112" aria-hidden="true">
            <circle cx="256" cy="256" r="239" fill="none" stroke="currentColor" strokeWidth="4" opacity=".35" />
            <circle cx="256" cy="256" r="220" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 13" opacity=".65" />
            <path d="M167 194c-38 0-69 31-69 69s31 69 69 69h61v-42h-61a27 27 0 1 1 0-54h61v-42h-61Z" fill="currentColor" />
            <path d="M345 180h-61v42h61a27 27 0 1 1 0 54h-61v42h61c38 0 69-31 69-69s-31-69-69-69Z" fill="currentColor" opacity=".83" />
            <path d="M196 235h120v42H196z" fill="currentColor" />
          </svg>
        </div>
        <span className="welcome-brand">LegacyChain</span>
        <h1 id="welcome-title">{t('landingCapsuleKicker',lang)}</h1>
        <p>{t('landingCapsuleHeading',lang)}</p>
        <button type="button" className="welcome-continue" onClick={finish}>{t('guestProceed',lang)}</button>
      </section>
    </main>
  );
}
