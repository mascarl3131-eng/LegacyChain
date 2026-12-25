import { useEffect, useState, useSyncExternalStore } from 'react';
import { useStore } from './store';
import { useOnline } from './connectivity';
import { t } from './i18n';
import { draftStorage, draftStatus, flushDrafts, saveBlob, deleteBlob } from './vault';
import { kinds, type Kind, mediaKey, usePreview, uploadAttachment, AttachmentError } from './messageMediaDraft';
import { supabase } from './supabase';

const blank = {
  msgText: '', msgType: 'standard', babyName: '', babyDob: '',
  capName: '', capDate: '', unlockYr: '', emo: 'hope',
};
type Draft = typeof blank & Partial<Record<Kind, string>>;
type Request = { id: string; authorName: string; started?: boolean };
type Entry = { userId: string; familyId: string; draft: Draft; send?: Request };
const changed = 'legacychain-message-change';
const unsavedFiles = new Map<string, {kind: Kind; blob: Blob}>();
const writingFiles = new Set<string>();
const recording = new Set<string>();
let currentOwner = '';
// eslint-disable-next-line react-refresh/only-export-components
export function hasUnsavedFile(key: string) {
  return unsavedFiles.has(key) || writingFiles.has(key) || recording.has(key);
}

const progress = new Map<string, string>();
function report(id: string, value: string) {
  if (value) progress.set(id, value);
  else progress.delete(id);
  window.dispatchEvent(new Event(changed));
}

function subscribe(update: () => void) {
  window.addEventListener(changed, update);
  window.addEventListener('legacychain-vault-status', update);
  window.addEventListener('storage', update);
  return () => {
    window.removeEventListener(changed, update);
    window.removeEventListener('legacychain-vault-status', update);
    window.removeEventListener('storage', update);
  };
}

function read(key: string) {
  try { return key ? draftStorage.getItem(key) : null; }
  catch { return null; }
}

function parse(raw: string | null, userId: string, familyId: string): Entry | null {
  if (!raw) return null;
  try {
    const entry = JSON.parse(raw);
    if (entry.userId !== userId || entry.familyId !== familyId ||
      !Object.keys(blank).every(field => typeof entry.draft?.[field] === 'string') ||
      kinds.some(kind => entry.draft[kind] !== undefined && typeof entry.draft[kind] !== 'string') ||
      (entry.send && (typeof entry.send.id !== 'string' || !entry.send.id ||
        typeof entry.send.authorName !== 'string'))) return null;
    return entry;
  } catch { return null; }
}

