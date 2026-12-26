import { useEffect, useState } from 'react';
import { BookOpen, Crown, Dna, Globe2, Hourglass, Languages, Mic, Palette, TreePine, Trophy, QrCode } from 'lucide-react';
import { useStore } from '@/lib/store';
import { LANGS, t, TYPEWRITER_PHRASES, type LangCode } from '@/lib/i18n';
import GetAppButton from '@/components/GetAppButton';
import ShareAppDialog from '@/components/ShareAppDialog';
import './landing.css';

const features = [
  [TreePine, 'treeTitle', 'featureTreeDesc'],
  [Hourglass, 'chainTitle', 'featureChainDesc'],
  [Globe2, 'hvTitle', 'featureHumanityDesc'],
  [Trophy, 'navChal', 'featureChallengesDesc'],
  [BookOpen, 'bookTitle', 'featureBookDesc', true],
  [Mic, 'audioVideo', 'featureAudioDesc', true],
  [Dna, 'originsTitle', 'featureOriginsDesc', true],
  [Palette, 'navMural', 'featureMuralDesc', true],
] as const;

function Branch({depth}: {depth: number}) {
  if (!depth) return <path fill="currentColor" stroke="none" d="M0 0 Q-7 -8 0 -17 Q7 -8 0 0"/>;
  return <>
    <path d="M0 0 Q-3 -20 0 -40" strokeWidth={depth * .85}/>
    {[-1,1].map(side => <g key={side} transform={`translate(0 -40) rotate(${side * (20 + depth * 2)}) scale(.79)`}>
      <Branch depth={depth - 1}/>
    </g>)}
  </>;
}

function FamilyTree() {
  return <svg className="heirloom" viewBox="-160 -158 320 320" aria-hidden="true" fill="none" stroke="currentColor">
    <circle r="148" opacity=".35" strokeWidth=".6"/>
    <circle r="141" strokeDasharray="1 6.38" strokeWidth="2"/>
    <circle cy="-26" r="95" opacity=".25"/>
    <g transform="translate(0 92) scale(1.38)"><Branch depth={6}/></g>
    <path d="M-61 98 Q-8 98 0 82 Q8 98 61 98 M-36 105 H36 M-16 112 H16"/>
    <circle cy="-111" r="6" fill="currentColor"/>
  </svg>;
}

export default function LandingPage() {
  const { page, login, loginWithGoogle, lang, setLang, theme, setTheme } = useStore();
  const [name, setName] = useState('');
  const [shareOpen,setShareOpen]=useState(false);
  const [counters, setCounters] = useState<{fam:number;msg:number;cap:number} | null>(null);

  // Live landing counters
  useEffect(() => {
    if (page !== 'landing' || import.meta.env.MODE === 'demo') return;

    let active = true;

    const loadStats = async () => {
      try {
        const response = await fetch('/api/admin-premium-preview?action=landingStats');
        const data = await response.json().catch(() => ({}));
        if (!active || !response.ok || data.families == null) return;
        setCounters({
          fam: Number(data.families) || 0,
          msg: Number(data.messages) || 0,
          cap: Number(data.capsules) || 0,
        });
      } catch {
        // Keep the last visible numbers if stats are temporarily unavailable.
      }
    };

    void loadStats();
    const iv = window.setInterval(() => void loadStats(), 60000);

    return () => {
      active = false;
      window.clearInterval(iv);
    };
  }, [page]);

  return <main className="landing-page" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <div className="folio">
      <header>
        <strong className="font-display">LegacyChain</strong>
        <label><Languages size={17}/>
          <select className="language-select" aria-label={t('languageLabel',lang)} value={lang} onChange={e => setLang(e.target.value as LangCode)}>
            {Object.values(LANGS).map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
      </header>
      <section className="prologue">
        <div>
          <small>{t('landingTagline',lang)}</small>
          <h1>{TYPEWRITER_PHRASES[lang][0]}</h1>
          <p>{t('landingSub',lang)}</p>
          <div className="entry">
            {import.meta.env.MODE === 'demo' ? (
              <p role="note">{lang === 'fr'
                ? 'Démo • Accès invité uniquement. Utilise des données fictives. Connexion, partage familial et paiement désactivés.'
                : 'Preview • Guest access only. Use sample data. Sign-in, family sharing and payments are disabled.'}</p>
            ) : <button className="primary-access" onClick={() => void loginWithGoogle()}>{t('googleLogin',lang)}</button>}
            <details>
              <summary>{t('yourName',lang)}</summary>
              <input autoComplete="name" maxLength={60} aria-label={t('yourName',lang)} placeholder="Marie Dupont" value={name} onChange={e => setName(e.target.value)}/>
            </details>
            <button className={import.meta.env.MODE === 'demo' ? 'primary-access' : undefined} onClick={() => login(name.trim() || 'Marie Dupont', false)}>{t('guestLogin',lang)}</button>
          </div>
        </div>
        <FamilyTree/>
      </section>
      <div className="preferences">
        {(['heritage','paper'] as const).map(id => <button key={id} aria-pressed={theme===id} onClick={() => setTheme(id)}>
          {id==='heritage' ? 'Heritage' : lang==='fr' ? 'Papier' : 'Paper'}
        </button>)}
        <GetAppButton/>
        <button type="button" className="landing-share-trigger" onClick={()=>setShareOpen(true)}><QrCode size={18} aria-hidden="true"/>{t('shareApp',lang)}</button>
      </div>
      <section className="features">
        {features.map(([Icon,title,desc,premium]) => <article key={title}>
          <Icon size={24} strokeWidth={1.5}/>
          <h2>{t(title,lang)} {premium && <Crown aria-label="Premium" size={15}/>}</h2>
          <p>{t(desc,lang)}</p>
        </article>)}
      </section>
      <aside>
        <Crown/><h2>{t('premiumLandingTitle',lang)}</h2>
        <p>{t('premiumLandingDesc',lang)}</p>
        <strong>{t('premiumNote',lang)}</strong>
      </aside>
      <p>{t('sealedVisibilityNote',lang)}</p>
      {counters && <p>{counters.fam} {t('families',lang)} · {counters.msg} {t('messages',lang)} · {counters.cap} {t('capsules',lang)}</p>}
      <footer>{['privacy','terms','cookies','data-deletion','refund'].map((slug,i) =>
        <a key={slug} href={`/legal/${slug}.html`}>{t(['privacyPolicy','termsPolicy','cookiesPolicy','dataDeletionPolicy','refundPolicy'][i],lang)}</a>)}
        <a href="/support.html">{t('supportLabel',lang)}</a></footer>
    </div>
    {shareOpen && <ShareAppDialog lang={lang} onClose={()=>setShareOpen(false)} returnFocusSelector='.landing-share-trigger'/>}
  </main>;
}
