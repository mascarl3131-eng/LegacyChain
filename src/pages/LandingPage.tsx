import { useEffect, useState } from 'react';
import { BookOpen, Crown, Dna, Globe2, Hourglass, Languages, LockKeyhole, LockKeyholeOpen, Mail, Mic, Palette, TreePine, Trophy, QrCode, Route, Images, UsersRound } from 'lucide-react';
import { useStore } from '@/lib/store';
import { LANGS, t, type LangCode } from '@/lib/i18n';
import GetAppButton from '@/components/GetAppButton';
import ShareAppDialog from '@/components/ShareAppDialog';
import { Challenge2050, challengeAvailable, setChallengeRequested } from '@/components/Challenge2050';
import './landing.css';

const features = [
  [Hourglass, 'landingCapsuleKicker', 'landingCapsuleFeatureDesc'],
  [Globe2, 'hvTitle', 'featureHumanityDesc'],
  [BookOpen, 'bookTitle', 'featureBookDesc', true],
  [UsersRound, 'navFamilyLegacy', 'familyPremiumDescVideo'],
  [TreePine, 'treeTitle', 'featureTreeDesc'],
  [Images, 'familyMediaGallery', 'familyMediaGalleryDescVideo', true],
  [Route, 'lifeJourneyTab', 'lifeJourneySubtitle'],
  [Mic, 'audioVideo', 'featureAudioDesc', true],
  [Dna, 'originsTitle', 'landingOriginsDesc', true],
  [Trophy, 'navChal', 'featureChallengesDesc'],
  [Palette, 'navMural', 'featureMuralDesc', true],
] as const;

// A fictional, reversible preview. It never reads, saves or publishes a message.
function CapsulePreview({lang}: {lang: LangCode}) {
  const [sealed, setSealed] = useState(false);
  const year = Math.max(2050, new Date().getFullYear() + 1);
  return <section className="capsule-preview" data-sealed={sealed} aria-label={t('landingSampleLabel', lang)}>
    <div className="capsule-preview-top"><span>{t('landingSampleLabel',lang)}</span><Hourglass size={18} aria-hidden="true"/></div>
    <div className="capsule-object" aria-hidden="true">
      <div className="capsule-envelope"><span className="envelope-flap"/><span className="envelope-seal">{sealed ? <LockKeyhole size={25} strokeWidth={1.8}/> : <LockKeyholeOpen size={25} strokeWidth={1.8}/>}</span></div>
    </div>
    <div className="capsule-date"><small>{t('unlockYr',lang)}</small><strong>{year}</strong></div>
    <p className="capsule-example-message" aria-live="polite">{t(sealed ? 'landingSampleSealed' : 'landingSampleMessage',lang)}</p>
    <button type="button" onClick={()=>setSealed(value=>!value)}>{sealed ? <Mail size={17} aria-hidden="true"/> : <LockKeyhole size={17} aria-hidden="true"/>}{t(sealed?'landingSampleReset':'landingSampleSeal',lang)}</button>
    <p className="capsule-sample-note">{t('landingSampleNotice',lang)}</p>
  </section>;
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
          <small className="capsule-kicker">{t('landingCapsuleKicker',lang)}</small>
          <h1>{t('landingCapsuleHeading',lang)}</h1>
          <p className="capsule-intro">{t('landingCapsuleIntro',lang)}</p>
          <div className="entry">
            <button type="button" className="primary-access" onClick={() => login(name.trim() || 'Marie Dupont', false)}>{t('guestLogin',lang)}</button>
            <p className="landing-demo-hint">{t('landingDemoHint',lang)}</p>
            {import.meta.env.MODE === 'demo' ? (
              <p className="landing-preview-note" role="note">{t('landingPreviewNote',lang)}</p>
            ) : <button type="button" onClick={() => void loginWithGoogle()}>{t('googleLogin',lang)}</button>}
            <details>
              <summary>{t('yourName',lang)}</summary>
              <input autoComplete="name" maxLength={60} aria-label={t('yourName',lang)} placeholder="Marie Dupont" value={name} onChange={e => setName(e.target.value)}/>
            </details>
          </div>
        </div>
        <CapsulePreview lang={lang}/>
      </section>
      {challengeAvailable()&&<Challenge2050 lang={lang} onStart={()=>{setChallengeRequested();login(name.trim() || 'Marie Dupont',false)}}/>}
      <div className="preferences">
        {(['heritage','paper'] as const).map(id => <button key={id} aria-pressed={theme===id} onClick={() => setTheme(id)}>
          {id==='heritage' ? 'Heritage' : lang==='fr' ? 'Papier' : 'Paper'}
        </button>)}
        <GetAppButton/>
        <button type="button" className="landing-share-trigger" onClick={()=>setShareOpen(true)}><QrCode size={18} aria-hidden="true"/>{t('shareApp',lang)}</button>
      </div>
      <section className="features" aria-labelledby="landing-feature-heading">
        <h2 id="landing-feature-heading">{t('landingFeatureHeading',lang)}</h2>
        {features.map(([Icon,title,desc,premium]) => <article key={title}>
          <Icon size={24} strokeWidth={1.5}/>
          <h3>{t(title,lang)} {premium && <Crown aria-label="Premium" size={15}/>}</h3>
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
