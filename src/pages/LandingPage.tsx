import { useRef, useState } from 'react';
import { Orbit, ArrowRight, Feather, Compass, UserRound, ChevronDown, BookOpen, Crown, Dna, Globe2, Hourglass, LockKeyhole, LockKeyholeOpen, Mail, Mic, Palette, TreePine, Trophy, QrCode, Route, Images, UsersRound } from 'lucide-react';
import { useStore } from '@/lib/store';
import { LANGS, t, type LangCode } from '@/lib/i18n';
import GetAppButton from '@/components/GetAppButton';
import ShareAppDialog from '@/components/ShareAppDialog';
import { challengeAvailable, setChallengeRequested } from '@/components/Challenge2050';
import './landing.css';
import './world.css';
import earth from '@/assets/earth.jpg';
import { worldCopy } from '@/lib/worldCopy';
import { requestWorldEntry } from '@/lib/worldEntry';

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
  const year = new Date().getUTCFullYear() + 10;
  return <section className="capsule-preview" data-sealed={sealed} aria-label={t('landingSampleLabel', lang)}>
    <div className="capsule-preview-top"><span>{t('landingSampleLabel',lang)}</span><Hourglass size={18} aria-hidden="true"/></div>
    <div className="capsule-object" aria-hidden="true">
      <div className="capsule-envelope"><span className="envelope-flap"/><span className="envelope-seal">{sealed ? <LockKeyhole size={25} strokeWidth={1.8}/> : <LockKeyholeOpen size={25} strokeWidth={1.8}/>}</span></div>
    </div>
    <div className="capsule-date"><small>{t('unlockYr',lang)}</small><strong>{year}</strong></div>
    <p className="capsule-example-message" aria-live="polite">{!sealed && lang==='fr' ? 'Tu avais six ans. Pour la première fois, tu as lâché ma main et traversé la piscine tout seul.' : !sealed && lang==='en' ? 'You were six. For the first time, you let go of my hand and swam across the pool on your own.' : t(sealed ? 'landingSampleSealed' : 'landingSampleMessage',lang)}</p>
    <button type="button" onClick={()=>setSealed(value=>!value)}>{sealed ? <Mail size={17} aria-hidden="true"/> : <LockKeyhole size={17} aria-hidden="true"/>}{t(sealed?'landingSampleReset':'landingSampleSeal',lang)}</button>
    <p className="capsule-sample-note">{t('landingSampleNotice',lang)}</p>
  </section>;
}

