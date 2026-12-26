import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, LockKeyhole, Save, UserRound } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useOnline } from '@/lib/connectivity';
import { rememberRevision, useBookQueue } from '@/lib/bookSync';
import { t } from '@/lib/i18n';
import { getBookChs } from '@/lib/bookPrompts';
import { BookV2Cover, BookV2Reader } from './BookV2';
import './premium-interior.css';
import './book-v2.css';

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
      {premium ? <BookEditor key={JSON.stringify([session?.user.id, activeFamilyId, !!raw, connected])} connected={connected} /> : (
        <div className="book-v2-locked">
          <BookV2Cover lang={lang} subtitle={t('featureBookDesc', lang)} />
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
  const [reading, setReading] = useState(false);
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
  const selectedAuthorName = selectedBook?.authorName || ownName;
  const selectedSaved = canEditSelected ? Boolean(savedAt) : Boolean(selectedBook?.updatedAt);
  const openChapter = (index: number) => {
    setChapter(index);
    requestAnimationFrame(() => {
      const heading = document.getElementById("book-chapter-"+index);
      heading?.scrollIntoView({ block: 'start', behavior: 'instant' });
      heading?.focus({ preventScroll: true });
    });
  };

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
      showNotif(t('bookSaved',lang), '#00FFD1');
      return;
    }

    const expectedUpdatedAt = connected ? cloudCopy?.updatedAt ?? null : baseRevision;
    if (!enqueue({ familyId: activeFamilyId, authorName: ownName, data: bookData, expectedUpdatedAt })) {
      showNotif(lang === 'fr' ? 'Stockage indisponible. Copie ton texte avant de quitter.' : 'Storage unavailable. Copy your text before leaving.', '#FF6B6B');
    }
  };

  return (
    <div>
      {visibleBooks.length > 1 && (
        <div className="book-v2-authors">
          {visibleBooks.map(book => (
            <button key={book.authorId} type="button" className="btn-sec book-author"
              aria-pressed={selectedBook?.authorId === book.authorId}
              onClick={() => {
                setSelectedAuthorId(book.authorId);
                if (book.authorId !== currentAuthorId) setEditingOwnBook(false);
              }}>
              <UserRound size={16} aria-hidden="true" /> {book.authorId === currentAuthorId ? t('myBook', lang) : book.authorName}
            </button>
          ))}
        </div>
      )}
      <BookV2Cover lang={lang} author={selectedAuthorName} subtitle={t('bookSub', lang)} progress={(
      <div className="book-progress-card">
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
          {selectedSaved ? <CheckCircle2 size={19} aria-hidden="true" style={{ margin: '0 auto 0.25rem' }} /> : <Save size={19} aria-hidden="true" style={{ margin: '0 auto 0.25rem' }} />}
          <div>
            {selectedSaved ? (cloudEnabled ? t('familySaved',lang) : t('savedLocally', lang)) : (canEditSelected ? t('draftLabel',lang) : t('read',lang))}
          </div>
        </div>
      </div>
      )}>
        <button type="button" className="book-v2-read-action" disabled={!loaded} onClick={() => setReading(true)}>
          <BookOpen size={18} aria-hidden="true" /> {t('read', lang)}
        </button>
      </BookV2Cover>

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
      <div className="book-v2-spread">
        <aside className="book-v2-contents">
          <h3 className="book-v2-contents-title">{t('bookChapters', lang)}</h3>
          <div className="book-chapters book-v2-chapters" role="group" aria-label={t('bookChapters', lang)}>
            {chs.map((ch, i) => {
              const filled = ch.fields.filter((_, fi) => (visibleData[`${i}-${fi}`] || '').trim().length >= 10).length;
              return <button type="button" key={i} className="book-chapter-button"
                aria-current={i === chapter ? 'step' : undefined}
                onClick={() => openChapter(i)}>
                <span className="font-display book-v2-chapter-number">{String(i + 1).padStart(2, '0')}</span>
                <span className="book-v2-chapter-name">{ch.t}
                  <small className="book-v2-chapter-count">{filled}/{ch.fields.length}</small>
                </span>
              </button>;
            })}
          </div>
        </aside>
        <div className="book-v2-page">
          {chs.map((ch, ci) => ci === chapter ? (
            <section key={ci} className="book-chapter-panel" aria-labelledby={`book-chapter-${ci}`}>
              <header className="book-v2-page-header">
                <span className="font-display book-v2-page-number">{t('chapterAbbr', lang)} {String(ci + 1).padStart(2, '0')}</span>
                <h3 id={`book-chapter-${ci}`} className="font-display book-chapter-title" tabIndex={-1}>{ch.t}</h3>
                <p className="book-chapter-description">{ch.s}</p>
              </header>

              {ch.fields.map((f, fi) => (
                <div key={fi} className="book-v2-prompt">
                  <label className="font-display book-prompt-label" htmlFor={`book-prompt-${ci}-${fi}`}>{f.l}</label>
                  <textarea
                    id={`book-prompt-${ci}-${fi}`} aria-label={f.l}
                    aria-invalid={(visibleData[`${ci}-${fi}`] || '').length > 3000}
                    className="form-textarea font-display"
                    placeholder={f.p}
                    value={visibleData[`${ci}-${fi}`] || ''}
                    onChange={e => updateField(ci, fi, e.target.value)}
                    readOnly={!fieldsEditable}
                  />
                  {fieldsEditable && <small className="book-character-count">{(visibleData[`${ci}-${fi}`] || '').length} / 3000</small>}
                </div>
              ))}

              <div className="book-v2-page-actions">
                {ci > 0 && <button className="btn-sec" onClick={() => openChapter(ci - 1)}>{t('prevChapter', lang)}</button>}
                {ci < chs.length - 1 && <button className="btn-primary" onClick={() => openChapter(ci + 1)}>{t('nextChapter', lang)}</button>}
              </div>
            </section>
          ) : null)}
        </div>
      </div>

      {canEditSelected && tooLong && <p role="alert">{lang === 'fr' ? 'Une réponse dépasse 3 000 caractères. Raccourcis-la avant de sauvegarder.' : 'An answer exceeds 3000 characters. Shorten it before saving.'}</p>}
      {canEditSelected && (
        <div className="book-v2-save-actions">
          <button className="btn-sec" disabled={!loaded || previewCloud || !!pending} style={{ flex: 1 }} onClick={() => setEditingOwnBook(true)}>
            {t('editLabel',lang)}
          </button>
          <button className="btn-amber" style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }} onClick={() => saveBook()} disabled={!fieldsEditable || conflict || tooLong}>
            <Save size={15} /> {pending && connected ? t('saving', lang) : t('saveMessage', lang)}
          </button>
        </div>
      )}
      {reading && <BookV2Reader chapters={chs} data={visibleData} initialChapter={chapter}
        author={selectedAuthorName} lang={lang} close={() => setReading(false)} />}
    </div>
  );
}
