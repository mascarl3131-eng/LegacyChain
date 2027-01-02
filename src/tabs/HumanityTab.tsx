import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, BookOpen, Check, ChevronLeft, ChevronRight, Edit2, Feather, Flag, Globe2, Heart, LockKeyhole, LockKeyholeOpen, MoreHorizontal, Search, Trash2, X } from 'lucide-react';
import './voices-v2.css';
import { useStore } from '@/lib/store';
import { t, loadLanguage } from '@/lib/i18n';
import { getDemoHumanity, demoCountryCodes } from '@/lib/data';
import { isBanned } from '@/lib/messageFilter.mjs';
import { getCountryOptions } from '@/lib/countries';
import HumanityWorldMap from '@/components/HumanityWorldMap';
import {voiceCountryLabel} from '@/lib/voiceMapCountries';
import UnlockYearPicker from '@/components/UnlockYearPicker';
import VoiceTranslation from '@/components/VoiceTranslation';
import { Challenge2050, CapsuleShareCard, CHALLENGE_YEAR, challengeAvailable, challengeRequested } from '@/components/Challenge2050';

import { takeWorldEntry } from '@/lib/worldEntry';
import { worldCopy } from '@/lib/worldCopy';

const EMOTIONS = ['hope', 'love', 'wisdom', 'peace', 'warning', 'memory'];
const AUDIENCES = ['future', 'descendants', 'humanity', 'whoever'];
const AUDIENCE_KEYS: Record<string, string> = {
  future: 'toFuture',
  descendants: 'toDescendants',
  humanity: 'toHumanity',
  whoever: 'toWhoever',
};
const PER_PAGE = 20;

type Voice = {
  id: string; display_name: string; show_profile: boolean; country: string; country_code?: string | null;
  message: string; emotion: string; audience: string; language: string; reaction_count: number; unlock_year?: number | null; created_at: string; can_edit?: boolean; can_delete?: boolean; viewer_liked?: boolean; demoTranslation?: string;
};

let fallbackVisitorId = '';
function getVisitorId() {
  try {
    const current = localStorage.getItem('legacychain-visitor-id');
    if (current) return current;
    const id = fallbackVisitorId ||= crypto.randomUUID();
    localStorage.setItem('legacychain-visitor-id', id);
    return id;
  } catch {
    return fallbackVisitorId ||= crypto.randomUUID();
  }
}