export default function LandingPage() {
  const { login, loginWithGoogle, lang, setLang, theme, setTheme, setPage, setTab, showNotif } = useStore();
  const [shareOpen,setShareOpen]=useState(false);
  const family = useRef<HTMLElement>(null);
  const info = useRef<HTMLDetailsElement>(null);
  const copy = worldCopy[lang];
  const demo = import.meta.env.MODE === 'demo';
  const connect = () => demo ? showNotif(t('landingPreviewNote',lang),'#edca87') : void loginWithGoogle();
  const enter = (target:'write'|'explore'|'challenge'|'family') => {
    if (target==='challenge') setChallengeRequested();
    else {
      const url = new URL(location.href);
      if(url.searchParams.has('challenge')){
        url.searchParams.delete('challenge');
        history.replaceState(history.state,'',url);
      }
    }
    if (target!=='family') requestWorldEntry(target==='explore'?'explore':'write');
    login(target==='family'?'Marie Dupont':copy.guest,false);
    setTab(target==='family'?'chain':'humanity');
    setPage('app');
  };
  function reveal(section: HTMLElement|null) {
    if(!section) return;
    if(section instanceof HTMLDetailsElement) section.open=true;
    section.focus({preventScroll:true});
    section.scrollIntoView({block:'start'});
  }
  return <main className="landing-page world-home" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <div className="folio">
      <header className="world-header">
        <strong><Orbit aria-hidden="true" size={32} strokeWidth={1.45}/>LegacyChain</strong>
        <nav aria-label="LegacyChain">
          <button type="button" className="world-about" onClick={()=>reveal(info.current)}>{copy.how}</button>
          <button type="button" className="world-private" aria-label={copy.family} title={copy.family} onClick={()=>reveal(family.current)}><LockKeyhole size={15} aria-hidden="true"/><UsersRound className="mobile-family" size={20} aria-hidden="true"/><span>{copy.family}</span></button>
        </nav>
        <label className="world-language"><Globe2 size={16} aria-hidden="true"/><span>{lang.toUpperCase()}</span><ChevronDown size={14} aria-hidden="true"/>
          <select className="language-select" aria-label={t('languageLabel',lang)} value={lang} onChange={e => setLang(e.target.value as LangCode)}>
            {Object.values(LANGS).map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <button type="button" className="world-login" onClick={connect} aria-label={t('googleLogin',lang)} title={t('googleLogin',lang)}><UserRound size={17} aria-hidden="true"/><span>{copy.signin}</span></button>
      </header>
      <section className="world-hero" aria-labelledby="world-title">
        <img src={earth} alt="" fetchPriority="high" className="world-earth" width="1536" height="1024"/>
        <div className="world-text">
          <div className="world-kicker">{copy.kicker}</div>
          <h1 id="world-title">{copy.headline} <em>{copy.accent}</em></h1>
          <p>{copy.intro}</p>
          <div className="world-actions">
            <button type="button" className="primary-access" onClick={()=>enter('write')}><Feather size={19}/>{copy.write}</button>
            <button type="button" onClick={()=>enter('explore')}><Compass size={20}/>{copy.explore}</button>
          </div>
          <small><Globe2 size={14} aria-hidden="true"/>{copy.publicNote}</small>
        </div>
      </section>
      {challengeAvailable()&&<section className="world-challenge" aria-label={copy.year}>
        <div className="world-number" aria-hidden="true">2050</div>
        <div><div className="world-kicker">{copy.year}</div><h2>{copy.question}</h2><p>{copy.date} (UTC)</p></div>
        <button type="button" onClick={()=>enter('challenge')}>{copy.start}<ArrowRight size={18}/></button>
      </section>}
      <section className="world-family" ref={family} tabIndex={-1}>
        <div><div className="world-kicker"><LockKeyhole size={15}/>{copy.privateNote}</div>
          <h2>{copy.family}</h2><p>{copy.familyIntro}</p>
          <div className="family-links">
            <button type="button" onClick={connect}>{t('googleLogin',lang)}</button>
            <div><button type="button" onClick={()=>enter('family')}>{copy.demo}<ArrowRight size={16}/></button><small>{copy.familyNote}</small></div>
          </div>

        </div>
        <details className="world-example"><summary>{copy.example}</summary><CapsulePreview lang={lang}/></details>
      </section>
      <details ref={info} tabIndex={-1} className="world-details">
        <summary>{copy.how}</summary>
        <h2>{copy.outside}</h2><p>{copy.answer}</p><p>{copy.safety}</p>
        <section className="features" aria-labelledby="landing-feature-heading">
          <h2 id="landing-feature-heading">{t('landingFeatureHeading',lang)}</h2>
          {features.map(([Icon,title,desc,premium]) => <article key={title}>
            <Icon size={24} strokeWidth={1.5}/><h3>{t(title,lang)} {premium && <Crown aria-label="Premium" size={15}/>}</h3>
            <p>{t(desc,lang)}</p></article>)}
        </section>
        <aside><Crown/><h2>{t('premiumLandingTitle',lang)}</h2><p>{t('premiumLandingDesc',lang)}</p><strong>{t('premiumNote',lang)}</strong></aside>
        <p>{t('sealedVisibilityNote',lang)}</p>
      </details>
      <div className="preferences">
        {(['heritage','paper'] as const).map(id => <button key={id} aria-pressed={theme===id} onClick={() => setTheme(id)}>
          {id==='heritage' ? 'Heritage' : lang==='fr' ? 'Papier' : 'Paper'}
        </button>)}
        <GetAppButton/>
        <button type="button" className="landing-share-trigger" onClick={()=>setShareOpen(true)}><QrCode size={18} aria-hidden="true"/>{t('shareApp',lang)}</button>
      </div>
      <footer>{['privacy','terms','cookies','data-deletion','refund'].map((slug,i) =>
        <a key={slug} href={`/legal/${slug}.html`}>{t(['privacyPolicy','termsPolicy','cookiesPolicy','dataDeletionPolicy','refundPolicy'][i],lang)}</a>)}
        <a href="/support.html">{t('supportLabel',lang)}</a></footer>
    </div>
    {shareOpen && <ShareAppDialog lang={lang} onClose={()=>setShareOpen(false)} returnFocusSelector='.landing-share-trigger'/>}
  </main>;
}
