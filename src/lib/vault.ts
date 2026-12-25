// The browser keeps the non-exportable key. This protects stored content,
// not a compromised origin or someone controlling the unlocked browser.
type Sealed = { iv: Uint8Array<ArrayBuffer>; cipher: ArrayBuffer; type: string };
const encoder = new TextEncoder();
const cache = new Map<string, string>();
const damaged = new Set<string>();
const pending = new Map<string, number>();
const failed = new Set<string>();
const changedElsewhere = new Set<string>();
const replacedMedia = new Map<string, Set<string>>();
let db: IDBDatabase;
let key: CryptoKey;
let ready = false;
let opening: Promise<void> | undefined;
let channel: BroadcastChannel | undefined;
let tail = Promise.resolve();
const legacy = /^legacychain-(?:book-|message-draft-|pending-(?:tree|journey)-|life-journey-|guest-tree$|mural-|origins-|atlas-|challenges|pacte|humanity-msgs$|active-family-)/;

function request<T>(operation: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}
function commit(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('Vault write aborted'));
  });
}
async function loadKey(name: string, generate: () => Promise<CryptoKey>): Promise<CryptoKey> {
  const existing = await request(db.transaction('keys').objectStore('keys').get(name));
  if (existing) return existing;
  // Read and install within one transaction so two first visits share one key.
  const candidate = await generate();
  const tx = db.transaction('keys', 'readwrite');
  const completed = commit(tx);
  const keys = tx.objectStore('keys');
  const get = keys.get(name);
  get.onsuccess = () => {
    if (!get.result) keys.add(candidate, name);
  };
  await completed;
  return get.result ?? candidate;
}

// Guest journeys used a surname in the IndexedDB key. Keep the same logical
// separation while using a device-specific opaque identifier on disk.
async function guestIndex(familyName: string) {
  const indexKey = await loadKey('guest-index', () =>
    crypto.subtle.generateKey({name:'HMAC', hash:'SHA-256'}, false, ['sign']));
  const tag = await crypto.subtle.sign('HMAC', indexKey, encoder.encode(familyName));
  return 'legacychain-life-journey-guest-' + Array.from(new Uint8Array(tag), b=>b.toString(16).padStart(2,'0')).join('');
}

export async function guestJourneyKey(familyName: string) {
  if (!ready) throw new Error('Draft storage unavailable');
  const id = await guestIndex(familyName);
  if (!cache.has(id)) await refresh(id);
  const oldId = 'legacychain-life-journey-' + JSON.stringify(['guest',null,familyName]);
  if (damaged.has(id) || (!cache.has(id) && (cache.has(oldId) || damaged.has(oldId)))) {
    throw new Error('Guest journey migration incomplete');
  }
  return id;
}

