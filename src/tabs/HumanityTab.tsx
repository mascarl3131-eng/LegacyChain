import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Edit2, ExternalLink, Flag, HandHeart, Heart, Languages, Search, Share2, Sparkles, Trash2, X } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';
import { BANNED_WORDS, getDemoHumanity, demoCountryCodes } from '@/lib/data';
import { FLAGS } from '@/lib/geoData';
import { countryFlag, getCountryOptions } from '@/lib/countries';
import HumanityWorldMap from '@/components/HumanityWorldMap';
import UnlockYearPicker from '@/components/UnlockYearPicker';

const EMOTIONS = ['hope', 'love', 'wisdom', 'peace', 'warning', 'memory'];
const AUDIENCES = ['future', 'descendants', 'humanity', 'whoever'];
const AUDIENCE_KEYS: Record<string, string> = {
  future: 'toFuture',
  descendants: 'toDescendants',
  humanity: 'toHumanity',
  whoever: 'toWhoever',
};
const PER_PAGE = 20;
const EMO_GLOW: Record<string, string> = { hope: '#00FFD1', love: '#FF6B9D', wisdom: '#C084FC', memory: '#FFB347', warning: '#FF2D55', peace: '#7DD3FC' };

type Voice = {
  id: string; display_name: string; show_profile: boolean; country: string; country_code?: string | null;
  message: string; emotion: string; audience: string; language: string; reaction_count: number; unlock_year?: number | null; created_at: string; can_edit?: boolean; can_delete?: boolean;
};

function getVisitorId() {
  const current = localStorage.getItem('legacychain-visitor-id');
  if (current) return current;
  const id = crypto.randomUUID();
  try { localStorage.setItem('legacychain-visitor-id', id); }
  catch { return id; }
  return id;
}

