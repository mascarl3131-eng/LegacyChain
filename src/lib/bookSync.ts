import { draftStorage } from './vault';
import { useEffect, useSyncExternalStore } from 'react';
import { useStore } from './store';

type Save = {
  familyId: string;
  authorName: string;
  data: Record<string, string>;
  expectedUpdatedAt: string | null;
};

// Never enqueue a token or a copy of another member's book. The request is
// scoped to the signed-in author and family, not the family display name.
const changed = 'legacychain-book-pending';
function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(changed, update);
    window.removeEventListener('storage', update);
  };
}

function read(key: string) {
  try { return key ? draftStorage.getItem(key) : null; }
  catch { return null; }
}

function remove(key: string, raw: string) {
  if (read(key) !== raw) return;
  draftStorage.removeItem(key);
  window.dispatchEvent(new Event(changed));
}

function sameBook(a: Record<string, string> | undefined, b: Record<string, string>) {
  return !!a && Object.keys(a).length === Object.keys(b).length &&
    Object.keys(b).every(k => a[k] === b[k]);
}

function rememberRevision(scope: string, revision: string | null) {
  try {
    if (revision) draftStorage.setItem('legacychain-book-revision-' + scope, revision);
    else draftStorage.removeItem('legacychain-book-revision-' + scope);
  } catch { /* Without a revision the API refuses to overwrite an existing book. */ }
}

export function useBookQueue() {
  const { session, activeFamilyId } = useStore();
  const userId = session?.user.id;
  const scope = userId && activeFamilyId ? JSON.stringify([userId, activeFamilyId]) : '';
  const key = scope ? 'legacychain-book-send-' + scope : '';
  const raw = useSyncExternalStore(subscribe, () => read(key));
  function enqueue(save: Save) {
    if (!key || save.familyId !== activeFamilyId || read(key)) return false;
    try {
      draftStorage.setItem(key, JSON.stringify({ userId, save }));
      window.dispatchEvent(new Event(changed));
      return true;
    } catch { return false; }
  }
  return {
    raw, key, scope, enqueue, cancel: () => { if (raw) remove(key, raw); },
    revision: scope ? read('legacychain-book-revision-' + scope) : null,
  };
}

export { rememberRevision };

// Mounted above the tabs so leaving the editor does not interrupt delivery.
export function BookSync() {
  const { raw, key, scope } = useBookQueue();
  const { session, activeFamilyId, familyVerified, premium, refreshPremium, showNotif, lang } = useStore();
  const token = session?.access_token;
  const userId = session?.user.id;
  useEffect(() => {
    if (!raw || !key || !activeFamilyId || !familyVerified || !token || !userId || !premium) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let busy = false;
    let retry = 0;
    const current = () => !signal.aborted && read(key) === raw;
    const sync = async () => {
      if (busy || !navigator.onLine || !current()) return;
      busy = true;
      window.clearTimeout(retry);
      try {
        let payload;
        try { payload = JSON.parse(raw); }
        catch { remove(key, raw); return; }
        const save: Save = payload?.save;
        if (payload?.userId !== userId || save?.familyId !== activeFamilyId ||
          !save.data || typeof save.data !== 'object' || Array.isArray(save.data) ||
          !Object.entries(save.data).every(([k, v]) => /^\d+-\d+$/.test(k) && typeof v === 'string')) {
          remove(key, raw);
          return;
        }
        const headers = { Authorization: 'Bearer ' + token };
        // Confirm current membership and Premium before sending any text.
        const check = await fetch('/api/family-books?familyId=' + encodeURIComponent(activeFamilyId), {
          signal, headers, cache: 'no-store',
        });
        if (!current()) return;
        let response = check;
        if (check.ok) {
          const result = await check.json();
          if (!Array.isArray(result.books)) throw new Error();
          if (!current() || !navigator.onLine) return;
          const mine = result.books.find((book: { authorId: string }) => book.authorId === userId);
          // A dropped response may hide a successful write. Never repeat it or
          // silently rebase an offline draft onto another device's changes.
          if (mine?.updatedAt && sameBook(mine.data, save.data)) {
            rememberRevision(scope, mine.updatedAt);
            remove(key, raw);
            return;
          }
          if ((mine?.updatedAt ?? null) !== save.expectedUpdatedAt) {
            remove(key, raw);
            showNotif(lang === 'fr' ? 'Livre modifié ailleurs. Vérifie ton brouillon.' : 'Book changed elsewhere. Review your draft.', '#FFB347');
            return;
          }
          response = await fetch('/api/family-books', {
            signal, method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(save),
          });
        }
        if (!current()) return;
        if ([401, 408, 429].includes(response.status) || response.status >= 500) throw new Error();
        const result = await response.json();
        if (!current()) return;
        if (response.ok && (result.book?.authorId !== userId || !result.book.updatedAt ||
          !sameBook(result.book.data, save.data))) throw new Error();
        // An explicit refusal or stale revision requires a new user decision.
        // The separate local draft survives, only the send request is removed.
        if (response.ok) rememberRevision(scope, result.book.updatedAt);
        remove(key, raw);
        if (response.ok) {
          showNotif(lang === 'fr' ? 'Livre synchronisé avec la famille' : 'Book synced with family', '#00FFD1');
        } else {
          showNotif(lang === 'fr' ? 'Livre non envoyé. Vérifie ton brouillon.' : 'Book not sent. Review your draft.', '#FFB347');
          if (response.status === 403 && result.error === 'Premium required') void refreshPremium();
        }
      } catch {
        if (current()) retry = window.setTimeout(sync, 30000);
      } finally { busy = false; }
    };
    window.addEventListener('online', sync);
    void sync();
    return () => {
      controller.abort();
      window.clearTimeout(retry);
      window.removeEventListener('online', sync);
    };
  }, [raw, key, scope, token, userId, activeFamilyId, familyVerified, premium, refreshPremium, showNotif, lang]);
  return null;
}