function replace(key: string, raw: string | null, entry: Entry | null, replaced?: string) {
  if (!key || read(key) !== raw) return false;
  try {
    if (entry) draftStorage.setItem(key, JSON.stringify(entry), replaced);
    else draftStorage.removeItem(key, replaced);
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}

function isEmpty(draft: Draft) {
  return !kinds.some(kind => draft[kind]) && !draft.msgText && !draft.babyName && !draft.babyDob &&
    !draft.capName && !draft.capDate && !draft.unlockYr && draft.msgType === 'standard' && draft.emo === 'hope';
}

function useEntry() {
  const { session, activeFamilyId } = useStore();
  const userId = session?.user.id ?? '';
  const familyId = activeFamilyId ?? '';
  const key = userId && familyId ? 'legacychain-message-draft-' + JSON.stringify([userId, familyId]) : '';
  const raw = useSyncExternalStore(subscribe, () => read(key));
  return { key, raw, userId, familyId };
}

// The app remounts the editor on account or family changes. Guest drafts and
// edits made when local storage is full stay in memory only.
// eslint-disable-next-line react-refresh/only-export-components
export function useMessageDraft(capturing = false) {
  const { key, raw, userId, familyId } = useEntry();
  useEffect(() => {
    if (!capturing || !key) return;
    recording.add(key);
    return () => { recording.delete(key); };
  }, [capturing, key]);
  const [temporary, setTemporary] = useState<Draft | null>(null);
  const entry = parse(raw, userId, familyId);
  const durability = useSyncExternalStore(subscribe, () => draftStatus(key));
  const pending = Boolean(entry?.send);
  const draft: Draft = temporary ?? entry?.draft ?? blank;
  const status = useSyncExternalStore(subscribe, () => progress.get(entry?.send?.id ?? '') ?? '');
  const [savingMedia, setSavingMedia] = useState(false);
  const unsaved = useSyncExternalStore(subscribe, () => unsavedFiles.get(key));
  function setUnsaved(file: {kind: Kind; blob: Blob} | null) {
    if (currentOwner !== userId) return;
    if (file) unsavedFiles.set(key, file);
    else unsavedFiles.delete(key);
    window.dispatchEvent(new Event(changed));
  }
  const photo = usePreview(mediaKey(userId, familyId, 'photo', draft.photo));
  const audio = usePreview(mediaKey(userId, familyId, 'audio', draft.audio));
  const video = usePreview(mediaKey(userId, familyId, 'video', draft.video));

  async function attach(kind: Kind, blob: Blob | null) {
    if (!key || pending || savingMedia || temporary || writingFiles.has(key)) return false;
    writingFiles.add(key);
    setSavingMedia(true);
    const id = blob ? crypto.randomUUID() : undefined;
    const nextKey = mediaKey(userId, familyId, kind, id);
    let linked = false;
    try {
      if (blob) await saveBlob(nextKey, blob);
      if (currentOwner !== userId) throw new Error();
      // Text edits during recording must survive the asynchronous blob write.
      const latest = read(key);
      const saved = parse(latest, userId, familyId);
      if (saved?.send || (latest && !saved)) throw new Error();
      const previous = saved?.draft ?? blank;
      const next = { ...previous, [kind]: id };
      const previousKey = mediaKey(userId, familyId, kind, saved?.draft[kind]);
      linked = replace(key, latest, isEmpty(next) ? null : { userId, familyId, draft: next }, previousKey);
      if (!linked) throw new Error();
      setUnsaved(null);
      await flushDrafts(key);
      return true;
    } catch {
      if (!linked && nextKey) await deleteBlob(nextKey).catch(() => undefined);
      if (!linked && blob) setUnsaved({ kind, blob });
      return false;
    } finally {
      writingFiles.delete(key);
      setSavingMedia(false);
    }
  }

  function edit(patch: Partial<Draft>) {
    if (pending) return;
    const next = { ...draft, ...patch };
    setTemporary(replace(key, raw, isEmpty(next) ? null : { userId, familyId, draft: next }) ? null : next);
  }
  return {
    draft, edit, pending, status, attach, photo, audio, video,
    savingMedia: savingMedia || photo.loading || audio.loading || video.loading,
    mediaFailed: !!unsaved, missing: photo.missing || audio.missing || video.missing,
    retryMedia: () => unsaved && attach(unsaved.kind, unsaved.blob),
    discardMedia: () => setUnsaved(null),
    started: !!entry?.send?.started, local: !!key && !!entry && !temporary && durability === "ready", failed: !!key && (!!temporary || durability === "failed"),
    queue: (authorName: string) => !pending && !savingMedia && !unsaved && replace(key, raw, {
      userId, familyId, draft, send: { id: crypto.randomUUID(), authorName },
    }),
    cancel: () => pending && !entry?.send?.started && replace(key, raw, { userId, familyId, draft }),
    clear: () => { setTemporary(null); if (!pending) replace(key, raw, null); },
  };
}

export function MessageSync() {
  const { key, raw, userId, familyId } = useEntry();
  useEffect(() => {
    currentOwner = userId;
    const guard = (event: BeforeUnloadEvent) => {
      if (unsavedFiles.size) event.preventDefault();
    };
    window.addEventListener('beforeunload', guard);
    return () => {
      currentOwner = '';
      unsavedFiles.clear();
      window.removeEventListener('beforeunload', guard);
    };
  }, [userId]);
  const { session, familyVerified, lang, showNotif, setShowSubmitAnim, setMsgs } = useStore();
  const token = session?.access_token;
  const online = useOnline();
  useEffect(() => {
    if (!online || !familyVerified || !token || !key) return;
    const entry = parse(raw, userId, familyId);
    if (!entry?.send) return;
    const { send, draft } = entry;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && read(key) === raw;
    let retry = 0;
    async function sync() {
      if (!current() || !navigator.onLine) return;
      const paths: Partial<Record<Kind, string>> = {};
      const created: string[] = [];
      try {
        try { await flushDrafts(key); }
        catch {
          if (current()) replace(key, raw, { userId, familyId, draft });
          return;
        }
        if (!current()) return;
        if (draft.msgType === 'capsule' && (!draft.unlockYr || draft.capDate)) throw new AttachmentError();
        // Once a POST may have reached the service, cancellation could create
        // a second message on the next send. Persist the lock before uploading.
        if (!send.started) {
          if (!replace(key, raw, { userId, familyId, draft, send: { ...send, started: true } })) throw new Error();
          return;
        }
        const media = kinds.filter(kind => draft[kind]);
        for (const [index, kind] of media.entries()) {
          if (!current()) return;
          report(send.id, (index + 1) + '/' + media.length);
          const upload = await uploadAttachment(kind, mediaKey(userId, familyId, kind, draft[kind]),
            familyId + '/' + userId, send.id, current);
          paths[kind] = upload.path;
          if (upload.created) created.push(upload.path);
        }
        if (!current()) return;
        report(send.id, 'sending');
        const response = await fetch('/api/family-messages', {
          method: 'POST', signal: controller.signal,
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestId: send.id, familyId, authorName: send.authorName, message: draft.msgType === 'capsule' && draft.capName.trim()
              ? draft.capName.trim() + '\n' + draft.msgText.trim() : draft.msgText.trim(),
            emotion: draft.emo, messageType: draft.msgType, unlockYear: draft.unlockYr || null,
            photoPath: paths.photo, audioPath: paths.audio, videoPath: paths.video,
            babyName: draft.msgType === 'birth' ? draft.babyName || null : null,
            adulthoodYear: draft.msgType === 'birth' && draft.babyDob
              ? new Date(draft.babyDob).getUTCFullYear() + 18 : null,
          }),
        });
        if (!current()) return;
        if ([400, 403, 409, 422].includes(response.status)) {
          if (response.status === 409) created.length = 0;
          throw new AttachmentError();
        }
        if (!response.ok || (await response.json()).id !== send.id) throw new Error();
        if (!current()) return;
        // A refresh failure must not turn a committed message into a retry.
        const refresh = await fetch('/api/family-messages?familyId=' + encodeURIComponent(familyId), {
          signal: controller.signal, headers: { Authorization: 'Bearer ' + token },
        }).catch(() => null);
        const result = refresh?.ok ? await refresh.json().catch(() => null) : null;
        if (!current() || !replace(key, raw, null)) return;
        if (Array.isArray(result?.messages)) setMsgs(result.messages);
        setShowSubmitAnim(true);
        showNotif(t('messageSealed', lang));
        await flushDrafts(key);
        await Promise.all(media.map(kind => deleteBlob(mediaKey(userId, familyId, kind, draft[kind]))));
      } catch (error) {
        if (!current()) return;
        if (error instanceof AttachmentError) {
          // Never delete a file from an earlier attempt. A lost response
          // could mean it is already linked to a committed message.
          if (created.length) await supabase.storage.from('family-media').remove(created).catch(() => undefined);
          if (!current()) return;
          if (replace(key, raw, { userId, familyId, draft })) showNotif(t('familyCloudError', lang), '#FFB347');
          return;
        }
        report(send.id, 'retry');
        retry = window.setTimeout(sync, 15000);
      }
    }
    void sync();
    return () => { controller.abort(); window.clearTimeout(retry); report(send.id, ''); };
  }, [key, raw, userId, familyId, token, online, familyVerified, lang, showNotif, setShowSubmitAnim, setMsgs]);
  return null;
}
