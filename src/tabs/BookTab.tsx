import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, Clock3, LockKeyhole, Save, UserRound } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useOnline } from '@/lib/connectivity';
import { rememberRevision, useBookQueue } from '@/lib/bookSync';
import { t } from '@/lib/i18n';
import { getBookChs } from '@/lib/bookPrompts';
import './premium-interior.css';

type FamilyBook = {
  authorId: string;
  authorName: string;
  data: Record<string, string>;
  updatedAt: string | null;
  canEdit: boolean;
};

export default function BookTab() {
  const { lang, premium, setUpgradeOpen, session, activeFamilyId, familyVerified } = useStore();
  const { raw } = useBookQueue();
  const online = useOnline();
  const connected = online && familyVerified;

  return (
    <section className="book-premium-screen" aria-labelledby="book-premium-title">
      <h2 id="book-premium-title" className="font-display interior-title">{t('bookTitle', lang)}</h2>
      {premium ? <BookEditor key={JSON.stringify([session?.user.id, activeFamilyId, !!raw, connected])} connected={connected} /> : (
                <div className="glass-card book-locked-card feature-preview">
          <div className="feature-preview-mark"><BookOpen size={32} strokeWidth={1.5} aria-hidden="true"/></div>
          <p>{t('featureBookDesc', lang)}</p>
          <ol className="book-preview-chapters">
            {getBookChs(lang).map((chapter,index) => <li key={index}>
              <span className="book-preview-number">{String(index+1).padStart(2,'0')}</span>
              <div><strong>{chapter.t}</strong><small>{chapter.s}</small></div>
              <LockKeyhole size={17} aria-hidden="true"/>
            </li>)}
          </ol>
          <button type="button" className="family-premium-action" onClick={() => setUpgradeOpen(true)}>{t('unlockBtn',lang)}</button>
        </div>
      )}
    </section>
  );
}

