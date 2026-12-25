import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium, devices, webkit } from 'playwright';
import { preview } from 'vite';
import { stressRestore } from './restore-stress.mjs';

// Run against the production build with disposable browser profiles. The only
// application data passed between profiles is the file downloaded from the UI.
const port = 4296;
const origin = `http://127.0.0.1:${port}`;
const owner = '20000000-0000-4000-8000-000000000001';
const sibling = '20000000-0000-4000-8000-000000000002';
const family = '10000000-0000-4000-8000-000000000001';
const otherFamily = '10000000-0000-4000-8000-000000000002';
const original = 'Private memory at the lake — été 2025 🌊';
const newer = 'Newer private memory on the replacement phone';
const password = 'only for this local test 42';
const photo = await readFile('public/legacychain-icon-192.png');
const errors = [];
let browser;
let replacement;

async function phone(id, familyId = family, engine = browser, initial = []) {
  const context = await engine.newContext({
    ...devices[engine === browser ? 'Pixel 7' : 'iPhone 15'], serviceWorkers: 'block', locale: 'en-US',
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: 'legacychain-onboarding', value: '1' },
      { name: 'legacychain-theme-confirmed', value: '1' },
      ...initial,
    ] }] },
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === origin && url.pathname === '/api/admin-premium-preview' && req.method() === 'POST') {
      const visit = req.postDataJSON();
      assert.equal(visit.action, 'trackVisit');
      assert.deepEqual(Object.keys(visit).sort(), ['action', 'path', 'referrer', 'source']);
      return route.fulfill({ status: 204 });
    }
    if (!['GET', 'OPTIONS'].includes(req.method())) {
      errors.push(`Unexpected write: ${req.method()} ${url.pathname}`);
      return route.abort();
    }
    if (url.origin !== origin) {
      if (url.pathname === '/auth/v1/authorize') return route.fulfill({ contentType: 'text/html', body: 'Fixture' });
      if (url.pathname === '/rest/v1/premium_entitlements') return route.fulfill({ json: { status: 'active' } });
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === '/api/admin-premium-preview') return route.fulfill({ json: { active: false } });
    if (url.pathname === '/api/families') {
      return route.fulfill({ json: { families: [{ role: 'member', family: { id: familyId, name: 'Fixture' } }] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [], nodes: [], links: [], books: [] } });
    return req.headers().authorization ? route.abort() : route.continue();
  });
  const page = await context.newPage();
  // WebKit omits beacon bodies in intercepted requests. Exercise the app's
  // fetch fallback so the analytics payload can also be checked.
  await page.addInitScript(() => Object.defineProperty(navigator, 'sendBeacon', { value: undefined }));
  page.setDefaultTimeout(18000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin);
  await page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/auth/v1/authorize');
  const key = `sb-${new URL(page.url()).hostname.split('.')[0]}-auth-token`;
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const session = {
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, exp })}.fixture`,
    expires_at: exp, refresh_token: 'fixture', token_type: 'bearer',
    user: { id, email: `${id}@example.invalid`, aud: 'authenticated', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(({ origin, key, session }) => {
    if (location.origin === origin && !localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
  }, { origin, key, session });
  await page.goto(origin);
  await openEditor(page, '');
  return page;
}

const menu = page => page.getByRole('button', { name: 'Menu', exact: true }).click();
const editor = page => page.locator('.app-scroll-region textarea').first();
const saved = page => page.getByRole('status').filter({ hasText: 'Encrypted draft on this device' }).waitFor();
async function openEditor(page, value) {
  await menu(page);
  await page.locator('div[aria-hidden="false"]').getByRole('button', { name: /Family Legacy/ }).click();
  await editor(page).waitFor();
  await page.waitForFunction(text => document.querySelector('.app-scroll-region textarea')?.value === text, value);
}

async function checkPhoto(page) {
  const image = page.locator('.app-scroll-region img[src^="blob:"]').first();
  await image.waitFor();
  const bytes = await image.evaluate(async img => {
    await img.decode();
    return Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer()));
  });
  assert.ok(Buffer.from(bytes).equals(photo), 'Expected the original photo bytes');
  await saved(page);
}

async function recordingHashes(page) {
  const hashes = [];
  for (const tag of ['audio', 'video']) {
    hashes.push(await page.locator(`.app-scroll-region ${tag}[src^="blob:"]`).evaluate(async element => {
      const bytes = await (await fetch(element.src)).arrayBuffer();
      if (!bytes.byteLength) throw new Error('Empty recording');
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
    }));
  }
  await saved(page);
  return hashes;
}

// Inspect stored records without using the app's in-memory draft cache.
async function snapshot(page) {
  return page.evaluate(async secrets => {
    const read = req => new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = await read(indexedDB.open('legacychain-vault'));
    try {
      const store = db.transaction('records').objectStore('records');
      const [keys, rows] = await Promise.all([read(store.getAllKeys()), read(store.getAll())]);
      const raw = JSON.stringify([localStorage, sessionStorage, keys, rows]) +
        rows.map(row => new TextDecoder().decode(row.cipher)).join('');
      if (secrets.some(secret => raw.includes(secret))) throw new Error('Sensitive data in plaintext storage');
      const fingerprints = await Promise.all(rows.map(row => crypto.subtle.digest('SHA-256', row.cipher)));
      return keys.flatMap((key, index) => {
        if (!/^legacychain-(message-draft|media)-/.test(key)) return [];
        const { iv, cipher, type } = rows[index];
        if (iv.length !== 12 || cipher.byteLength <= 16) throw new Error('Missing encrypted record');
        return [{ key, type, iv: Array.from(iv), cipher: Array.from(new Uint8Array(fingerprints[index])) }];
      });
    } finally { db.close(); }
  }, [original, newer, password, 'data:image', photo.toString('base64')]);
}

async function openBackup(page) {
  await menu(page);
  await page.getByTestId('backup-open').click();
}

async function prepare(page, buffer, pass = password) {
  await openBackup(page);
  await page.getByTestId('backup-import-mode').click();
  await page.getByTestId('backup-file').setInputFiles(typeof buffer === 'string' ? buffer : {
    name: 'transfer.legacychain', mimeType: 'application/octet-stream', buffer,
  });
  await page.getByTestId('backup-password').fill(pass);
  return page.getByTestId('backup-submit');
}

async function restore(page, buffer, pass, expectedError) {
  const submit = await prepare(page, buffer, pass);
  if (expectedError) {
    const before = await snapshot(page);
    await submit.click();
    const alert = page.getByTestId('backup-error');
    await alert.waitFor();
    assert.match(await alert.getAttribute('data-code'), expectedError);
    assert.deepEqual(await snapshot(page), before, 'Rejected restore changed the vault');
    await page.reload();
  } else {
    await Promise.all([page.waitForEvent('domcontentloaded'), submit.click()]);
  }
}

const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
try {
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const scope = JSON.stringify([owner,family]);
  const initial = Object.entries({
    book: JSON.stringify({'0-0':'Unpublished chapter'}),
    origins: JSON.stringify([{c:'France',p:100}]),
    atlas: JSON.stringify([{id:'atlas-fixture',country:'FR',kind:'document',title:'Synthetic archive reference',year:'1998',note:'Synthetic private atlas note'}]),
    challenges: JSON.stringify([{id:'1',q:'A memory',ans:[{a:'Test',y:2025,text:'Unpublished answer'}]}]),
    pacte: 'true',
    mural: 'data:image/png;base64,' + photo.toString('base64'),
  }).map(([name,value]) => ({name:'legacychain-' + name + '-' + scope,value}));
  const source = await phone(owner, family, browser, initial);
  await editor(source).fill(original);
  await saved(source);
  await source.locator('.app-scroll-region input[type=file][accept="image/*"]').setInputFiles('public/legacychain-icon-192.png');
  await checkPhoto(source);
  const content = source.locator('.app-scroll-region');
  await content.getByRole('button', { name: 'Tap to start recording' }).click();
  const stop = content.getByRole('button', { name: /Recording/ });
  await stop.waitFor();
  await source.waitForTimeout(1100);
  await stop.click();
  await content.locator('audio[src^="blob:"]').waitFor({ state: 'attached' });
  await content.getByRole('button', { name: /Tap to record or review a video/ }).click();
  await source.waitForFunction(() => document.querySelector('video[autoplay]')?.currentTime > 0.7);
  await stop.click();
  await source.waitForFunction(() => document.querySelector('video[controls]')?.videoWidth > 0);
  const recordings = await recordingHashes(source);
  const records = await snapshot(source);
  assert.equal(records.length, 4);
  await openBackup(source);
  for (const [pass, confirmation, expected] of [
    ['too short', 'too short', 'PASSWORD'],
    [password, password + 'typo', 'MISMATCH'],
  ]) {
    await source.getByTestId('backup-password').fill(pass);
    await source.getByTestId('backup-confirm').fill(confirmation);
    await source.getByTestId('backup-submit').click();
    assert.equal(await source.getByTestId('backup-error').getAttribute('data-code'), expected);
  }
  await source.getByTestId('backup-password').fill(password);
  await source.getByTestId('backup-confirm').fill(password);
  const [download] = await Promise.all([
    source.waitForEvent('download'), source.getByTestId('backup-submit').click(),
  ]);
  assert.match(download.suggestedFilename(), /\.legacychain$/);
  const archive = await readFile(await download.path());
  await source.getByTestId('backup-success').waitFor();
  assert.equal(await source.getByTestId('backup-password').inputValue(), '');
  assert.equal(await source.getByTestId('backup-confirm').inputValue(), '');
  assert.ok(archive.length > 0);
  for (const secret of [original, password, photo, photo.toString('base64'), 'Unpublished chapter', 'Unpublished answer', owner, family]) assert.ok(!archive.includes(secret));
  await source.context().close();
  console.log('Exported the encrypted draft with photo, audio and video, then closed the original phone.');

  if (process.argv.includes('--stress')) {
    replacement = await webkit.launch();
    await stressRestore({phone:()=>phone(owner),iphone:()=>phone(owner,family,replacement),origin,archive,password,scope,prepare,openBackup,
      openEditor,original,checkPhoto,recordingHashes,recordings});
    assert.deepEqual(errors, []);
  }

  for (const [userId, familyId] of [[sibling, family], [owner, otherFamily]]) {
    const other = await phone(userId, familyId);
    await restore(other, archive, password, /^(SESSION|INVALID)$/);
    await openEditor(other, '');
    assert.deepEqual(await snapshot(other), []);
    await other.context().close();
  }
  console.log('Rejected both a different account in this family and a different family on this account.');

  replacement ??= await webkit.launch();
  const target = await phone(owner, family, replacement);
  assert.deepEqual(await snapshot(target), []);
  await restore(target, archive, password + 'wrong', /^INVALID$/);
  await openEditor(target, '');
  const corrupt = Buffer.from(archive);
  corrupt[Math.floor(corrupt.length / 2)] ^= 1;
  await restore(target, corrupt, password, /^INVALID$/);
  await openEditor(target, '');
  assert.deepEqual(await snapshot(target), []);
  console.log('Wrong password and damaged archive rejected with no partial writes.');

  // Abort the draft write after the attachment has entered the transaction.
  // A failed import must leave no orphaned photo and must allow a clean retry.
  await target.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      const request = add.call(this, value, key);
      if (this.name === 'records' && String(key).startsWith('legacychain-message-draft-')) {
        IDBObjectStore.prototype.add = add;
        this.transaction.abort();
      }
      return request;
    };
  });
  await restore(target, archive, password, /^STORAGE$/);
  await openEditor(target, '');
  assert.deepEqual(await snapshot(target), []);
  console.log('Simulated a storage failure and verified transaction rollback.');

  await restore(target, archive, password);
  await openEditor(target, original);
  await checkPhoto(target);
  const recovered = await snapshot(target);
  assert.equal(recovered.length, 4);
  assert.deepEqual(await recordingHashes(target), recordings);
  for (const record of records) {
    const restored = recovered.find(row => row.key === record.key);
    assert.ok(restored);
    assert.notDeepEqual(restored.cipher, record.cipher);
  }
  console.log('Restored the text and exact photo, audio and video on a clean phone with fresh encrypted storage.');
  const same = await target.evaluate(async entries => {
    const get = req => new Promise((resolve,reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = await get(indexedDB.open('legacychain-vault'));
    try {
      const key = await get(db.transaction('keys').objectStore('keys').get('device'));
      for (const {name,value} of entries) {
        if (localStorage.getItem(name) !== null) return false;
        const record = await get(db.transaction('records').objectStore('records').get(name));
        const additionalData = new TextEncoder().encode(JSON.stringify([1,name,'']));
        const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData},key,record.cipher);
        if (new TextDecoder().decode(bytes) !== value) return false;
      }
      return true;
    } finally { db.close(); }
  }, initial);
  assert.ok(same);
  console.log('Chromium to WebKit: private book, origins, atlas, challenges, pact and mural restored exactly.');

  await editor(target).fill(newer);
  await saved(target);
  await restore(target, archive, password, /^CONFLICT$/);
  await openEditor(target, newer);
  await checkPhoto(target);
  assert.deepEqual(errors, []);
  console.log('Preserved newer local edit and attachment. No automatic family writes.');
} finally {
  await replacement?.close();
  await browser?.close();
  await server.close();
}
