import { useEffect, useState } from 'react';
import { Check, Link2, Palette, Sparkles } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import ChainTab from '@/tabs/ChainTab';
import MuralTab from '@/tabs/MuralTab';

export default function FamilyLegacyTab() {
  const { tab, lang, premium, setUpgradeOpen } = useStore();
  const [section, setSection] = useState<'messages' | 'mural'>(tab === 'mural' ? 'mural' : 'messages');

  useEffect(()=>{document.querySelector('.app-scroll-region')?.scrollTo({top:0});},[section]);

  return (
    <div>
      {!premium && (
                <section className="family-premium-preview">
          <div className="family-premium-copy">
            <h2><Sparkles size={20} aria-hidden="true"/> {t('familyPremiumTitle', lang)}</h2>
            <p>{t('familyPremiumDesc', lang)}</p>
            <ul>
              {['familyPremiumPhotos', 'familyPremiumVoices', 'familyPremiumMural', 'familyPremiumExport'].map(key => (
                <li key={key}><Check size={17} aria-hidden="true" />{t(key, lang)}</li>
              ))}
            </ul>
          </div>
          <button type="button" className="family-premium-action" onClick={() => setUpgradeOpen(true)}>{t('discoverPremium', lang)}</button>
        </section>
      )}
      <div className="family-section-tabs">
        <button type="button" aria-pressed={section === 'messages'} className="btn-sec" onClick={() => setSection('messages')} style={{ minHeight: 42, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '.4rem', borderColor: section === 'messages' ? '#00FFD1' : undefined, color: section === 'messages' ? '#00FFD1' : undefined, background: section === 'messages' ? 'rgba(0,255,209,.06)' : undefined }}>
          <Link2 size={15} /> {t('familyMessagesTab', lang)}
        </button>
        <button type="button" aria-pressed={section === 'mural'} className="btn-sec" onClick={() => setSection('mural')} style={{ minHeight: 42, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '.4rem', borderColor: section === 'mural' ? '#C084FC' : undefined, color: section === 'mural' ? '#C084FC' : undefined, background: section === 'mural' ? 'rgba(192,132,252,.07)' : undefined }}>
          <Palette size={15} /> {t('familyMuralTab', lang)} {!premium && <Sparkles size={11} color="#FFB347" />}
        </button>
      </div>
      {section === 'messages' ? <ChainTab /> : <MuralTab />}
    </div>
  );
}