export default function HumanityTab() {
  const { lang, session, user, hEmo, setHEmo, setShowSubmitAnim, showNotif } = useStore();
  const isAdmin = session?.user.email?.toLowerCase() === 'mascarl3131@gmail.com';
  const [voices, setVoices] = useState<Voice[]>([]);
  const [total, setTotal] = useState(0);
  const [capsuleCounts, setCapsuleCounts] = useState<{sealed:number|null;opened:number|null}>({sealed:null,opened:null});
  const [openedOnly, setOpenedOnly] = useState(false);
  const [serverYear, setServerYear] = useState<number|null>(null);
  const [facetCountries, setFacetCountries] = useState<string[]>([]);
  const [facetYears, setFacetYears] = useState<number[]>([]);
  const [facetCountryCounts, setFacetCountryCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [voicesRevision, setVoicesRevision] = useState(0);
  const [sampleMode, setSampleMode] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [country, setCountry] = useState('');
  const [year, setYear] = useState('');
  const [emotion, setEmotion] = useState('');
  const [audience, setAudience] = useState('');
  const [sort, setSort] = useState('newest');
  const [viewMode, setViewMode] = useState<'all' | 'country' | 'year'>('all');
  const [page, setPage] = useState(1);
  const pendingLikes = useRef(new Set<string>());
  const composer = useRef<HTMLElement>(null);
  const explore = useRef<HTMLDivElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const jump = (element: HTMLElement | null) => {
    element?.focus({preventScroll:true});
    element?.scrollIntoView({block:'start'});
  };
  useEffect(() => {
    const frame = requestAnimationFrame(()=>{
      const target=takeWorldEntry();
      if(target) jump(target==='explore'?explore.current:composer.current);
    });
    return ()=>cancelAnimationFrame(frame);
  },[]);
  const [busyLikes, setBusyLikes] = useState<Record<string, boolean>>({});
  const [burst, setBurst] = useState<string | null>(null);
  const sampleLikes = useRef(new Set<string>());
  const [hName, setHName] = useState('');
  const [hCountryCode, setHCountryCode] = useState('');
  const [hAudience, setHAudience] = useState('future');
  const [hMsg, setHMsg] = useState('');
  const [hUnlockYr, setHUnlockYr] = useState(()=>challengeAvailable()&&challengeRequested()?String(CHALLENGE_YEAR):'');
  const [shareYear,setShareYear]=useState<number|null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [formError, setFormError] = useState('');
  const [editingVoiceId, setEditingVoiceId] = useState('');
  const [editingVoiceText, setEditingVoiceText] = useState('');
  const countryOptions = useMemo(() => getCountryOptions(lang), [lang]);
  const displayCountry = useCallback((name:string,code?:string|null) =>
    countryOptions.find(item=>code?item.code===code:item.canonicalName===name)?.name??voiceCountryLabel(name,lang,code), [countryOptions,lang]);
  const currentYear = serverYear ?? new Date().getUTCFullYear();
  const dateFormat = useMemo(()=>new Intl.DateTimeFormat(lang,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}),[lang]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialCountry = params.get('voiceCountry');
    if (initialCountry) {
      setCountry(initialCountry);
      setViewMode('country');
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    const loadVoices = async () => {
      setLoading(true);
      try {
        if (import.meta.env.MODE === 'demo') throw new Error('Sample voices only');
        const params = new URLSearchParams({
          page: String(page),
          perPage: String(PER_PAGE),
          sort,
        });
        if (openedOnly) params.set('capsules','opened');
        if (debouncedQuery) params.set('search', debouncedQuery);
        if (country) params.set('country', country);
        if (year) params.set('year', year);
        if (emotion) params.set('emotion', emotion);
        if (audience) params.set('audience', audience);
        const response = await fetch(`/api/humanity-messages?${params}`, {
          headers: session ? { Authorization: `Bearer ${session.access_token}` } : { 'x-legacychain-visitor-id': getVisitorId() },
        });
        if (!response.ok) throw new Error('Voices database unavailable');
        const data = await response.json();
        if (!active) return;
        setVoices(data.messages || []);
        setTotal(data.total || 0);
        setServerYear(Number.isInteger(data.currentYear)?data.currentYear:null);
        const validCount=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
        setCapsuleCounts({sealed:validCount(data.capsuleCounts?.sealed),opened:validCount(data.capsuleCounts?.opened)});
        setFacetCountries(data.countries || []);
        setFacetYears(data.years || []);
        setFacetCountryCounts(data.countryCounts || {});
        setSampleMode(false);
      } catch {
        if (!active) return;
        // One explicitly illustrative foreign-language voice demonstrates the toggle
        // using the exact, already translated sample strings. Real voices never use this fixture.
        const foreignLang = lang==='en'?'fr':'en';
        let foreignSample: ReturnType<typeof getDemoHumanity>[number] | undefined;
        try { await loadLanguage(foreignLang); foreignSample=getDemoHumanity(foreignLang)[0]; } catch { /* Offline language file unavailable. */ }
        if (!active) return;
        const samples = getDemoHumanity(lang).map(item => {
          const foreign=foreignSample?.id===item.id ? foreignSample : undefined;
          return {id:item.id,display_name:item.a,show_profile:false,country:item.c,country_code:demoCountryCodes[item.c],message:foreign?.text??item.text,
            emotion:item.e,audience:'future',language:foreign?foreignLang:lang,reaction_count:item.likes+Number(sampleLikes.current.has(item.id)),viewer_liked:sampleLikes.current.has(item.id),
            demoTranslation:foreign?item.text:undefined,unlock_year:null,created_at:`${item.y}-06-20T00:00:00Z`};
        });
        setVoices(samples);
        setTotal(samples.length);
        setFacetCountries([...new Set(samples.map(item => item.country))].sort());
        setFacetYears([...new Set(samples.map(item => new Date(item.created_at).getFullYear()))].sort((a, b) => b - a));
        setFacetCountryCounts(samples.reduce<Record<string, number>>((acc, item) => {
          acc[item.country] = (acc[item.country] || 0) + 1;
          return acc;
        }, {}));
        setCapsuleCounts({sealed:null,opened:null});setServerYear(null);
        setSampleMode(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadVoices();
    return () => { active = false; };
  }, [audience, country, debouncedQuery, emotion, lang, page, session, sort, year, voicesRevision, openedOnly]);

  useEffect(()=>{
    if(import.meta.env.MODE==='demo')return;
    let timer:number;
    let lastYear=new Date().getUTCFullYear();
    const refresh=()=>setVoicesRevision(v=>v+1);
    const schedule=()=>{
      const now = new Date();
      const year=now.getUTCFullYear();
      if (year!==lastYear) {lastYear=year;refresh();}
      const boundary=Date.UTC(year+1,0,1);
      timer=window.setTimeout(schedule,Math.max(1000,Math.min(86400000,boundary-now.getTime()+1000)));
    };
    const onVisibility=()=>{if(document.visibilityState==='visible')refresh();};
    schedule();document.addEventListener('visibilitychange',onVisibility);
    return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',onVisibility)};
  },[]);

  const filtered = useMemo(() => {
    if (!sampleMode) return voices;
    const result = voices.filter(item => {
      const haystack = `${item.display_name} ${item.country} ${displayCountry(item.country,item.country_code)} ${item.message}`.toLocaleLowerCase();
      return (!openedOnly || (item.unlock_year!=null&&item.unlock_year<=currentYear))
        && (!query || haystack.includes(query.toLocaleLowerCase()))
        && (!country || item.country === country)
        && (!year || new Date(item.created_at).getFullYear() === Number(year))
        && (!emotion || item.emotion === emotion)
        && (!audience || item.audience === audience);
    });
    return [...result].sort((a, b) => sort === 'popular'
      ? b.reaction_count - a.reaction_count
      : sort === 'oldest'
        ? +new Date(a.created_at) - +new Date(b.created_at)
        : +new Date(b.created_at) - +new Date(a.created_at));
  }, [audience, country, emotion, query, sampleMode, sort, voices, year, displayCountry, openedOnly, currentYear]);
  const effectiveTotal = sampleMode ? filtered.length : total;
  const pageCount = Math.max(1, Math.ceil(effectiveTotal / PER_PAGE));
  const displayed = sampleMode ? filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE) : filtered;
  useEffect(() => setPage(1), [audience, country, emotion, query, sort, year]);

  const selectCountry = (value: string) => {
    setCountry(value);
    setPage(1);
    const url = new URL(window.location.href);
    if (value) url.searchParams.set('voiceCountry', value); else url.searchParams.delete('voiceCountry');
    window.history.replaceState({}, '', url);
  };

  const selectCapsules = (opened:boolean)=>{
    setOpenedOnly(opened);setPage(1);setSort('newest');setYear('');setCountry('');setViewMode('all');setQuery('');setDebouncedQuery('');setEmotion('');setAudience('');
    const url=new URL(window.location.href);url.searchParams.delete('voiceCountry');window.history.replaceState({},'',url);
    jump(feed.current);
  };
  const selectView = (next: 'all' | 'country' | 'year') => {
    setViewMode(next);
    setPage(1);
    if (next === 'all') {
      selectCountry('');
      setYear('');
    } else if (next === 'country') {
      setYear('');
    } else {
      selectCountry('');
    }
  };

  const react = async (voice: Voice) => {
    if (pendingLikes.current.has(voice.id)) return;
    const current = Boolean(voice.viewer_liked);
    const next = !current;
    if (next) setBurst(voice.id); else setBurst(null);
    setVoices(items => items.map(item => item.id === voice.id
      ? { ...item, viewer_liked: next, reaction_count: Math.max(0, item.reaction_count + (next ? 1 : -1)) } : item));
    if (sampleMode) {
      if (next) sampleLikes.current.add(voice.id); else sampleLikes.current.delete(voice.id);
      return;
    }
    pendingLikes.current.add(voice.id);
    setBusyLikes(state => ({ ...state, [voice.id]: true }));
    try {
      const response = await fetch('/api/humanity-reactions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ messageId: voice.id, visitorId: getVisitorId(), reaction: 'love', active: next }),
      });
      if (!response.ok) throw new Error('Reaction unavailable');
      const data = await response.json();
      if (typeof data.active !== 'boolean' || !Number.isFinite(data.count)) throw new Error('Invalid reaction response');
      setVoices(items => items.map(item => item.id === voice.id ? { ...item, viewer_liked: data.active, reaction_count: data.count } : item));
    } catch {
      setBurst(null);
      setVoices(items => items.map(item => item.id === voice.id ? { ...item, viewer_liked: current, reaction_count: voice.reaction_count } : item));
      showNotif(t('voiceReactionError', lang), '#FF6B6B');
    } finally {
      pendingLikes.current.delete(voice.id);
      setBusyLikes(state => ({ ...state, [voice.id]: false }));
    }
  };
  const report = async (voice: Voice) => {
    if (sampleMode) { showNotif(t('sampleVoicesNotice', lang), '#FFB347'); return; }
    const reason = prompt(t('reportReason', lang));
    if (!reason) return;
    try {
      const response = await fetch('/api/humanity-reports', {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
        body: JSON.stringify({ messageId: voice.id, visitorId: getVisitorId(), reason }),
      });
      if (!response.ok) throw new Error('Report unavailable');
      showNotif(t('reportSent', lang), '#FFB347');
    } catch {
      showNotif(t('bugReportError', lang), '#FF6B6B');
    }
  };

  const startEditVoice = (voice: Voice) => {
    setEditingVoiceId(voice.id);
    setEditingVoiceText(voice.message);
  };

  const cancelEditVoice = () => {
    setEditingVoiceId('');
    setEditingVoiceText('');
  };

  const saveVoiceEdit = async (voice: Voice) => {
    const text = editingVoiceText.trim();
    if (!session?.access_token || !text) return;
    const response = await fetch('/api/humanity-messages', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ messageId: voice.id, message: text }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return showNotif(data.error || t('publishError', lang), '#FF6B6B');
    setVoices(items => items.map(item => item.id === voice.id ? { ...item, ...data.message } : item));
    cancelEditVoice();
    showNotif(t('voiceUpdated', lang), '#00FFD1');
  };

  const deleteVoice = async (voice: Voice) => {
    if (!session?.access_token || !window.confirm(t('confirmDeleteVoice', lang))) return;
    const response = await fetch('/api/humanity-messages', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ messageId: voice.id }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return showNotif(data.error || t('publishError', lang), '#FF6B6B');
    setVoices(items => items.filter(item => item.id !== voice.id));
    setTotal(value => Math.max(0, value - 1));
    setVoicesRevision(value=>value+1);
    showNotif(t('voiceDeleted', lang), '#FFB347');
  };

  const submit = async () => {
    const text = hMsg.trim();
    const selectedCountry = countryOptions.find(item => item.code === hCountryCode);
    setFormError('');
    if (!text || !selectedCountry) return setFormError(t('completeRequired', lang));
    if (isBanned(text)) return setFormError(t('modBanned', lang));
    const response = await fetch('/api/humanity-messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({
        message: text, country: selectedCountry.canonicalName, countryCode: selectedCountry.code,
        emotion: hEmo, audience: hAudience, visibility: 'public', language: lang,
        displayName: hName.trim(), showProfile, unlockYear: hUnlockYr || null,
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) return setFormError(data.error || t('publishError', lang));

    const confirmedYear = Number(data.message?.unlock_year);
    setShareYear(Number.isInteger(confirmedYear)&&confirmedYear>currentYear&&confirmedYear===Number(hUnlockYr)?confirmedYear:null);
    setShowSubmitAnim(true);
    const visibleNow = !hUnlockYr || Number(hUnlockYr) <= currentYear;
    setHMsg(''); setHName(''); setHCountryCode(''); setHUnlockYr(''); setFormError('');
    const ownerCanEdit = Boolean(session);
    if (visibleNow || ownerCanEdit) {
      setVoices(items => [{ ...data.message, can_edit: ownerCanEdit, can_delete: isAdmin }, ...items].slice(0, PER_PAGE));
      setTotal(value => value + 1);
    }
    setVoicesRevision(value=>value+1);
    showNotif(t('voiceSealed', lang), '#00FFD1');
  };

  return (
    <div className="humanity-workspace">
      <header className="humanity-heading">
        <h1 className="font-display">{t('hvTitle', lang)}</h1>
        <p>{t('hvSub', lang)}</p>
        <div className="voice-overview">
          <button type="button" className="voice-read-link" onClick={()=>jump(feed.current)}>
            <BookOpen size={17} aria-hidden="true"/>{t('read',lang)}<ArrowDown size={15} aria-hidden="true"/>
          </button>
        </div>
        {!sampleMode && <div className="humanity-capsule-overview">
          <div className="humanity-capsule-count" aria-label={t('sealedCapsulesCount',lang)}><LockKeyhole size={18} aria-hidden="true"/><strong>{capsuleCounts.sealed===null?'—':new Intl.NumberFormat(lang).format(capsuleCounts.sealed)}</strong><span>{t('sealedCapsulesCount',lang)}</span></div>
          <button type="button" className="humanity-capsule-count opened" aria-pressed={openedOnly} onClick={()=>selectCapsules(!openedOnly)}><LockKeyholeOpen size={18} aria-hidden="true"/><strong>{capsuleCounts.opened===null?'—':new Intl.NumberFormat(lang).format(capsuleCounts.opened)}</strong><span>{t('openedCapsulesCount',lang)}</span><ArrowDown size={14} aria-hidden="true"/></button>
        </div>}
      </header>
      {challengeAvailable(currentYear)&&<Challenge2050 lang={lang} disabled={sampleMode} onStart={()=>{setHUnlockYr(String(CHALLENGE_YEAR));jump(composer.current)}}/>}
      {sampleMode && <p className="voice-sample">{t('sampleVoicesNotice', lang)}</p>}

      <div className="humanity-columns">
      <section className="glass-card humanity-compose" ref={composer} tabIndex={-1} aria-label={t('leaveVoice',lang)}>
        <h2 className="humanity-compose-title"><Feather aria-hidden="true" size={21}/>{t('leaveVoice', lang)}</h2>
        <div className="voice-public-note">
          <Globe2 size={17} aria-hidden="true" style={{ flexShrink: 0 }}/>
          <span id="voice-visibility" role="status" aria-atomic="true">
            {lang === 'fr' ? 'Message public dans le monde entier' : t('publicVoice', lang)}
            {Number(hUnlockYr) > currentYear && (
              <strong style={{ display: 'block' }}>
                {lang === 'fr' ? 'Ouverture le' : t('capsuleOpensOn', lang)}{' '}
                <time dateTime={`${hUnlockYr}-01-01T00:00:00Z`}>
                  {dateFormat.format(new Date(Date.UTC(Number(hUnlockYr), 0, 1)))} (UTC)
                </time>
              </strong>
            )}
            {(lang === 'fr' || lang === 'en') && (
              <span style={{ display: 'block', color: 'var(--text-muted)' }}>
                {lang === 'fr' ? 'Personne ne recevra ce message en privé.' : 'This message won’t be sent to anyone privately.'}
              </span>
            )}
          </span>
        </div>
        <select aria-label={t('selectCountry',lang)} className="form-select" value={hCountryCode} onChange={event => setHCountryCode(event.target.value)} style={{ marginBottom: '.55rem' }}>
          <option value="">{t('selectCountry', lang)}</option>
          {countryOptions.map(item => <option key={item.code} value={item.code}>{item.name}</option>)}
        </select>
        <input aria-label={t('yourName',lang)} className="form-input" value={hName} onChange={event => setHName(event.target.value)} placeholder={`${t('yourName', lang)} (${t('optional', lang)})`} style={{ marginBottom: '.55rem' }} />
        <select aria-label={t('allAudiences',lang)} className="form-select" value={hAudience} onChange={event => setHAudience(event.target.value)} style={{ marginBottom: '.55rem' }}>{AUDIENCES.map(item => <option key={item} value={item}>{t(AUDIENCE_KEYS[item], lang)}</option>)}</select>
        <textarea aria-label={t('yourMsg',lang)} aria-describedby="voice-visibility" className="form-textarea" value={hMsg} onChange={event => setHMsg(event.target.value)} maxLength={500} placeholder={t('yourMsg', lang)} />
        <div className="humanity-counter">{hMsg.length}/500</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem', margin: '.55rem 0' }}>{EMOTIONS.map(item => <button key={item} aria-pressed={item === hEmo} className={`emo-btn sel-${item === hEmo ? item : ''}`} onClick={() => setHEmo(item)}>{t(`e${item[0].toUpperCase()}${item.slice(1)}`, lang)}</button>)}</div>
        <div style={{ marginBottom: '.55rem' }}>
          <label style={{ display: 'block', fontSize: '.8rem', color: 'var(--text-muted)', letterSpacing: '.05em', marginBottom: '.32rem' }}>
            {t('unlockYr', lang)} <span>({t('optional', lang)})</span>
          </label>
          <UnlockYearPicker lang={lang} value={hUnlockYr} onChange={setHUnlockYr} />
        </div>
        <div className="glass-card" style={{ padding: '.65rem .75rem', marginBottom: '.55rem', borderColor: 'rgba(0,255,209,.16)', background: 'rgba(0,255,209,.04)' }}>
          <div style={{ color: 'var(--text-muted)', fontSize: '.83rem', lineHeight: 1.55 }}>{t('featureHumanityDesc', lang)}</div>
        </div>
        {session && <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', color: 'var(--text-muted)', fontSize: '.82rem', marginBottom: '.6rem' }}><input type="checkbox" checked={showProfile} onChange={event => setShowProfile(event.target.checked)} /> {t('showPublicProfile', lang)} ({user?.first})</label>}
        {!session && !sampleMode && <p style={{fontSize:'.875rem',lineHeight:1.45,marginBottom:'.6rem'}}>{worldCopy[lang].safety}</p>}
        {formError && <div role="alert" style={{ color: 'var(--danger)', fontSize: '.85rem', marginBottom: '.5rem' }}>{formError}</div>}
        <button className="btn-primary" aria-describedby="voice-visibility" onClick={() => void submit()} disabled={sampleMode}>
          {sampleMode ? t('databaseSetupRequired', lang) : t('sealVoice', lang)}
          {!sampleMode && Number(hUnlockYr) > currentYear && <span aria-hidden="true"> · {hUnlockYr}</span>}
        </button>
        <div style={{ color: 'var(--text-muted)', textAlign: 'center', fontSize: '.75rem', marginTop: '.45rem' }}>{t('aiReview', lang)}</div>
        {shareYear!==null&&<CapsuleShareCard lang={lang} year={shareYear} onClose={()=>setShareYear(null)}/>}
      </section>

      <div className="humanity-explore" ref={explore} tabIndex={-1}>
      <HumanityWorldMap counts={facetCountryCounts} selectedCountry={country} lang={lang} sampleMode={sampleMode}
        onSelect={value => { setViewMode(value ? 'country' : 'all'); setYear(''); selectCountry(value); }} />

      <div className="glass-card" style={{ marginTop: '.75rem', padding: '.8rem' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: '.35rem', marginBottom: '.65rem' }}>
          {([
            ['all', 'viewAllVoices'],
            ['country', 'viewByCountry'],
            ['year', 'viewByYear'],
          ] as const).map(([mode, label]) => (
            <button key={mode} aria-pressed={viewMode===mode} className="btn-sec" onClick={() => selectView(mode)} style={{
              borderColor: viewMode === mode ? '#00FFD1' : undefined,
              color: viewMode === mode ? '#00FFD1' : undefined,
              background: viewMode === mode ? 'rgba(0,255,209,.06)' : undefined,
            }}>{t(label, lang)}</button>
          ))}
        </div>
        {viewMode === 'country' && (
          <div style={{ display: 'flex', gap: '.35rem', overflowX: 'auto', paddingBottom: '.5rem', marginBottom: '.3rem' }}>
            {facetCountries.map(item => <button key={item} className="btn-sec" onClick={() => selectCountry(item)} style={{ whiteSpace: 'nowrap', borderColor: country === item ? '#FFB347' : undefined, color: country === item ? '#FFB347' : undefined }}>{displayCountry(item)} · {facetCountryCounts[item] || 0}</button>)}
          </div>
        )}
        {viewMode === 'year' && (
          <div style={{ display: 'flex', gap: '.35rem', overflowX: 'auto', paddingBottom: '.5rem', marginBottom: '.3rem' }}>
            {facetYears.map(item => <button key={item} className="btn-sec" onClick={() => { setYear(String(item)); setPage(1); }} style={{ whiteSpace: 'nowrap', borderColor: year === String(item) ? '#FFB347' : undefined, color: year === String(item) ? '#FFB347' : undefined }}>{item}</button>)}
          </div>
        )}
        <div style={{ position: 'relative', marginBottom: '.45rem' }}><Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'rgba(239,246,255,.3)' }} /><input aria-label={t('searchVoices',lang)} className="form-input" value={query} onChange={event => setQuery(event.target.value)} placeholder={t('searchVoices', lang)} style={{ paddingLeft: 32 }} /></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '.4rem' }}>
          <select aria-label={t('allCountries', lang)} className="form-select" value={country} onChange={event => { setViewMode(event.target.value ? 'country' : viewMode); selectCountry(event.target.value); }}><option value="">{t('allCountries', lang)}</option>{facetCountries.map(item => <option key={item} value={item}>{displayCountry(item)}</option>)}</select>
          <select aria-label={t('allYears',lang)} className="form-select" value={year} onChange={event => { setViewMode(event.target.value ? 'year' : viewMode); setYear(event.target.value); setPage(1); }}><option value="">{t('allYears', lang)}</option>{facetYears.map(item => <option key={item}>{item}</option>)}</select>
          <select aria-label={t('allEmotions',lang)} className="form-select" value={emotion} onChange={event => setEmotion(event.target.value)}><option value="">{t('allEmotions', lang)}</option>{EMOTIONS.map(item => <option key={item} value={item}>{t(`e${item[0].toUpperCase()}${item.slice(1)}`, lang)}</option>)}</select>
          <select aria-label={t('allAudiences',lang)} className="form-select" value={audience} onChange={event => setAudience(event.target.value)}><option value="">{t('allAudiences', lang)}</option>{AUDIENCES.map(item => <option key={item} value={item}>{t(AUDIENCE_KEYS[item], lang)}</option>)}</select>
          <select aria-label={t('sortVoices',lang)} className="form-select" value={sort} onChange={event => setSort(event.target.value)} style={{ gridColumn: '1 / -1' }}><option value="newest">{t('newestFirst', lang)}</option><option value="oldest">{t('oldestFirst', lang)}</option><option value="popular">{t('mostSupported', lang)}</option></select>
        </div>
      </div>

      <div className="voice-feed" ref={feed} tabIndex={-1} role="region" aria-label={t('navHumanity',lang)}>
        <button type="button" className="voice-write-link" onClick={()=>jump(composer.current)}><Feather size={16} aria-hidden="true"/>{t('leaveVoice',lang)}</button>
        {sampleMode && <p className="voice-sample">{t('sampleVoicesNotice',lang)}</p>}
        {openedOnly&&<div className="opened-capsule-filter"><strong>{t('openedCapsulesCount',lang)}</strong><button type="button" className="btn-sec" onClick={()=>selectCapsules(false)}>{t('viewAllVoices',lang)}</button></div>}
        {openedOnly&&!loading&&displayed.length===0&&<p className="voice-sample">{t('noOpenedCapsules',lang)}</p>}
        {loading ? <div className="glass-card" style={{ textAlign: 'center' }}>{t('loadingVoices', lang)}</div> : displayed.map(voice => {
          const capsuleState=voice.unlock_year!=null?(voice.unlock_year<=currentYear?'opened':'sealed'):'none';
          const opening=voice.unlock_year!=null?dateFormat.format(new Date(Date.UTC(voice.unlock_year,0,1))):null;
          const posted=dateFormat.format(new Date(voice.created_at));
          const activeReaction = Boolean(voice.viewer_liked);
          const canDeleteVoice = Boolean(voice.can_delete || isAdmin);
          return (
            <article key={voice.id} className="glass-card voice-card" data-capsule-state={capsuleState}>
              <header className="voice-card-header">
                <div className="voice-card-identity">
                  <div className="voice-author">{voice.show_profile ? voice.display_name : displayCountry(voice.country,voice.country_code)}</div>
                  <div className="voice-meta">{capsuleState==='none'&&<>{posted} · </>}{t(AUDIENCE_KEYS[voice.audience] || 'toFuture', lang)}</div>
                </div>
                <span className="voice-emotion">{t(`e${voice.emotion[0].toUpperCase()}${voice.emotion.slice(1)}`, lang)}</span>
                {(voice.can_edit || canDeleteVoice) && editingVoiceId !== voice.id && (
                  <details className="voice-management">
                    <summary aria-label={t('settings', lang)}><MoreHorizontal size={20} aria-hidden="true" /></summary>
                    <div className="voice-management-panel">
                      {voice.can_edit && <button type="button" className="btn-sec" onClick={() => startEditVoice(voice)}><Edit2 size={16} /> {t('editVoice', lang)}</button>}
                      {canDeleteVoice && <button type="button" className="btn-sec" onClick={() => void deleteVoice(voice)}><Trash2 size={16} /> {t('deleteRecording', lang)}</button>}
                    </div>
                  </details>
                )}
              </header>
              {opening&&<div className="voice-capsule-dates" data-state={capsuleState}>
                <div className="voice-capsule-label">{capsuleState==='opened'?<LockKeyholeOpen size={19} aria-hidden="true"/>:<LockKeyhole size={19} aria-hidden="true"/>}<strong>{t(capsuleState==='opened'?'voiceCapsuleOpened':'voiceCapsuleSealed',lang)}</strong>{capsuleState==='sealed'&&<small>{t('capsulePreview',lang)}</small>}</div>
                <dl><div><dt>{t('capsulePostedOn',lang)}</dt><dd>{posted}</dd></div><div><dt>{t(capsuleState==='opened'?'capsuleOpenedOn':'capsuleOpensOn',lang)}</dt><dd>{opening}</dd></div></dl>
              </div>}
              {editingVoiceId === voice.id ? (
                <div style={{ margin: '.65rem 0' }}>
                  <textarea className="form-textarea" value={editingVoiceText} onChange={event => setEditingVoiceText(event.target.value)} maxLength={500} />
                  <div style={{ textAlign: 'right', color: 'rgba(239,246,255,.25)', fontSize: '.52rem' }}>{editingVoiceText.length}/500</div>
                  <div style={{ display: 'flex', gap: '.35rem', marginTop: '.45rem' }}>
                    <button className="btn-primary" onClick={() => void saveVoiceEdit(voice)} style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.3rem' }}><Check size={13} /> {t('saveVoice', lang)}</button>
                    <button className="btn-sec" onClick={cancelEditVoice} style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.3rem' }}><X size={13} /> {t('cancelEdit', lang)}</button>
                  </div>
                </div>
              ) : (
                <VoiceTranslation key={JSON.stringify([voice.id,voice.message,voice.language,lang,sampleMode])} text={voice.message} source={voice.language} lang={lang} demoTranslation={sampleMode?(voice.demoTranslation??voice.message):undefined} />
              )}
              <div className="voice-actions">
                <button type="button" className="voice-like" aria-pressed={activeReaction}
                  aria-disabled={Boolean(busyLikes[voice.id])} data-burst={burst === voice.id && activeReaction}
                  onClick={() => void react(voice)}>
                  <span className="voice-heart" aria-hidden="true" onAnimationEnd={() => setBurst(current => current === voice.id ? null : current)}>
                    <Heart size={22} strokeWidth={1.8} fill={activeReaction ? 'currentColor' : 'none'} />
                  </span>
                  <span>{t('likeVoice', lang)}</span>
                  <span className="voice-like-count" aria-live="polite">{new Intl.NumberFormat(lang).format(voice.reaction_count)}</span>
                </button>
                <button type="button" className="voice-report" onClick={() => void report(voice)} aria-label={t('reportVoice', lang)}>
                  <Flag size={18} strokeWidth={1.7} aria-hidden="true" /><span>{t('reportVoice', lang)}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '.55rem', margin: '1rem 0' }}>
        <button aria-label={t('previousPage',lang)} className="btn-sec" disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronLeft size={14} /></button>
        <span style={{ color: 'rgba(239,246,255,.45)', fontSize: '.6rem' }}>{page} / {pageCount}</span>
        <button aria-label={t('nextPage',lang)} className="btn-sec" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}><ChevronRight size={14} /></button>
      </div>

      </div>
      </div>
    </div>
  );
}