function BookEditor({ connected }: { connected: boolean }) {
  const { raw: pending, enqueue, cancel, scope, revision } = useBookQueue();
  const { refreshPremium } = useStore();
  const { lang, user, session, activeFamilyId, bookData, setBookData, chapter, setChapter, showNotif } = useStore();
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [baseRevision] = useState(revision);
  const [editingOwnBook, setEditingOwnBook] = useState(true);
  const [familyBooks, setFamilyBooks] = useState<FamilyBook[]>([]);
  const [selectedAuthorId, setSelectedAuthorId] = useState(session?.user.id || 'local');
  const chs = getBookChs(lang);
  const currentAuthorId = session?.user.id || 'local';
  const cloudEnabled = Boolean(session?.access_token && activeFamilyId);
  const [loaded, setLoaded] = useState(!cloudEnabled || !connected || !!pending);
  const [loadFailed, setLoadFailed] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [previewCloud, setPreviewCloud] = useState(false);
  const cloudCopy = familyBooks.find(book => book.authorId === currentAuthorId);
  const tooLong = Object.values(bookData).some(answer => answer.length > 3000);
  const ownName = user?.name || user?.first || t('anonymous', lang);

  const visibleBooks = useMemo(() => {
    const hasMine = familyBooks.some(book => book.authorId === currentAuthorId);
    const mine: FamilyBook = {
      authorId: currentAuthorId,
      authorName: ownName,
      data: bookData,
      updatedAt: savedAt?.toISOString() || null,
      canEdit: true,
    };
    return hasMine ? familyBooks.map(book => book.authorId === currentAuthorId ? { ...book, data: bookData, canEdit: true } : book) : [mine, ...familyBooks];
  }, [bookData, currentAuthorId, familyBooks, ownName, savedAt]);

  const selectedBook = visibleBooks.find(book => book.authorId === selectedAuthorId) || visibleBooks[0];
  const canEditSelected = selectedBook?.authorId === currentAuthorId;
  const fieldsEditable = canEditSelected && editingOwnBook && loaded && !previewCloud && !pending;
  const visibleData = canEditSelected ? (previewCloud ? cloudCopy?.data ?? {} : bookData) : selectedBook?.data || {};
  const totalFields = chs.reduce((sum, item) => sum + item.fields.length, 0);
  const completedFields = chs.reduce((sum, item, ci) => sum + item.fields.filter((_, fi) => (visibleData[`${ci}-${fi}`] || "").trim().length >= 10).length, 0);
  const completion = Math.round((completedFields / totalFields) * 100);

  useEffect(() => {
    if (!cloudEnabled || loaded || loadFailed) return;
    const controller = new AbortController();

    fetch(`/api/family-books?familyId=${encodeURIComponent(activeFamilyId || '')}`, {
      signal: controller.signal, cache: 'no-store',
      headers: { Authorization: `Bearer ${session?.access_token}` },
    }).then(async response => {
      const data = await response.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (response.status === 403 && data.error === 'Premium required') await refreshPremium();
      if (!response.ok) throw new Error(data.error || t('familyCloudError', lang));
      if (!Array.isArray(data.books)) throw new Error(t('familyCloudError', lang));
      const books = data.books as FamilyBook[];
      setFamilyBooks(books);
      const mine = books.find(book => book.authorId === session?.user.id);
      // Preserve drafts across tab changes and reloads. Only hydrate an empty
      // local book. If both copies exist, let the author choose explicitly.
      const keys = Object.keys(bookData);
      const differs = mine && keys.length > 0 && (keys.length !== Object.keys(mine.data).length ||
        keys.some(key => bookData[key] !== mine.data[key]));
      setConflict(Boolean(differs));
      setLoaded(true);
      if (!differs) rememberRevision(scope, mine?.updatedAt ?? null);
      if (mine && !differs) {
        // Merely viewing a synced copy must not create a conflicting local draft.
        if (!keys.length) setBookData(mine.data, false);
        setSavedAt(mine.updatedAt ? new Date(mine.updatedAt) : null);
        setEditingOwnBook(false);
      }
    }).catch(error => {
      if (!controller.signal.aborted && !navigator.onLine) {
        setLoaded(true);
      } else if (!controller.signal.aborted) {
        setLoadFailed(true);
        showNotif(error.message || t('familyCloudError', lang), '#FF6B6B');
      }
    });

    return () => controller.abort();
  }, [activeFamilyId, scope, cloudEnabled, loaded, loadFailed, bookData, lang, session?.access_token, session?.user.id, setBookData, showNotif, refreshPremium]);

  const updateField = (ci: number, fi: number, val: string) => {
    if (!fieldsEditable) return;
    setSavedAt(null);
    setBookData({ ...bookData, [`${ci}-${fi}`]: val });
  };

  const saveBook = () => {
    if (!fieldsEditable || tooLong || conflict) return;

    if (!cloudEnabled || !activeFamilyId) {
      setSavedAt(new Date());
      setEditingOwnBook(false);
      showNotif(lang === 'fr' ? 'Livre enregistré' : 'Book saved', '#00FFD1');
      return;
    }

    const expectedUpdatedAt = connected ? cloudCopy?.updatedAt ?? null : baseRevision;
    if (!enqueue({ familyId: activeFamilyId, authorName: ownName, data: bookData, expectedUpdatedAt })) {
      showNotif(lang === 'fr' ? 'Stockage indisponible. Copie ton texte avant de quitter.' : 'Storage unavailable. Copy your text before leaving.', '#FF6B6B');
    }
  };

  return (
    <div>
      <p className="interior-subtitle book-subtitle">{t('bookSub', lang)}</p>

      {visibleBooks.length > 1 && (
        <div style={{ display: 'flex', gap: '0.45rem', marginBottom: '1rem', overflowX: 'auto', paddingBottom: '0.15rem' }}>
          {visibleBooks.map(book => {
            const active = selectedBook?.authorId === book.authorId;
            return (
              <button
                key={book.authorId}
                type="button"
                onClick={() => {
                  setSelectedAuthorId(book.authorId);
                  if (book.authorId !== currentAuthorId) setEditingOwnBook(false);
                }}
                className="btn-sec book-author"
                aria-pressed={active}
                style={{
                  flex: '0 0 auto',
                  minHeight: 38,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  borderColor: active ? '#00FFD1' : undefined,
                  color: active ? '#00FFD1' : undefined,
                  background: active ? 'rgba(0,255,209,.06)' : undefined,
                }}
              >
                <UserRound size={13} /> {book.authorId === currentAuthorId ? (lang === 'fr' ? 'Mon livre' : 'My book') : book.authorName}
              </button>
            );
          })}
        </div>
      )}

      <div className="glass-card book-progress-card">
        <div>
          <div className="book-progress-heading">
            <span>{t('bookProgress', lang)}</span>
            <strong>{completion}%</strong>
          </div>
          <div className="book-progress-track" role="progressbar" aria-label={t('bookProgress', lang)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={completion}>
            <div style={{ width: `${completion}%` }} />
          </div>
          <div className="book-progress-meta">
            {completedFields}/{totalFields} {t('promptsCompleted', lang)}
          </div>
        </div>
        <div className="book-save-status" role="status">
          {savedAt ? <CheckCircle2 size={19} style={{ margin: '0 auto 0.25rem' }} /> : <Save size={19} style={{ margin: '0 auto 0.25rem' }} />}
          <div>
            {savedAt ? (cloudEnabled ? (lang === 'fr' ? 'Sauvegarde famille' : 'Family saved') : t('savedLocally', lang)) : (lang === 'fr' ? 'Brouillon' : 'Draft')}
          </div>
        </div>
      </div>

      {pending && <div className="glass-card" role="status" style={{ marginBottom: '1rem' }}>
        <p>{connected ? t('saving', lang) : lang === 'fr' ? 'Livre enregistré sur cet appareil. Envoi à la famille dès la reconnexion.' : 'Book saved on this device. It will sync with your family when connected.'}</p>
        <button className="btn-sec" onClick={cancel}>{lang === 'fr' ? 'Annuler l’envoi' : 'Cancel sync'}</button>
      </div>}
      {loadFailed && <button className="btn-sec" onClick={() => setLoadFailed(false)}>{lang === 'fr' ? 'Réessayer le chargement' : 'Retry loading'}</button>}
      {canEditSelected && conflict && cloudCopy && (
        <div className="glass-card" role="alert" style={{ marginBottom: '1rem' }}>
          <p>{lang === 'fr' ? 'Ton brouillon et le livre familial diffèrent.' : 'Your draft differs from the family copy.'}</p>
          <button className="btn-sec" onClick={() => setPreviewCloud(!previewCloud)}>
            {previewCloud ? (lang === 'fr' ? 'Voir mon brouillon' : 'View draft') : (lang === 'fr' ? 'Voir la version familiale' : 'View family copy')}
          </button>
          <button className="btn-sec" onClick={() => {
            if (previewCloud) {
              if (!window.confirm(lang === 'fr' ? 'Remplacer ton brouillon par la version familiale ?' : 'Replace your draft with the family copy?')) return;
              setBookData(cloudCopy.data);
              setSavedAt(cloudCopy.updatedAt ? new Date(cloudCopy.updatedAt) : null);
            }
            rememberRevision(scope, cloudCopy.updatedAt);
            setEditingOwnBook(!previewCloud);
            setConflict(false);
            setPreviewCloud(false);
          }}>
            {previewCloud ? (lang === 'fr' ? 'Remplacer mon brouillon' : 'Replace draft') : (lang === 'fr' ? 'Garder mon brouillon' : 'Keep draft')}
          </button>
        </div>
      )}
      <div className="book-chapters" role="group" aria-label={t('bookChapters', lang)}>
        {chs.map((ch, i) => (
          <button type="button" key={i} className="book-chapter-button"
            aria-label={t('chapterAbbr', lang) + (i + 1) + ': ' + ch.t}
            aria-current={i === chapter ? 'step' : undefined}
            onClick={() => setChapter(i)}>
            <span>{i + 1}</span>
          </button>
        ))}
      </div>
      <div className="book-chapter-track" aria-hidden="true">
        <div style={{ width: ((chapter + 1) / chs.length) * 100 + '%' }} />
      </div>

      {chs.map((ch, ci) => ci === chapter ? (
        <section key={ci} className="book-chapter-panel" aria-labelledby={`book-chapter-${ci}`}>
          <h3 id={`book-chapter-${ci}`} className="font-display book-chapter-title">
            {t('chapterAbbr', lang)}{ci + 1} - {ch.t}
          </h3>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', alignItems: 'flex-start', marginBottom: '1.3rem' }}>
            <p className="book-chapter-description">{ch.s}</p>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', whiteSpace: 'nowrap', color: 'rgba(255,179,71,.6)', fontSize: '0.52rem' }}>
              <Clock3 size={12} /> {Math.max(3, ch.fields.length * 2)} min
            </span>
          </div>

          {ch.fields.map((f, fi) => (
            <div key={fi} style={{ marginBottom: '0.85rem' }}>
              <label className="book-prompt-label" htmlFor={`book-prompt-${ci}-${fi}`}>
                {f.l.toUpperCase()}
              </label>
              <textarea
                id={`book-prompt-${ci}-${fi}`} aria-label={f.l}
                aria-invalid={(visibleData[`${ci}-${fi}`] || '').length > 3000}
                className="form-textarea"
                style={{ minHeight: 112, opacity: fieldsEditable ? 1 : 0.9 }}
                placeholder={f.p}
                value={visibleData[`${ci}-${fi}`] || ''}
                onChange={e => updateField(ci, fi, e.target.value)}
                readOnly={!fieldsEditable}
              />
              {fieldsEditable && <small className="book-character-count">{(visibleData[`${ci}-${fi}`] || '').length} / 3000</small>}
            </div>
          ))}

          <div style={{ display: 'flex', gap: '0.65rem', marginTop: '1.1rem' }}>
            {ci > 0 && <button className="btn-sec" style={{ flex: 1 }} onClick={() => setChapter(ci - 1)}>{t('prevChapter', lang)}</button>}
            {ci < chs.length - 1 ? (
              <button className="btn-primary" style={{ flex: 1 }} onClick={() => setChapter(ci + 1)}>{t('nextChapter', lang)}</button>
            ) : null}
          </div>
        </section>
      ) : null)}

      {canEditSelected && tooLong && <p role="alert">{lang === 'fr' ? 'Une réponse dépasse 3 000 caractères. Raccourcis-la avant de sauvegarder.' : 'An answer exceeds 3000 characters. Shorten it before saving.'}</p>}
      {canEditSelected && (
        <div style={{ display: 'flex', gap: '0.65rem', marginTop: '1.5rem' }}>
          <button className="btn-sec" disabled={!loaded || previewCloud || !!pending} style={{ flex: 1 }} onClick={() => setEditingOwnBook(true)}>
            {lang === 'fr' ? 'Modifier' : 'Edit'}
          </button>
          <button className="btn-amber" style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }} onClick={() => saveBook()} disabled={!fieldsEditable || conflict || tooLong}>
            <Save size={15} /> {pending && connected ? t('saving', lang) : t('saveMessage', lang)}
          </button>
        </div>
      )}
    </div>
  );
}
