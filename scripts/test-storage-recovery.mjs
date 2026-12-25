import assert from 'node:assert/strict';
import { chromium, devices, webkit } from 'playwright';

const iphone = process.argv.includes('--webkit');
import { preview } from 'vite';

const port = 4293;
const origin = `http://127.0.0.1:${port}`;
const userId = '20000000-0000-4000-8000-000000000001';
const familyId = '10000000-0000-4000-8000-000000000001';
const key = 'legacychain-message-draft-' + JSON.stringify([userId, familyId]);
const original = 'Private memory from the lake';
const edited = 'Private memory with a new ending';
const latest = 'Private memory after a second edit';
const texts = [original, edited, latest];
const exp = Math.floor(Date.now() / 1000) + 3600;
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
const session = {
  access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, exp })}.fixture`,
  expires_at: exp, refresh_token: 'fixture', token_type: 'bearer',
  user: { id: userId, email: 'qa@example.invalid', aud: 'authenticated', app_metadata: {}, user_metadata: {} },
};

const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
let browser;
try {
  browser = iphone ? await webkit.launch() : await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const context = await browser.newContext({
    ...devices[iphone ? 'iPhone 15' : 'Pixel 7'],
    serviceWorkers: 'block', locale: 'en-US',
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: 'legacychain-onboarding', value: '1' },
    ] }] },
  });
  const errors = [];
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      if (url.pathname === '/auth/v1/authorize') return route.fulfill({ contentType: 'text/html', body: 'Fixture' });
      if (url.pathname === '/rest/v1/premium_entitlements') return route.fulfill({ json: { status: 'active' } });
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === '/api/admin-premium-preview') return route.fulfill({ json: { active: false } });
    if (request.method() !== 'GET') {
      errors.push(`Unexpected ${request.method()} ${url.pathname}`);
      return route.abort();
    }
    if (url.pathname === '/api/families') {
      return route.fulfill({ json: { families: [{ role: 'member', family: { id: familyId, name: 'Fixture' } }] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [], nodes: [], links: [] } });
    return request.headers().authorization ? route.abort() : route.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  const cdp = iphone ? null : await context.newCDPSession(page);
  // No CDP quota override on WebKit. Abort only the disposable app's writes
  // while keeping reads, encryption and the recovery path real.
  if (iphone) await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const req = put.apply(this, args);
      if (window.simulatedFull && this.name === 'records' && this.transaction.db.name === 'legacychain-vault') {
        this.transaction.abort();
      }
      return req;
    };
  });
  const quota = quotaSize => cdp
    ? cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize })
    : page.evaluate(full => { window.simulatedFull = full; }, quotaSize === 1);
  console.log(iphone ? 'iPhone 15 WebKit, simulated IndexedDB abort' : 'Pixel 7 Chromium, browser quota override');
  const editor = page.locator('.app-scroll-region textarea').first();
  const warning = page.locator('#draft-warning');
  const local = page.getByRole('status').filter({ hasText: 'Encrypted draft on this device' });
  const send = page.getByRole('button', { name: /SEAL THIS MESSAGE/ });
  async function openEditor(expected) {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.locator('div[aria-hidden="false"]').getByRole('button', { name: /Family Legacy/ }).click();
    await editor.waitFor();
    await page.waitForFunction(value => document.querySelector('.app-scroll-region textarea')?.value === value, expected);
  }

  async function snapshot() {
    const result = await page.evaluate(async ({ key, texts }) => {
      const read = request => new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const db = await read(indexedDB.open('legacychain-vault'));
      try {
        const store = db.transaction('records').objectStore('records');
        const [record, records] = await Promise.all([read(store.get(key)), read(store.getAll())]);
        const raw = JSON.stringify([localStorage, sessionStorage, records]) +
          records.map(r => new TextDecoder().decode(r.cipher)).join('');
        return {
          plaintext: texts.some(text => raw.includes(text)) || raw.includes('data:image'),
          media: records.filter(r => r.type?.startsWith('image/') && r.iv?.length === 12 && r.cipher?.byteLength > 16).length,
          iv: Array.from(record.iv), cipher: Array.from(new Uint8Array(record.cipher)),
        };
      } finally { db.close(); }
    }, { key, texts });
    assert.equal(result.plaintext, false);
    assert.equal(result.iv.length, 12);
    assert.ok(result.cipher.length > 16);
    return result;
  }

  await quota(1024 * 1024);
  await page.goto(origin);
  await page.getByRole('button', { name: 'Continue with Google', exact: true }).click();
  await page.waitForURL(url => url.pathname === '/auth/v1/authorize');
  const authKey = `sb-${new URL(page.url()).hostname.split('.')[0]}-auth-token`;
  await page.addInitScript(({ origin, authKey, session }) => {
    if (location.origin === origin && !localStorage.getItem(authKey)) localStorage.setItem(authKey, JSON.stringify(session));
  }, { origin, authKey, session });
  await page.goto(origin);
  await page.getByRole('button', { name: /^Heritage / }).click();
  await openEditor('');
  await editor.fill(original);
  await local.waitFor();
  const saved = await snapshot();
  await page.reload();
  await openEditor(original);
  console.log('Restored the original encrypted draft.');

  async function exhaustQuota() {
    await quota(1);
    if (iphone) return;
    // Force Chromium to recheck its cached IndexedDB allowance with a bounded write.
    const failure = await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open('legacychain-vault');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      try {
        const tx = db.transaction('records', 'readwrite');
        const bytes = new Uint8Array(2 * 1024 * 1024);
        for (let i = 0; i < bytes.length; i += 65536) crypto.getRandomValues(bytes.subarray(i, i + 65536));
        tx.objectStore('records').put(bytes, 'qa-quota-probe');
        return await new Promise(resolve => {
          tx.onabort = () => resolve(tx.error?.name);
          tx.oncomplete = () => resolve('unexpected success');
        });
      } finally { db.close(); }
    });
    assert.equal(failure, 'QuotaExceededError');
  }
  await exhaustQuota();
  await editor.fill(edited);
  await warning.waitFor();
  assert.equal(await editor.inputValue(), edited);
  assert.deepEqual(await snapshot(), saved);
  console.log('Verified failed write, visible warning and intact previous ciphertext.');
  await editor.fill(latest);
  await page.getByRole('status').filter({ hasText: 'Could not save this draft' }).first().waitFor();
  assert.ok(await send.isDisabled());
  assert.deepEqual(await snapshot(), saved);
  const tree = page.getByRole('navigation', {name: 'Mobile navigation'}).getByRole('button', {name:'Family Tree'});
  await tree.tap();
  await openEditor(latest);

  await quota(1024 * 1024);
  await warning.getByRole('button').click();
  await warning.waitFor({ state: 'hidden' });
  assert.notDeepEqual(await snapshot(), saved);
  await page.reload();
  await openEditor(latest);
  assert.equal(await warning.count(), 0);
  console.log('Retry without retyping persisted the latest edit across reload.');

  const recovered = await snapshot();
  await exhaustQuota();
  await page.locator('.app-scroll-region input[type=file][accept="image/*"]').setInputFiles('public/legacychain-icon-192.png');
  const retry = page.getByRole('button', { name: 'Retry attachment' });
  await retry.waitFor();
  assert.ok(await send.isDisabled());
  assert.deepEqual(await snapshot(), recovered);
  await tree.tap();
  await openEditor(latest);
  await retry.waitFor();
  await quota(1024 * 1024);
  await retry.click();
  await local.waitFor();
  assert.equal((await snapshot()).media, 1);
  await page.reload();
  await openEditor(latest);
  await page.waitForFunction(() => document.querySelector('.app-scroll-region img[src^="blob:"]')?.naturalWidth > 0);
  assert.equal((await snapshot()).media, 1);
  assert.equal(await retry.count(), 0);
  assert.deepEqual(errors, []);
  console.log('Photo saved without reselection and restored alongside the text after reload.');
  // Fail just the metadata write after a replacement blob has been encrypted.
  await page.evaluate(draftKey => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      const req = put.apply(this, args);
      if (args[1] === draftKey && this.name === 'records') {
        IDBObjectStore.prototype.put = put;
        this.transaction.abort();
      }
      return req;
    };
  }, key);
  await page.locator('.app-scroll-region input[type=file][accept="image/*"]').setInputFiles('public/legacychain-icon-512.png');
  await warning.waitFor();
  assert.equal((await snapshot()).media, 2);
  await warning.getByRole('button').click();
  await warning.waitFor({ state: 'hidden' });
  assert.equal((await snapshot()).media, 1);
  await page.reload();
  await openEditor(latest);
  await page.waitForFunction(() => document.querySelector('.app-scroll-region img[src^="blob:"]')?.naturalWidth === 512);
  assert.deepEqual(errors, []);
  console.log('Replacement photo restored, original removed only after metadata commit.');
} finally {
  await browser?.close();
  await server.close();
}