const namedGuest = 'legacychain-life-journey-["guest",null,';
async function migrateGuestJourney(oldId: string) {
  const archived = oldId.startsWith('archive-');
  const [, , name] = JSON.parse(oldId.slice(oldId.indexOf('[')));
  if (typeof name !== 'string') return;
  const primary = await guestIndex(name);
  const conflict = cache.has(primary) || damaged.has(primary);
  const id = archived || conflict ? 'archive-' + primary + '-' + crypto.randomUUID() : primary;
  const old: Sealed = await request(db.transaction('records').objectStore('records').get(oldId));
  if (!old) return refresh(primary);
  const bytes = await crypto.subtle.decrypt(params(oldId,old.type,old.iv),key,old.cipher);
  const sealed = await seal(id,bytes,'');
  const tx = db.transaction('records','readwrite');
  const done = commit(tx);
  const store = tx.objectStore('records');
  const check = store.get(oldId);
  check.onsuccess = () => {
    const latest: Sealed | undefined = check.result;
    if (!latest || !old.iv.every((byte,i) => latest.iv[i] === byte)) return tx.abort();
    store.add(sealed,id);
    store.delete(oldId);
  };
  await done;
  if (id === primary) cache.set(id,new TextDecoder().decode(bytes));
  else if (!archived) warn();
  cache.delete(oldId);
}
function params(id: string, type: string, iv: Sealed['iv']) {
  return { name:'AES-GCM', iv, additionalData:encoder.encode(JSON.stringify([1,id,type])) };
}
async function seal(id: string, bytes: BufferSource, type: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(params(id, type, iv), key, bytes);
  return { iv, cipher, type };
}
async function write(id: string, bytes: ArrayBuffer | null, type = '', obsolete: string[] = []) {
  const record = bytes ? await seal(id, bytes, type) : undefined;
  const tx = db.transaction('records', 'readwrite');
  const done = commit(tx);
  const store = tx.objectStore('records');
  try {
    if (record) store.put(record, id);
    else store.delete(id);
    for (const media of obsolete) store.delete(media);
  } catch (error) {
    // A synchronous request error can coincide with an asynchronous abort.
    // Roll back the whole transaction and consume its completion either way.
    try { tx.abort(); } catch { /* already aborted */ }
    await done.catch(() => undefined);
    throw error;
  }
  await done;
}
async function read(id: string) {
  const record: Sealed | undefined = await request(db.transaction('records').objectStore('records').get(id));
  if (!record) return null;
  const { type, iv, cipher } = record;
  const bytes = await crypto.subtle.decrypt(params(id, type, iv), key, cipher);
  return { type, bytes };
}
function warn(recoverable = false) {
  window.dispatchEvent(new CustomEvent('legacychain-vault-error', { detail: recoverable }));
}
async function refresh(id: string) {
  try {
    const result = await read(id);
    if (pending.has(id) || failed.has(id)) {
      if (failed.has(id)) changedElsewhere.add(id);
      return;
    }
    if (result) cache.set(id, new TextDecoder().decode(result.bytes));
    else cache.delete(id);
    damaged.delete(id);
  } catch {
    damaged.add(id);
    cache.delete(id);
    warn();
  }
}
async function initialize() {
  const open = indexedDB.open('legacychain-vault', 1);
  open.onupgradeneeded = () => {
    open.result.createObjectStore('keys');
    open.result.createObjectStore('records');
  };
  db = await request(open);
  key = await loadKey('device', () =>
    crypto.subtle.generateKey({name:'AES-GCM', length:256}, false, ['encrypt','decrypt']));
  const ids = await request(db.transaction('records').objectStore('records').getAllKeys());
  // Limit concurrent reads and decryption buffers on memory-constrained phones.
  const textKeys = ids.filter((id): id is string => typeof id === 'string' && legacy.test(id));
  for (let index = 0; index < textKeys.length; index += 8) {
    await Promise.all(textKeys.slice(index, index + 8).map(refresh));
  }
  for (const id of Object.keys(localStorage).filter(id => legacy.test(id))) {
    const value = localStorage.getItem(id);
    if (value === null || damaged.has(id)) continue;
    try {
      if (!cache.has(id)) {
        await write(id, encoder.encode(value).buffer);
        cache.set(id, value);
      } else if (cache.get(id) !== value) {
        // Preserve a divergent legacy copy without superseding a newer draft.
        const archiveId = id.startsWith(namedGuest) ? 'archive-guest-' + crypto.randomUUID() : 'archive-' + id;
        await write(archiveId, encoder.encode(value).buffer);
        warn();
      }
      if (localStorage.getItem(id) === value) localStorage.removeItem(id);
    } catch { damaged.add(id); warn(); }
  }
  const archives = ids.filter((id): id is string => typeof id === 'string' && id.startsWith('archive-' + namedGuest));
  for (const id of [...cache.keys(), ...archives]) {
    if (!id.startsWith(namedGuest) && !id.startsWith('archive-' + namedGuest)) continue;
    try { await migrateGuestJourney(id); }
    catch { warn(); }
  }
  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel('legacychain-draft-updates');
    channel.onmessage = async ({data}) => {
      if (typeof data !== 'string' || !legacy.test(data)) return;
      await refresh(data);
      window.dispatchEvent(new StorageEvent('storage', { key:data }));
    };
  }
  ready = true;
}
export function openVault() {
  return opening ??= initialize();
}
function change(id: string, value: string | null, replaced?: string) {
  if (!ready || !legacy.test(id) || damaged.has(id)) throw new Error('Draft storage unavailable');
  if (cache.get(id) === value && !failed.has(id)) return;
  if (replaced) {
    checkMedia(replaced, id);
    const obsolete = replacedMedia.get(id) ?? new Set<string>();
    obsolete.add(replaced);
    replacedMedia.set(id, obsolete);
  }
  if (value === null) cache.delete(id);
  else cache.set(id, value);
  pending.set(id, (pending.get(id) ?? 0) + 1);
  tail = tail.then(async () => {
    try {
      // Skip superseded keystrokes while a previous IndexedDB commit was busy.
      if ((pending.get(id) ?? 0) > 1) return;
      if (changedElsewhere.has(id)) throw new Error('Draft changed in another tab');
      // Remove replaced files only in the transaction committing their replacement.
      const obsolete = Array.from(replacedMedia.get(id) ?? []);
      await write(id, value === null ? null : encoder.encode(value).buffer, '', obsolete);
      const files = replacedMedia.get(id);
      for (const file of obsolete) files?.delete(file);
      if (!files?.size) replacedMedia.delete(id);
      failed.delete(id);
      channel?.postMessage(id);
    } catch {
      failed.add(id);
      warn(true);
    } finally {
      const count = (pending.get(id) ?? 1) - 1;
      if (count) pending.set(id, count);
      else pending.delete(id);
      if (!count) window.dispatchEvent(new Event('legacychain-vault-status'));
    }
  });
}
export function needsRecovery() {
  return failed.size > 0;
}
export async function retryDrafts() {
  // Retry the latest in-memory value, never an older queued edit.
  for (const id of failed) {
    if (!pending.has(id) && !changedElsewhere.has(id)) change(id, cache.get(id) ?? null);
  }
  await flushDrafts();
}
export const draftStorage = {
  getItem: (id: string) => cache.get(id) ?? null,
  setItem: (id: string, value: string, replaced?: string) => change(id, value, replaced),
  removeItem: (id: string, replaced?: string) => change(id, null, replaced),
};
export function draftStatus(id: string) {
  return pending.has(id) ? "saving" : failed.has(id) || damaged.has(id) ? "failed" : "ready";
}
export async function flushDrafts(selection?: string | readonly string[]) {
  const ids = typeof selection === 'string' ? [selection] : selection;
  do { await tail; } while (ids ? ids.some(id => pending.has(id)) : pending.size);
  if (ids ? ids.some(id => failed.has(id)) : failed.size) throw new Error('Draft write failed');
}
function checkMedia(id: string, draftId?: string) {
  const prefix = 'legacychain-media-';
  if (!ready || !id.startsWith(prefix)) throw new Error('Invalid media storage');
  if (draftId !== undefined) {
    // Replacing an attachment may only delete files of this author and family.
    const parts: unknown = JSON.parse(id.slice(prefix.length));
    if (!Array.isArray(parts) || parts.length !== 4 ||
        draftId !== 'legacychain-message-draft-' + JSON.stringify(parts.slice(0, 2))) {
      throw new Error('Invalid media scope');
    }
  }
}
export async function saveBlob(id: string, blob: Blob) {
  checkMedia(id);
  await write(id, await blob.arrayBuffer(), blob.type);
}
export async function readBlob(id: string) {
  checkMedia(id);
  const result = await read(id);
  return result ? new Blob([result.bytes], {type: result.type}) : null;
}
export async function deleteBlob(id: string) {
  checkMedia(id);
  await write(id, null);
}

