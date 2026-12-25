import { supabase } from './supabase';
import { draftStorage, draftStatus, flushDrafts, importDrafts, readBlob } from './vault';
import { extension, kinds, mediaKey, type Kind } from './messageMediaDraft';
import { hasUnsavedFile } from './messageSync';
import {validAtlasEntries} from './atlasEntry';

// v1: magic, 16-byte salt, 12-byte IV, then one authenticated ciphertext.
// The encrypted part contains a length-prefixed JSON manifest and raw files.
// Only local author data is portable. Never import a queued network operation.
const utf8 = new TextEncoder();
const magic = utf8.encode('LCBK0001');
const maxBytes = 64 * 1024 * 1024;
const sections = ['message-draft', 'book', 'mural', 'origins', 'atlas', 'challenges', 'pacte'] as const;
const queues = ['pending-tree', 'pending-journey', 'book-send'] as const;
type Section = typeof sections[number];
type Content = Partial<Record<Section, string>>;
type Attachment = { kind: Kind; type: string; size: number };
const keyFor = (section: string, scope: string) => 'legacychain-' + section + '-' + scope;

function valid(ok: unknown): asserts ok {
  if (!ok) throw new Error('INVALID');
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function parse(text: string): unknown {
  try { return JSON.parse(text); } catch { throw new Error('INVALID'); }
}

async function passwordKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  valid(Array.from(password.trim()).length >= 12);
  const material = await crypto.subtle.importKey('raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2', hash:'SHA-256', salt, iterations:600000}, material,
    {name:'AES-GCM', length:256}, false, ['encrypt', 'decrypt'],
  );
}

async function verifyAccount(userId: string, familyId: string) {
  if (!navigator.onLine) throw new Error('NETWORK');
  if (!userId || !familyId) throw new Error('SESSION');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = window.setTimeout(cancel, 15000);
  window.addEventListener('offline', cancel);
  try {
    // Session lookup may itself wait for a token refresh. Bound both network steps.
    const interrupted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(new Error('NETWORK')), {once:true});
    });
    const activeToken = async () => {
      const {data,error} = await Promise.race([supabase.auth.getSession(),interrupted]);
      if (error?.name === 'AuthRetryableFetchError') throw new Error('NETWORK');
      if (error || data.session?.user.id !== userId || !data.session.access_token) throw new Error('SESSION');
      return data.session.access_token;
    };
    const token = await activeToken();
    const response = await fetch('/api/families', {
      cache:'no-store', redirect:'error', referrerPolicy:'no-referrer',
      headers:{Authorization:'Bearer ' + token}, signal:controller.signal,
    }).catch(() => null);
    if (!response || response.status >= 500) throw new Error('NETWORK');
    if (!response.ok) throw new Error('SESSION');
    const result = await response.json().catch(() => null);
    if (!Array.isArray(result?.families)) throw new Error('NETWORK');
    if (!result.families.some((row: {family?: {id:string}}) => row?.family?.id === familyId)) {
      throw new Error('SESSION');
    }
    // A sign-out or account switch in another tab invalidates an in-flight check.
    if (await activeToken() !== token) throw new Error('SESSION');
  } finally {
    window.clearTimeout(timeout);
    window.removeEventListener('offline', cancel);
  }
}

function checkPending(scope: string) {
  for (const name of queues) {
    const id = keyFor(name, scope);
    if (draftStatus(id) !== 'ready') throw new Error('STORAGE');
    if (draftStorage.getItem(id) !== null) throw new Error('PENDING');
  }
  const messageKey = keyFor('message-draft', scope);
  const raw = draftStorage.getItem(messageKey);
  const entry = raw && parse(raw);
  if (hasUnsavedFile(messageKey) || (object(entry) && entry.send)) throw new Error('PENDING');
}

async function prepareDrafts(scope: string) {
  // A failed write for a different profile must not affect this backup.
  const ids = [...sections, ...queues].map(name => keyFor(name, scope));
  await flushDrafts(ids).catch(() => { throw new Error('STORAGE'); });
  checkPending(scope);
}

// Even an authenticated file can be provided by someone else. Restrict its
// contents to the data structures used by the editors, never arbitrary keys.
function validate(values: unknown, userId: string, familyId: string): asserts values is Content {
  valid(object(values) && Object.keys(values).length);
  for (const [section, text] of Object.entries(values)) {
    valid(sections.includes(section as Section) && typeof text === 'string');
    if (section === 'mural') {
      valid(text.startsWith('data:image/png;base64,iVBORw0KGgo'));
      continue;
    }
    const data = parse(text);
    switch (section) {
      case 'message-draft': {
        valid(object(data) && data.userId === userId && data.familyId === familyId && !('send' in data));
        valid(Object.keys(data).every(field => ['userId','familyId','draft'].includes(field)));
        const draft = data.draft;
        const fields = ['msgText','msgType','babyName','babyDob','capName','capDate','unlockYr','emo'];
        valid(object(draft) && fields.every(k => typeof draft[k] === 'string'));
        valid(Object.entries(draft).every(([k, v]) =>
          fields.includes(k) || (kinds.includes(k as Kind) && typeof v === 'string' && /^[a-f0-9-]{36}$/.test(v))));
        valid(['standard','birth','capsule'].includes(String(draft.msgType)));
        break;
      }
      case 'book':
        valid(object(data) && Object.entries(data).every(([k,v]) => /^\d+-\d+$/.test(k) && typeof v === 'string'));
        break;
      case 'origins':
        valid(Array.isArray(data) && data.every(row => object(row) && typeof row.c === 'string' && Number.isFinite(row.p)));
        break;
      case 'atlas':
        valid(validAtlasEntries(data));
        break;
      case 'pacte':
        valid(typeof data === 'boolean');
        break;
      case 'challenges':
        valid(Array.isArray(data) && data.every(c => object(c) && typeof c.id === 'string' && typeof c.q === 'string'
          && Array.isArray(c.ans) && c.ans.every(a => object(a) && typeof a.a === 'string'
            && typeof a.text === 'string' && Number.isFinite(a.y))));
    }
  }
}

