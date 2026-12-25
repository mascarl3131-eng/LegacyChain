import { draftStorage } from './vault';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { useStore } from '@/lib/store';
import { t } from '@/lib/i18n';

type Kind = 'tree' | 'journey';
type Draft = { scope: string; payload: Record<string, unknown>; revision: string | null; conflict?: boolean };
const changed = 'family-draft-change';
function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(changed, update);
    window.removeEventListener('storage', update);
  };
}
function read(key: string) {
  try { return key ? draftStorage.getItem(key) : null; } catch { return null; }
}
function decode(raw: string | null, key: string): Draft | null {
  try {
    const draft = raw && JSON.parse(raw);
    if (draft?.scope !== key || !(draft.revision === null || typeof draft.revision === 'string')) return null;
    const data = draft.payload;
    const valid = key.startsWith('legacychain-pending-tree-')
      ? Array.isArray(data?.nodes) && Array.isArray(data?.links)
      : Array.isArray(data?.items);
    return valid ? draft : null;
  } catch { return null; }
}
function persist(key: string, draft: Draft | null) {
  if (draft) draftStorage.setItem(key, JSON.stringify(draft));
  else draftStorage.removeItem(key);
  window.dispatchEvent(new Event(changed));
}

export function useFamilyDraft(kind: Kind) {
  const { session, activeFamilyId, showNotif, lang } = useStore();
  const key = session && activeFamilyId ? 'legacychain-pending-' + kind + '-' + JSON.stringify([session.user.id, activeFamilyId]) : '';
  const raw = useSyncExternalStore(subscribe, () => read(key));
  const draft = decode(raw, key);
  const last = useRef(raw);
  const acknowledged = useRef<string | null>(null);
  useEffect(() => {
    const ack = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail.key !== key || last.current !== detail.previous) return;
      acknowledged.current = detail.revision;
      last.current = detail.next;
    };
    window.addEventListener('family-draft-ack', ack);
    return () => window.removeEventListener('family-draft-ack', ack);
  }, [key]);
  function save(payload: Draft['payload'], revision: string | null) {
    if (!key) return false;
    try {
      if (last.current !== read(key)) {
        showNotif(lang === 'fr' ? 'Brouillon modifié ailleurs. Rouvrez cet onglet avant de modifier.' : 'Draft changed elsewhere. Reopen this section before editing.', '#FFBB66');
        return false;
      }
      const previous = decode(last.current, key);
      const next = previous ? { ...previous, payload } : { scope: key, payload, revision: acknowledged.current ?? revision };
      persist(key, next);
      last.current = JSON.stringify(next);
      return true;
    } catch {
      showNotif(lang === 'fr' ? 'Stockage indisponible. Modifications non enregistrées.' : 'Storage unavailable. Changes were not saved.', '#FFBB66');
      return false;
    }
  }
  function discard() {
    if (key && raw && raw === read(key) && window.confirm(lang === 'fr' ? 'Supprimer ce brouillon et charger la version familiale ?' : 'Discard this draft and load the family version?')) {
      last.current = null;
      acknowledged.current = null;
      persist(key, null);
    }
  }
  const loaded = useCallback(() => {
    last.current = null;
    acknowledged.current = null;
  }, []);
  return { key, draft, raw, save, discard, loaded, acknowledged };
}

function useDelivery(kind: Kind) {
  const { session, activeFamilyId, familyVerified, lang, showNotif } = useStore();
  const token = session?.access_token;
  const { key } = useFamilyDraft(kind);
  useEffect(() => {
    if (!key || !token || !familyVerified || !activeFamilyId) return;
    let timer: number;
    let busy = false;
    let stopped = false;
    const schedule = () => {
      if (stopped || busy) return;
      clearTimeout(timer);
      timer = window.setTimeout(deliver, 450);
    };
    async function deliver() {
      const raw = read(key);
      const draft = decode(raw, key);
      if (!draft || draft.conflict || stopped || !navigator.onLine) return;
      busy = true;
      let retry = false;
      try {
        const response = await fetch('/api/family-' + kind, {
          method: 'PUT',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...draft.payload, familyId: activeFamilyId, expectedUpdatedAt: draft.revision }),
        });
        const latest = decode(read(key), key);
        if (!latest || latest.revision !== draft.revision) return;
        if (response.status === 409) {
          const check = await fetch('/api/family-' + kind + '?familyId=' + encodeURIComponent(activeFamilyId!), {
            headers: {Authorization: 'Bearer ' + token}, cache: 'no-store',
          });
          if (!check.ok) throw new Error();
          const remote = await check.json();
          if (read(key) !== raw) return;
          if (Object.keys(draft.payload).every(field => JSON.stringify(remote[field]) === JSON.stringify(draft.payload[field]))) {
            persist(key, null);
          } else persist(key, { ...latest, conflict: true });
          return;
        }
        if (!response.ok) {
          retry = response.status >= 500 || response.status === 429;
          if (!stopped) showNotif(t('familyCloudError', lang), '#FFBB66');
          return;
        }
        const data = await response.json();
        const current = decode(read(key), key);
        if (!current || current.revision !== draft.revision) return;
        if (!data.ok || !data.updatedAt) throw new Error('Missing revision');
        const previous = read(key);
        const next = raw === previous ? null : { ...current, revision: data.updatedAt };
        persist(key, next);
        window.dispatchEvent(new CustomEvent('family-draft-ack', {
          detail: {key, previous, revision: data.updatedAt, next: next && JSON.stringify(next)},
        }));
      } catch {
        retry = true;
      } finally {
        busy = false;
        if (!stopped && retry) timer = window.setTimeout(deliver, 10000);
        else if (raw !== read(key)) schedule();
      }
    }
    schedule();
    const unsubscribe = subscribe(schedule);
    return () => { stopped = true; clearTimeout(timer); unsubscribe(); };
  }, [activeFamilyId, familyVerified, key, kind, token, lang, showNotif]);
}

export function FamilySync() {
  useDelivery('tree');
  useDelivery('journey');
  return null;
}
