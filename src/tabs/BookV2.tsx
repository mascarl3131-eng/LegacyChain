import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { t, type LangCode } from '@/lib/i18n';
import type { BookChapter } from '@/lib/data';

const emptyChapter: Record<LangCode, string> = {
  en: 'No memories have been written in this chapter yet.',
  fr: 'Aucun souvenir n’a encore été écrit dans ce chapitre.',
  es: 'Aún no hay recuerdos escritos en este capítulo.',
  pt: 'Ainda não há memórias escritas neste capítulo.',
  de: 'In diesem Kapitel wurden noch keine Erinnerungen festgehalten.',
  it: 'Non ci sono ancora ricordi scritti in questo capitolo.',
  ar: 'لم تُكتب أي ذكريات في هذا الفصل بعد.',
  zh: '这一章还没有记录任何回忆。',
  ja: 'この章にはまだ思い出が記されていません。',
  ko: '이 장에는 아직 기록된 추억이 없습니다.',
  ru: 'В этой главе пока нет записанных воспоминаний.',
  hi: 'इस अध्याय में अभी कोई यादें नहीं लिखी गई हैं।',
  sw: 'Hakuna kumbukumbu zilizoandikwa katika sura hii bado.',
  nl: 'Er zijn nog geen herinneringen in dit hoofdstuk geschreven.',
};

const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2)
  .map(word => Array.from(word)[0] || '').join('').toUpperCase();

export function BookV2Cover({ lang, author, subtitle, children, progress }: {
  lang: LangCode; author?: string; subtitle: string; children?: ReactNode; progress?: ReactNode;
}) {
  const initials = author ? initialsOf(author) : '';
  return <header className="book-v2-cover">
    <div className="book-v2-cover-art" aria-hidden="true">
      <div className="book-v2-cover-volume">
        <BookOpen size={25} strokeWidth={1.35} />
        <span className="book-v2-cover-initials">{initials || 'LC'}</span>
        <span className="book-v2-cover-lines" />
      </div>
    </div>
    <div className="book-v2-cover-copy">
      <span className="book-v2-imprint">LegacyChain</span>
      <h2 id="book-premium-title" className="font-display book-v2-cover-title">{t('bookTitle', lang)}</h2>
      {author && <p className="font-display book-v2-cover-author">{author}</p>}
      <p className="book-v2-cover-subtitle">{subtitle}</p>
      {children}
    </div>
    {progress}
  </header>;
}

/** Read the selected, already-authorized visible book without modifying it. */
export function BookV2Reader({ chapters, data, initialChapter, author, lang, close }: {
  chapters: BookChapter[];
  data: Record<string, string>;
  initialChapter: number;
  author: string;
  lang: LangCode;
  close: () => void;
}) {
  const [chapter, setChapter] = useState(Math.max(0, Math.min(chapters.length - 1, initialChapter)));
  const dialog = useRef<HTMLDialogElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const selected = chapters[chapter];
  const written = selected.fields.map((field, i) => ({ field, answer: data[`${chapter}-${i}`] || '', i }))
    .filter(item => item.answer.trim().length > 0);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => { if (node.open) node.close(); };
  }, []);

  const turnPage = (index: number) => {
    setChapter(index);
    page.current?.scrollTo({ top: 0, behavior: 'instant' });
  };
  const Previous = lang === 'ar' ? ChevronRight : ChevronLeft;
  const Next = lang === 'ar' ? ChevronLeft : ChevronRight;

  return <dialog ref={dialog} className="book-v2-reader" aria-labelledby="book-v2-reader-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="book-v2-reader-bar">
      <div>
        <h2 id="book-v2-reader-title">{t('navBook', lang)}</h2>
        <p>{author}</p>
      </div>
      <button type="button" className="book-v2-reader-control" aria-label={t('close', lang)} onClick={close} autoFocus>
        <X size={22} aria-hidden="true" />
      </button>
    </header>
    <div className="book-v2-reader-nav">
      <button type="button" className="book-v2-reader-control" data-reader-prev
        aria-label={t('prevChapter', lang)} disabled={chapter === 0} onClick={() => turnPage(chapter - 1)}>
        <Previous size={22} aria-hidden="true" />
      </button>
      <div className="book-v2-reader-position" role="status">
        {t('chapterAbbr', lang)} {chapter + 1} / {chapters.length}
      </div>
      <button type="button" className="book-v2-reader-control" data-reader-next
        aria-label={t('nextChapter', lang)} disabled={chapter === chapters.length - 1} onClick={() => turnPage(chapter + 1)}>
        <Next size={22} aria-hidden="true" />
      </button>
    </div>
    <div ref={page} className="book-v2-reader-scroll">
      <article className="book-v2-reader-leaf" aria-labelledby="book-v2-leaf-title">
        <header className="book-v2-leaf-heading">
          <span className="font-display book-v2-leaf-number">{String(chapter + 1).padStart(2, '0')}</span>
          <h3 id="book-v2-leaf-title">{selected.t}</h3>
          <p>{selected.s}</p>
        </header>
        {written.length ? written.map(({ field, answer, i }) => <section className="book-v2-reader-memory" key={i}>
          <h4>{field.l}</h4>
          <p className="font-display">{answer}</p>
        </section>) : <p className="font-display book-v2-reader-empty">{emptyChapter[lang]}</p>}
        <footer className="book-v2-leaf-footer" aria-hidden="true">{String(chapter + 1).padStart(2, '0')}</footer>
      </article>
    </div>
  </dialog>;
}