function attachments(values: Content) {
  const message = values['message-draft'];
  const draft: Partial<Record<Kind,string>> = message ? JSON.parse(message).draft : {};
  return kinds.filter(kind => draft[kind]).map(kind => ({kind, id: draft[kind]}));
}

export async function createBackup(userId: string, familyId: string, password: string) {
  const scope = JSON.stringify([userId, familyId]);
  await verifyAccount(userId, familyId);
  await prepareDrafts(scope);
  const values: Content = {};
  for (const section of sections) {
    const id = keyFor(section, scope);
    if (draftStatus(id) !== 'ready') throw new Error('STORAGE');
    const value = draftStorage.getItem(id);
    if (value !== null) values[section] = value;
  }
  if (!Object.keys(values).length) throw new Error('EMPTY');
  validate(values, userId, familyId);
  const files: Attachment[] = [];
  const parts: Blob[] = [];
  for (const {kind,id} of attachments(values)) {
    const file = await readBlob(mediaKey(userId, familyId, kind, id)).catch(() => null);
    if (!file || !extension(kind,file)) throw new Error('STORAGE');
    files.push({kind, size:file.size, type:file.type});
    parts.push(file);
  }
  const manifest = utf8.encode(JSON.stringify({values, files}));
  const size = new ArrayBuffer(4);
  new DataView(size).setUint32(0, manifest.length);
  if (56 + manifest.byteLength + parts.reduce((total,file) => total + file.size,0) > maxBytes) throw new Error('SIZE');
  const contents = new Blob([size, manifest, ...parts]);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const derived = await passwordKey(password,salt);
  const cipher = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:utf8.encode(scope)},
    derived, await contents.arrayBuffer());
  checkPending(scope);
  if (sections.some(section => draftStorage.getItem(keyFor(section, scope)) !== (values[section] ?? null))) {
    throw new Error('PENDING');
  }
  return new Blob([magic,salt,iv,cipher], {type:'application/octet-stream'});
}

export async function restoreBackup(userId: string, familyId: string, password: string, file: File,
  current: () => boolean = () => true) {
  if (file.size > maxBytes) throw new Error('SIZE');
  valid(file.size > 52);
  const scope = JSON.stringify([userId, familyId]);
  const header = new Uint8Array(await file.slice(0,36).arrayBuffer());
  valid(magic.every((b,i) => b === header[i]));
  const derived = await passwordKey(password,header.slice(8,24));
  const bytes = await crypto.subtle.decrypt({ name:'AES-GCM', iv:header.slice(24), additionalData:utf8.encode(scope) },
    derived, await file.slice(36).arrayBuffer()).catch(() => { throw new Error('INVALID'); });
  valid(bytes.byteLength >= 4);
  let offset = 4 + new DataView(bytes).getUint32(0);
  valid(offset <= bytes.byteLength);
  const manifest = parse(new TextDecoder().decode(new Uint8Array(bytes,4,offset-4)));
  valid(object(manifest) && Array.isArray(manifest.files));
  const {values,files} = manifest;
  validate(values,userId,familyId);
  const expected = attachments(values);
  valid(expected.length === files.length);
  const entries = new Map<string,string | {bytes:Uint8Array<ArrayBuffer>; type:string}>();
  for (const [i,{kind,id}] of expected.entries()) {
    const meta = files[i];
    valid(object(meta) && meta.kind === kind && typeof meta.type === 'string' &&
      typeof meta.size === 'number' && Number.isSafeInteger(meta.size) && meta.size > 0 && offset + meta.size <= bytes.byteLength);
    valid(extension(kind,{size:meta.size,type:meta.type}));
    // Seal a view over the decrypted file without copying each media attachment twice.
    entries.set(mediaKey(userId,familyId,kind,id),{bytes:new Uint8Array(bytes,offset,meta.size),type:meta.type});
    offset += meta.size;
  }
  valid(offset === bytes.byteLength);
  for (const [section,value] of Object.entries(values)) entries.set(keyFor(section,scope),value);
  await verifyAccount(userId,familyId);
  await prepareDrafts(scope);
  try {
    await importDrafts(entries, () => current() && navigator.onLine);
  } catch (error) {
    if (!navigator.onLine && error instanceof Error && error.message === 'SESSION') throw new Error('NETWORK');
    if (error instanceof Error && ['SESSION','CONFLICT'].includes(error.message)) throw error;
    throw new Error('STORAGE');
  }
  return Object.keys(values).length;
}
