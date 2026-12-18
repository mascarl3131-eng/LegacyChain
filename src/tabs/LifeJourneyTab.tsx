import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Briefcase, Car, Globe2, GraduationCap, Landmark, MapPin, Music, Plus, Star, Trash2 } from 'lucide-react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';

type JourneySection = 'cities' | 'cars' | 'schools' | 'jobs' | 'countries' | 'stars' | 'traditions' | 'music';
type JourneyItem = { id: string; section: JourneySection; title: string; place: string; from: string; to: string; note: string };
type JourneyData = { items?: unknown; cities?: unknown; cars?: unknown; updatedAt?: string | null };
type JourneyState = { items: JourneyItem[]; canEdit: boolean; edited: boolean };

const makeId = () => crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`;

const SECTION_CONFIG: Record<JourneySection, { icon: typeof MapPin; labelKey: string; addKey: string; emptyKey: string; titleKey: string; placeKey: string; accent: string }> = {
  cities: { icon: MapPin, labelKey: 'lifeCities', addKey: 'addCity', emptyKey: 'emptyCities', titleKey: 'city', placeKey: 'countryLabel', accent: '#00FFD1' },
  cars: { icon: Car, labelKey: 'lifeCars', addKey: 'addCar', emptyKey: 'emptyCars', titleKey: 'carModel', placeKey: 'journeyPlaceOptional', accent: '#FFB347' },
  schools: { icon: GraduationCap, labelKey: 'lifeSchools', addKey: 'addSchool', emptyKey: 'emptySchools', titleKey: 'schoolName', placeKey: 'journeyPlace', accent: '#8B5CF6' },
  jobs: { icon: Briefcase, labelKey: 'lifeJobs', addKey: 'addJob', emptyKey: 'emptyJobs', titleKey: 'jobTitle', placeKey: 'companyName', accent: '#38BDF8' },
  countries: { icon: Globe2, labelKey: 'lifeVisitedCountries', addKey: 'addVisitedCountry', emptyKey: 'emptyVisitedCountries', titleKey: 'countryVisited', placeKey: 'journeyContext', accent: '#34D399' },
  stars: { icon: Star, labelKey: 'lifeStarsMet', addKey: 'addStarMet', emptyKey: 'emptyStarsMet', titleKey: 'starName', placeKey: 'meetingPlace', accent: '#FACC15' },
  traditions: { icon: Landmark, labelKey: 'lifeTraditions', addKey: 'addTradition', emptyKey: 'emptyTraditions', titleKey: 'traditionName', placeKey: 'familyBranch', accent: '#FB7185' },
  music: { icon: Music, labelKey: 'lifeFavoriteMusic', addKey: 'addFavoriteMusic', emptyKey: 'emptyFavoriteMusic', titleKey: 'songOrArtist', placeKey: 'musicPeriod', accent: '#C084FC' },
};

const SECTIONS = Object.keys(SECTION_CONFIG) as JourneySection[];

function isSection(value: unknown): value is JourneySection {
  return typeof value === 'string' && SECTIONS.includes(value as JourneySection);
}

function normalizeItems(value: unknown, fallbackSection: JourneySection = 'cities'): JourneyItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item, index) => {
      const row = item && typeof item === 'object' ? item as Record<string, unknown> : {};
      const section = isSection(row.section) ? row.section : fallbackSection;
      return {
        id: typeof row.id === 'string' && row.id ? row.id : `${section}-${index + 1}`,
        section,
        title: typeof row.title === 'string' ? row.title : typeof row.city === 'string' ? row.city : typeof row.model === 'string' ? row.model : '',
        place: typeof row.place === 'string' ? row.place : typeof row.country === 'string' ? row.country : '',
        from: typeof row.from === 'string' ? row.from : '',
        to: typeof row.to === 'string' ? row.to : '',
        note: typeof row.note === 'string' ? row.note : '',
      };
    })
    .filter(item => item.title || item.place || item.from || item.to || item.note);
}

function journeyItems(data: JourneyData): JourneyItem[] {
  const items = normalizeItems(Array.isArray(data.items) ? data.items : data.cities);
  const existingCars = new Set(items.filter(item => item.section === 'cars').map(item => item.id));
  return [...items, ...normalizeItems(data.cars, 'cars').filter(item => !existingCars.has(item.id))];
}

function readLocal(storageKey: string): JourneyItem[] {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved ? journeyItems(JSON.parse(saved)) : [];
  } catch {
    return [];
  }
}

export default function LifeJourneyTab() {
  const { familyName, session, activeFamilyId } = useStore();
  const storageKey = `legacychain-life-journey-${JSON.stringify([session?.user.id || 'guest', activeFamilyId, session ? null : familyName])}`;
  return <JourneyEditor key={storageKey} storageKey={storageKey} familyId={session ? activeFamilyId : null} />;
}

function JourneyEditor({ storageKey, familyId }: { storageKey: string; familyId: string | null }) {
  const { lang, session, showNotif } = useStore();
  const [mode, setMode] = useState<JourneySection>('cities');
  const [journey, setJourney] = useState<JourneyState | null>(() => (
    familyId ? null : { items: readLocal(storageKey), canEdit: true, edited: false }
  ));
  const pendingSave = useRef(Promise.resolve());
  const getToken = useEffectEvent(() => session?.access_token);
  const notifyCloudError = useEffectEvent(() => showNotif(t('familyCloudError', lang), '#FF6B6B'));

  useEffect(() => {
    if (!familyId) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(`/api/family-journey?familyId=${encodeURIComponent(familyId)}`, {
          headers: { Authorization: `Bearer ${getToken()}` },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Journey loading failed');
        const data: JourneyData = await response.json();
        if (!Array.isArray(data?.items) && !Array.isArray(data?.cities) && !Array.isArray(data?.cars)) {
          throw new Error('Invalid journey response');
        }
        const cloudItems = journeyItems(data);
        const items = cloudItems.length || data.updatedAt ? cloudItems : readLocal(storageKey);
        if (!controller.signal.aborted) setJourney({ items, canEdit: true, edited: false });
      } catch {
        if (controller.signal.aborted) return;
        setJourney({ items: readLocal(storageKey), canEdit: false, edited: false });
        notifyCloudError();
      }
    };
    void load();
    return () => controller.abort();
  }, [familyId, storageKey]);

  useEffect(() => {
    if (!journey?.canEdit) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ items: journey.items }));
    } catch {
      // Storage can be disabled or full. The cloud save can still proceed.
    }
  }, [journey, storageKey]);

  useEffect(() => {
    if (!familyId || !journey?.canEdit || !journey.edited) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      pendingSave.current = pendingSave.current.then(async () => {
        if (cancelled) return;
        try {
          const response = await fetch('/api/family-journey', {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${getToken()}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ familyId, items: journey.items }),
          });
          if (!response.ok) throw new Error('Journey saving failed');
        } catch {
          if (!cancelled) notifyCloudError();
        }
      });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [familyId, journey]);

  const inputStyle = {
    width: '100%', padding: '.62rem', borderRadius: 9, border: '1px solid rgba(0,255,209,.14)',
    background: 'rgba(2,6,23,.6)', color: '#EFF6FF', fontFamily: "'DM Mono',monospace", fontSize: '.62rem',
  } as const;
  const cardStyle = { padding: '.75rem', borderRadius: 8, background: 'rgba(0,255,209,.025)', border: '1px solid rgba(0,255,209,.12)' } as const;

  const activeConfig = SECTION_CONFIG[mode];
  const activeItems = journey?.items.filter(item => item.section === mode) ?? [];

  const editItems = (edit: (items: JourneyItem[]) => JourneyItem[]) => {
    setJourney(previous => previous?.canEdit ? { ...previous, items: edit(previous.items), edited: true } : previous);
  };

  const updateItem = (id: string, patch: Partial<JourneyItem>) => {
    editItems(items => items.map(item => item.id === id && item.section === mode ? { ...item, ...patch } : item));
  };

  if (!journey) {
    return (
      <div>
        <div className="font-display" style={{ fontSize: '.95rem', color: '#00FFD1', letterSpacing: '.15em', marginBottom: '.3rem' }}>{t('lifeJourneyTitle', lang)}</div>
        <p style={{ color: 'rgba(239,246,255,.42)', fontSize: '.6rem', lineHeight: 1.6, margin: '0 0 1rem' }}>{t('lifeJourneySubtitle', lang)}</p>
        <div className="glass-card" style={{ textAlign: 'center', color: 'rgba(239,246,255,.6)' }}>{t('loading', lang)}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="font-display" style={{ fontSize: '.95rem', color: '#00FFD1', letterSpacing: '.15em', marginBottom: '.3rem' }}>{t('lifeJourneyTitle', lang)}</div>
      <p style={{ color: 'rgba(239,246,255,.42)', fontSize: '.6rem', lineHeight: 1.6, margin: '0 0 1rem' }}>{t('lifeJourneySubtitle', lang)}</p>

      <div className="glass-card" style={{ padding: '.55rem', marginBottom: '.9rem', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '.45rem' }}>
        {SECTIONS.map(section => {
          const config = SECTION_CONFIG[section];
          const Icon = config.icon;
          const active = mode === section;
          return (
            <button key={section} type="button" className="btn-sec" onClick={() => setMode(section)} style={{ minHeight: 42, borderColor: active ? config.accent : undefined, color: active ? config.accent : undefined, justifyContent: 'center' }}>
              <Icon size={14} /> {t(config.labelKey, lang)}
            </button>
          );
        })}
      </div>

      <fieldset className="glass-card" disabled={!journey.canEdit}>
        <button type="button" className="btn" onClick={() => {
          const entry = { id: makeId(), section: mode, title: '', place: '', from: '', to: '', note: '' };
          editItems(items => [...items, entry]);
        }} style={{ width: '100%', marginBottom: '.8rem', borderColor: activeConfig.accent, color: activeConfig.accent }}>
          <Plus size={14} /> {t(activeConfig.addKey, lang)}
        </button>
        {activeItems.length === 0 && <div style={{ textAlign: 'center', color: 'rgba(239,246,255,.28)', fontSize: '.6rem', padding: '1rem' }}>{t(activeConfig.emptyKey, lang)}</div>}
        <div style={{ display: 'grid', gap: '.7rem' }}>
          {activeItems.map(entry => (
            <article key={entry.id} style={cardStyle}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '.45rem', marginBottom: '.45rem' }}>
                <input style={inputStyle} placeholder={t(activeConfig.titleKey, lang)} value={entry.title} onChange={event => updateItem(entry.id, { title: event.target.value })} />
                <input style={inputStyle} placeholder={t(activeConfig.placeKey, lang)} value={entry.place} onChange={event => updateItem(entry.id, { place: event.target.value })} />
                <input style={inputStyle} placeholder={t('dateFrom', lang)} value={entry.from} onChange={event => updateItem(entry.id, { from: event.target.value })} />
                <input style={inputStyle} placeholder={t('dateTo', lang)} value={entry.to} onChange={event => updateItem(entry.id, { to: event.target.value })} />
              </div>
              <input style={inputStyle} placeholder={t('memoryNote', lang)} value={entry.note} onChange={event => updateItem(entry.id, { note: event.target.value })} />
              <button type="button" className="btn-sec" aria-label={t('delete', lang)} onClick={() => editItems(items => items.filter(item => item.id !== entry.id || item.section !== mode))} style={{ marginTop: '.5rem', color: '#FF6B9D' }}><Trash2 size={13} /></button>
            </article>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