export default function HumanityTab() {
  const { lang, session, user, hEmo, setHEmo, setShowSubmitAnim, showNotif } = useStore();
  const isAdmin = session?.user.email?.toLowerCase() === 'mascarl3131@gmail.com';
  const [voices, setVoices] = useState<Voice[]>([]);
  const [total, setTotal] = useState(0);
  const [facetCountries, setFacetCountries] = useState<string[]>([]);
  const [facetYears, setFacetYears] = useState<number[]>([]);
  const [facetCountryCounts, setFacetCountryCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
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
  const [liked, setLiked] = useState<Record<string, string>>({});
  const [hName, setHName] = useState('');
  const [hCountryCode, setHCountryCode] = useState('');
  const [hAudience, setHAudience] = useState('future');
  const [hMsg, setHMsg] = useState('');
  const [hUnlockYr, setHUnlockYr] = useState('');
  const [showProfile, setShowProfile] = useState(false);
  const [formError, setFormError] = useState('');
  const [editingVoiceId, setEditingVoiceId] = useState('');
  const [editingVoiceText, setEditingVoiceText] = useState('');
  const countryOptions = useMemo(() => getCountryOptions(lang), [lang]);
  const displayCountry = (name:string,code?:string|null) => countryOptions.find(item=>code?item.code===code:item.canonicalName===name)?.name??name;
  const currentYear = new Date().getFullYear();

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
        if (debouncedQuery) params.set('search', debouncedQuery);
        if (country) params.set('country', country);
        if (year) params.set('year', year);
        if (emotion) params.set('emotion', emotion);
        if (audience) params.set('audience', audience);
        const response = await fetch(`/api/humanity-messages?${params}`, {
          headers: session ? { Authorization: `Bearer ${session.access_token}` } : {},
        });
        if (!response.ok) throw new Error('Voices database unavailable');
        const data = await response.json();
        if (!active) return;
        setVoices(data.messages || []);
        setTotal(data.total || 0);
        setFacetCountries(data.countries || []);
        setFacetYears(data.years || []);
        setFacetCountryCounts(data.countryCounts || {});
        setSampleMode(false);
      } catch {
        if (!active) return;
        const samples = getDemoHumanity(lang).map(item => ({
          id: item.id, display_name: item.a, show_profile: false, country: item.c, country_code: demoCountryCodes[item.c], message: item.text,
          emotion: item.e, audience: 'future', language: lang, reaction_count: item.likes,
          unlock_year: null,
          created_at: `${item.y}-06-20T00:00:00Z`,
        }));
        setVoices(samples);
        setTotal(samples.length);
        setFacetCountries([...new Set(samples.map(item => item.country))].sort());
        setFacetYears([...new Set(samples.map(item => new Date(item.created_at).getFullYear()))].sort((a, b) => b - a));
        setFacetCountryCounts(samples.reduce<Record<string, number>>((acc, item) => {
          acc[item.country] = (acc[item.country] || 0) + 1;
          return acc;
        }, {}));
        setSampleMode(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadVoices();
    return () => { active = false; };
  }, [audience, country, debouncedQuery, emotion, lang, page, session, sort, year]);

  const filtered = useMemo(() => {
    if (!sampleMode) return voices;
    const result = voices.filter(item => {
      const haystack = `${item.display_name} ${item.country} ${displayCountry(item.country,item.country_code)} ${item.message}`.toLocaleLowerCase();
      return (!query || haystack.includes(query.toLocaleLowerCase()))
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
  }, [audience, country, emotion, query, sampleMode, sort, voices, year, lang]);
  const effectiveTotal = sampleMode ? filtered.length : total;
  const pageCount = Math.max(1, Math.ceil(effectiveTotal / PER_PAGE));
  const displayed = sampleMode ? filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE) : filtered;
  const featured = filtered[0];
  useEffect(() => setPage(1), [audience, country, emotion, query, sort, year]);

  const selectCountry = (value: string) => {
    setCountry(value);
    setPage(1);
    const url = new URL(window.location.href);
    if (value) url.searchParams.set('voiceCountry', value); else url.searchParams.delete('voiceCountry');
    window.history.replaceState({}, '', url);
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

  const react = async (voice: Voice, reaction: string) => {
    const current = liked[voice.id];
    const nextReaction = current === reaction ? '' : reaction;
    setLiked(state => ({ ...state, [voice.id]: nextReaction }));
    setVoices(items => items.map(item => {
      if (item.id !== voice.id) return item;
      const delta = current && nextReaction ? 0 : nextReaction ? 1 : -1;
      return { ...item, reaction_count: Math.max(0, item.reaction_count + delta) };
    }));
    if (sampleMode) return;
    const visitorId = getVisitorId();
    const response = await fetch('/api/humanity-reactions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ messageId: voice.id, visitorId, reaction }),
    });
    if (response.ok) {
      const data = await response.json();
      setVoices(items => items.map(item => item.id === voice.id ? { ...item, reaction_count: data.count } : item));
    }
  };

  const share = async (voice: Voice) => {
    const url = new URL(window.location.href);
    url.searchParams.set('voice', voice.id);
    const shareData = { title: 'LegacyChain · Voices of Humanity', text: voice.message, url: url.toString() };
    try {
      if (navigator.share) await navigator.share(shareData);
      else {
        await navigator.clipboard.writeText(url.toString());
        showNotif(t('linkCopied', lang), '#00FFD1');
      }
    } catch {
      // Closing the native share sheet is not an application error.
    }
  };

  const report = async (voice: Voice) => {
    if (sampleMode) return;
    const reason = prompt(t('reportReason', lang));
    if (!reason) return;
    const response = await fetch('/api/humanity-reports', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}) },
      body: JSON.stringify({ messageId: voice.id, visitorId: getVisitorId(), reason }),
    });
    if (response.ok) showNotif(t('reportSent', lang), '#FFB347');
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
    showNotif(t('voiceDeleted', lang), '#FFB347');
  };

  const submit = async () => {
    const text = hMsg.trim();
    const selectedCountry = countryOptions.find(item => item.code === hCountryCode);
    setFormError('');
    if (!text || !selectedCountry) return setFormError(t('completeRequired', lang));
    if (BANNED_WORDS.some(word => text.toLowerCase().includes(word))) return setFormError(t('modBanned', lang));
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

    setShowSubmitAnim(true);
    const visibleNow = !hUnlockYr || Number(hUnlockYr) <= currentYear;
    setHMsg(''); setHName(''); setHCountryCode(''); setHUnlockYr(''); setFormError('');
    const ownerCanEdit = Boolean(session);
    if (visibleNow || ownerCanEdit) {
      setVoices(items => [{ ...data.message, can_edit: ownerCanEdit, can_delete: isAdmin }, ...items].slice(0, PER_PAGE));
      setTotal(value => value + 1);
    }
    showNotif(t('voiceSealed', lang), '#00FFD1');
  };

  return (
    <div className="humanity-workspace">
      <header className="humanity-heading">
        <h1 className="font-display">{t('hvTitle', lang)}</h1>
        <p>{t('hvSub', lang)}</p>
        <div className="humanity-stats"><strong>{total}</strong> {t('recentVoices', lang)} · <strong style={{ color: 'var(--teal)' }}>{facetCountries.length}</strong> {t('countries', lang)}</div>
        {sampleMode && <div style={{ color: 'var(--amber)', fontSize: '.52rem', marginTop: '.45rem' }}>{t('sampleVoicesNotice', lang)}</div>}
      </header>

      <div className="humanity-columns">
      <section className="glass-card humanity-compose" aria-label={t('leaveVoice',lang)}>
        <h2 className="humanity-compose-title">{t('leaveVoice', lang)}</h2>
        <select aria-label={t('selectCountry',lang)} className="form-select" value={hCountryCode} onChange={event => setHCountryCode(event.target.value)} style={{ marginBottom: '.55rem' }}>
          <option value="">{t('selectCountry', lang)}</option>
          {countryOptions.map(item => <option key={item.code} value={item.code}>{item.flag} {item.name}</option>)}
        </select>
        <input aria-label={t('yourName',lang)} className="form-input" value={hName} onChange={event => setHName(event.target.value)} placeholder={`${t('yourName', lang)} (${t('optional', lang)})`} style={{ marginBottom: '.55rem' }} />
        <select aria-label={t('allAudiences',lang)} className="form-select" value={hAudience} onChange={event => setHAudience(event.target.value)} style={{ marginBottom: '.55rem' }}>{AUDIENCES.map(item => <option key={item} value={item}>{t(AUDIENCE_KEYS[item], lang)}</option>)}</select>
        <textarea aria-label={t('yourMsg',lang)} className="form-textarea" value={hMsg} onChange={event => setHMsg(event.target.value)} maxLength={500} placeholder={t('yourMsg', lang)} />
        <div className="humanity-counter">{hMsg.length}/500</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.3rem', margin: '.55rem 0' }}>{EMOTIONS.map(item => <button key={item} aria-pressed={item === hEmo} className={`emo-btn sel-${item === hEmo ? item : ''}`} onClick={() => setHEmo(item)}>{t(`e${item[0].toUpperCase()}${item.slice(1)}`, lang)}</button>)}</div>
        <div style={{ marginBottom: '.55rem' }}>
          <label style={{ display: 'block', fontSize: '.8rem', color: 'var(--text-muted)', letterSpacing: '.05em', marginBottom: '.32rem' }}>
            {t('unlockYr', lang)} <span>({t('optional', lang)})</span>
          </label>
          <UnlockYearPicker lang={lang} value={hUnlockYr} onChange={setHUnlockYr} />
        </div>
        <div className="glass-card" style={{ padding: '.65rem .75rem', marginBottom: '.55rem', borderColor: 'rgba(0,255,209,.16)', background: 'rgba(0,255,209,.04)' }}>
          <div style={{ color: 'var(--menu-active)', fontSize: '.77rem', letterSpacing: '.05em', marginBottom: '.2rem' }}>{t('publicVoice', lang)}</div>
          <div style={{ color: 'var(--text-muted)', fontSize: '.83rem', lineHeight: 1.55 }}>{t('featureHumanityDesc', lang)}</div>
        </div>
        {session && <label style={{ display: 'flex', alignItems: 'center', gap: '.45rem', color: 'var(--text-muted)', fontSize: '.82rem', marginBottom: '.6rem' }}><input type="checkbox" checked={showProfile} onChange={event => setShowProfile(event.target.checked)} /> {t('showPublicProfile', lang)} ({user?.first})</label>}
        {formError && <div role="alert" style={{ color: 'var(--danger)', fontSize: '.85rem', marginBottom: '.5rem' }}>{formError}</div>}
        <button className="btn-primary" onClick={() => void submit()} disabled={sampleMode}>{sampleMode ? t('databaseSetupRequired', lang) : t('sealVoice', lang)}</button>
        <div style={{ color: 'var(--text-muted)', textAlign: 'center', fontSize: '.75rem', marginTop: '.45rem' }}>{t('aiReview', lang)} <ExternalLink size={9} style={{ display: 'inline' }} /></div>
      </section>

      <div className="humanity-explore">
      <HumanityWorldMap counts={facetCountryCounts} selectedCountry={country} onSelect={value => { setViewMode('country'); selectCountry(value); }} />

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

      {featured && page === 1 && (
        <div className="glass-card" style={{ marginTop: '.75rem', borderColor: 'rgba(255,179,71,.28)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '.4rem', color: '#FFB347', fontSize: '.58rem', letterSpacing: '.12em', marginBottom: '.55rem' }}><Sparkles size={14} /> {t('featuredVoice', lang)}</div>
          <div style={{ color: 'rgba(239,246,255,.82)', fontSize: '.8rem', lineHeight: 1.75 }}>{featured.message}</div>
          <div style={{ color: 'rgba(239,246,255,.35)', fontSize: '.56rem', marginTop: '.55rem' }}>{displayCountry(featured.country,featured.country_code)} · {new Date(featured.created_at).getFullYear()}</div>
        </div>
      )}

      <div style={{ marginTop: '.75rem' }}>
        {loading ? <div className="glass-card" style={{ textAlign: 'center' }}>{t('loadingVoices', lang)}</div> : displayed.map(voice => {
          const activeReaction = liked[voice.id];
          const flag = voice.country_code ? countryFlag(voice.country_code) : FLAGS[voice.country] || '🌍';
          const canDeleteVoice = Boolean(voice.can_delete || isAdmin);
          return (
            <article key={voice.id} className="glass-card" style={{ marginBottom: '.7rem', borderTopColor: EMO_GLOW[voice.emotion] }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '.7rem' }}>
                <div><div style={{ color: '#00FFD1', fontSize: '.61rem' }}>{voice.show_profile ? voice.display_name : `${flag} ${displayCountry(voice.country,voice.country_code)}`}</div><div style={{ color: 'rgba(239,246,255,.28)', fontSize: '.51rem', marginTop: 2 }}>{new Date(voice.created_at).toLocaleDateString(lang)} · {t(AUDIENCE_KEYS[voice.audience] || 'toFuture', lang)}</div></div>
                <span style={{ color: EMO_GLOW[voice.emotion], fontSize: '.5rem' }}>{t(`e${voice.emotion[0].toUpperCase()}${voice.emotion.slice(1)}`, lang)}</span>
              </div>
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
                <p style={{ color: 'rgba(239,246,255,.8)', fontSize: '.76rem', lineHeight: 1.75 }}>{voice.message}</p>
              )}
              {voice.unlock_year && <div style={{ fontSize: '.56rem', color: 'rgba(239,246,255,.34)', marginTop: '-.2rem', marginBottom: '.55rem' }}>🔒 {t('sealedUntil', lang)} {voice.unlock_year}</div>}
              {(voice.can_edit || canDeleteVoice) && editingVoiceId !== voice.id && (
                <div style={{ display: 'flex', gap: '.35rem', marginBottom: '.55rem' }}>
                  {voice.can_edit && <button className="btn-sec" onClick={() => startEditVoice(voice)} style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.3rem', color: '#00FFD1' }}><Edit2 size={13} /> {t('editVoice', lang)}</button>}
                  {canDeleteVoice && <button className="btn-sec" onClick={() => void deleteVoice(voice)} style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '.3rem', color: '#FFB4B4', borderColor: 'rgba(255,107,107,.35)' }}><Trash2 size={13} /> {t('deleteRecording', lang)}</button>}
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '.25rem' }}>
                  <button className="btn-sec" onClick={() => void react(voice, 'hope')} style={{ color: activeReaction === 'hope' ? '#FFB347' : undefined, padding: '.28rem .45rem' }} aria-label={t('supportVoice', lang)}><Sparkles size={12} /></button>
                  <button className="btn-sec" onClick={() => void react(voice, 'love')} style={{ color: activeReaction === 'love' ? '#E11D48' : undefined, borderColor: activeReaction === 'love' ? 'rgba(225,29,72,.45)' : undefined, background: activeReaction === 'love' ? 'rgba(225,29,72,.1)' : undefined, padding: '.28rem .45rem' }} aria-label={t('loveVoice', lang)}><Heart size={12} fill={activeReaction === 'love' ? '#E11D48' : 'none'} /></button>
                  <button className="btn-sec" onClick={() => void react(voice, 'support')} style={{ color: activeReaction === 'support' ? '#00FFD1' : undefined, padding: '.28rem .45rem' }} aria-label={t('supportVoice', lang)}><HandHeart size={12} /></button>
                </div>
                <div style={{ display: 'flex', gap: '.25rem' }}><span style={{ color: activeReaction === 'love' ? '#E11D48' : 'rgba(239,246,255,.35)', fontSize: '.55rem', alignSelf: 'center' }}><Heart size={11} fill={activeReaction === 'love' ? '#E11D48' : 'none'} style={{ display: 'inline' }} /> {voice.reaction_count}</span><button className="btn-sec" onClick={() => void share(voice)} aria-label={t('shareVoice', lang)}><Share2 size={12} /></button><a className="btn-sec" href={`https://translate.google.com/?sl=auto&tl=${lang}&text=${encodeURIComponent(voice.message)}&op=translate`} target="_blank" rel="noreferrer" aria-label={t('translateVoice', lang)}><Languages size={12} /></a><button className="btn-sec" onClick={() => void report(voice)} aria-label={t('reportVoice', lang)}><Flag size={12} /></button></div>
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