// Encrypt before opening the transaction. IndexedDB may close a transaction
// while Web Crypto is awaited. add() prevents overwriting even in another tab.
export async function importDrafts(entries: Map<string, string | {bytes:Uint8Array<ArrayBuffer>; type:string}>, current: () => boolean) {
  if (!ready) throw new Error('STORAGE');
  const records = new Map<string, Sealed>();
  for (const [id, value] of entries) {
    if (!current()) throw new Error('SESSION');
    if (typeof value === 'string') {
      if (!legacy.test(id)) throw new Error('INVALID');
      records.set(id, await seal(id, encoder.encode(value).buffer, ''));
    } else {
      checkMedia(id);
      records.set(id, await seal(id, value.bytes, value.type));
    }
  }
  if (!current()) throw new Error('SESSION');
  for (const id of entries.keys()) {
    if (cache.has(id) || pending.has(id) || failed.has(id) || damaged.has(id)) throw new Error('CONFLICT');
  }
  const tx = db.transaction('records', 'readwrite', {durability:'strict'});
  const done = commit(tx);
  const store = tx.objectStore('records');
  try {
    for (const [id, record] of records) store.add(record, id);
    await done;
  } catch (error) {
    try { tx.abort(); } catch { /* transaction already ended */ }
    await done.catch(() => undefined);
    throw new Error(error instanceof DOMException && error.name === 'ConstraintError' ? 'CONFLICT' : 'STORAGE');
  }
  for (const [id, value] of entries) {
    if (typeof value === 'string') {
      cache.set(id, value);
      channel?.postMessage(id);
    }
  }
}
window.addEventListener('beforeunload', event => {
  if (pending.size || failed.size) event.preventDefault();
});
