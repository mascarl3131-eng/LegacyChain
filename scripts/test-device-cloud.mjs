import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { chromium } from 'playwright';
import { preview } from 'vite';

// Run after npm run build. Exercise the actual API handlers with an in-memory
// Supabase substitute. No session, vault, cache or files pass between profiles.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.includes('/_lib/') || specifier === './server.js' || specifier === './family-mural.js' || specifier === './family-artworks.js') specifier = specifier.replace(/\.js$/, '.ts');
    return next(specifier, context);
  },
});
const handlers = new Map();
for (const name of ['tree', 'journey', 'books', 'messages']) {
  handlers.set('/api/family-' + name, (await import('../api/family-' + name + '.ts')).default);
}
const server = await preview({ preview: { host: '127.0.0.1', port: 4217, strictPort: true } });
const origin = 'http://127.0.0.1:4217';
Object.assign(process.env, {
  SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'fixture',
});
const user = { id: '20000000-0000-4000-8000-000000000001', email: 'owner@example.invalid',
  aud: 'authenticated', app_metadata: {}, user_metadata: { full_name: 'Test Owner' } };
const families = ['Alpha', 'Beta'].map((name, index) => ({
  role: 'owner', family: { name, id: '10000000-0000-4000-8000-00000000000' + (index + 1) },
}));
const [alpha, beta] = families.map(item => item.family.id);
const tables = {
  family_trees: families.map(({ family }) => ({
    family_id: family.id, nodes: [{ id: 1, n: family.name, b: 1980, x: 0, y: 0, gen: 0 }],
    links: [], updated_at: '2025-01-01T00:00:00.000Z',
  })),
  family_messages: [], family_journeys: [], family_books: [],
};
const files = new Map();
const errors = [];
const writes = [];
let device;
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.hostname, 'db.invalid');
  if (url.pathname === '/auth/v1/user') return Response.json(user);
  if (url.pathname === '/rest/v1/premium_entitlements') return Response.json([{ status: 'active' }]);
  if (url.pathname === '/storage/v1/object/sign/family-media') {
    const { paths } = JSON.parse(options.body);
    return Response.json(paths.map(path => ({ path, signedURL: '/object/sign/family-media/' + path + '?token=' + device })));
  }
  const table = url.pathname.split('/').at(-1);
  const family = url.searchParams.get('family_id')?.slice(3);
  if (table === 'family_members') {
    return Response.json([alpha, beta].includes(family) ? [{ role: 'owner', user_id: user.id }] : []);
  }
  const rows = tables[table];
  const matches = rows.filter(row => row.family_id === family);
  if (table === 'family_messages' && options.method === 'GET') {
    const offset = Number(url.searchParams.get('offset'));
    assert.equal(url.searchParams.get('order'), 'created_at.desc,id.desc');
    assert.equal(url.searchParams.get('limit'), '200');
    return Response.json(matches.slice(offset, offset + 200));
  }
  if (options.method === 'GET') return Response.json(matches);
  writes.push(table);
  const data = JSON.parse(options.body);
  if (options.method === 'PATCH') {
    const row = matches.find(row => 'eq.' + row.updated_at === url.searchParams.get('updated_at'));
    return Response.json(row ? [Object.assign(row, data)] : []);
  }
  assert.equal(options.method, 'POST');
  data.created_at = new Date().toISOString();
  rows.push(data);
  return Response.json(table === 'family_messages' ? data : [data], { status: 201 });
};

let browser;
async function openPhone(id) {
  device = id;
  const context = await browser.newContext({
    serviceWorkers: 'block', locale: 'en-US', viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: 'legacychain-onboarding', value: '1' }, { name: 'legacychain-theme-confirmed', value: '1' },
    ] }] },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: user.id, exp, session_id: id }) + '.fixture';
  const session = { access_token: token, refresh_token: id, expires_at: exp, token_type: 'bearer', user };
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (path === '/auth/v1/authorize') return route.fulfill({ contentType: 'text/html', body: 'fixture' });
    if (path === '/rest/v1/premium_entitlements') {
      return route.fulfill({ json: [{ status: 'active', product_code: 'legacychain_lifetime' }] });
    }
    if (path.startsWith('/storage/v1/object/')) {
      const key = path.split('/family-media/')[1];
      if (req.method() === 'POST') {
        assert.equal(id, 'old');
        assert.ok(key.startsWith(alpha + '/' + user.id + '/'));
        const form = await new Response(req.postDataBuffer(), { headers: req.headers() }).formData();
        const file = form.get('');
        files.set(key, { body: Buffer.from(await file.arrayBuffer()), contentType: file.type });
        return route.fulfill({ json: { Key: key } });
      }
      if (url.searchParams.get('token') !== id || !files.has(key)) return route.fulfill({ status: 403 });
      return route.fulfill(files.get(key));
    }
    if (url.origin !== origin) return route.fulfill({ status: 204 });
    if (path === '/api/families' || handlers.has(path)) {
      assert.equal(req.headers().authorization, 'Bearer ' + token);
      if (path === '/api/families') return route.fulfill({ json: { families } });
      const result = await handlers.get(path)({
        method: req.method(), headers: req.headers(), body: req.postDataJSON(), url: req.url(),
      }, {
        setHeader() {},
        status(status) { this.code = status; return this; },
        json(json) { return { status: this.code, json }; },
      });
      assert.ok(result.status < 300, path + ' ' + JSON.stringify(result));
      return route.fulfill(result);
    }
    if (path.startsWith('/api/')) return route.fulfill({ json: { messages: [] } });
    if (req.method() !== 'GET' || req.headers().authorization) return route.abort();
    return route.continue();
  });
  await page.goto(origin);
  const [auth] = await Promise.all([
    page.waitForRequest(req => new URL(req.url()).pathname === '/auth/v1/authorize'),
    page.getByRole('button', { name: 'Continue with Google', exact: true }).click(),
  ]);
  const key = 'sb-' + new URL(auth.url()).hostname.split('.')[0] + '-auth-token';
  await page.addInitScript(({ key, session, origin }) => {
    if (location.origin === origin) localStorage.setItem(key, JSON.stringify(session));
  }, { key, session, origin });
  await page.goto(origin);
  await page.locator('span[aria-label="Premium"]').waitFor();
  const open = async name => {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.locator('div[aria-hidden="false"]').getByRole('button', { name }).click();
  };
  const content = page.locator('.app-scroll-region');
  return { page, open, content, field: content.locator('textarea').first() };
}

const memory = 'Summer at the lake';
const chapter = 'My first family holiday';
try {
  browser = await chromium.launch({ args: [
    '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  ] });
  const old = await openPhone('old');
  const { page, content } = old;
  const saved = name => page.waitForResponse(res => res.request().method() === 'PUT' &&
    new URL(res.url()).pathname === '/api/family-' + name && res.ok());
  await old.open('Family Tree');
  await content.getByText('Alpha', { exact: true }).click();
  await page.getByLabel('FIRST NAME', { exact: true }).fill('Ariane');
  await Promise.all([saved('tree'), page.getByRole('button', { name: 'SAVE MEMBER' }).click()]);
  await page.keyboard.press('Escape');
  await old.open('Journey');
  await content.getByRole('button', { name: /Add city/i }).click();
  await Promise.all([saved('journey'), content.getByPlaceholder('City', { exact: true }).fill('Lyon')]);
  await old.open('Book of Life');
  await old.field.fill(chapter);
  await Promise.all([saved('books'), content.locator('button.btn-amber:visible').last().click()]);
  await page.getByText('Family saved').waitFor();
  console.log('Old phone saved a tree edit, journey and Premium book.');
  await old.open(/Family Legacy/);
  await old.field.fill(memory);
  await content.locator('input[type=file][accept="image/*"]').setInputFiles('public/legacychain-icon-192.png');
  await content.locator('img[src^="blob:"]').first().waitFor();
  await content.getByRole('button', { name: 'Tap to start recording' }).click();
  const stop = content.getByRole('button', { name: /Recording/ });
  await stop.waitFor();
  await page.waitForTimeout(1100);
  await stop.click();
  await content.locator('audio[src^="blob:"]').waitFor({ state: 'attached' });
  await content.getByRole('button', { name: /Tap to record or review a video/ }).click();
  await page.waitForFunction(() => document.querySelector('video[autoplay]')?.currentTime > 0.7);
  await stop.click();
  await page.waitForFunction(() => document.querySelector('video[controls]')?.videoWidth > 0);
  await content.getByRole('button', { name: /SEAL THIS MESSAGE/ }).click();
  await content.locator('img[src*="token=old"]').first().waitFor();
  assert.equal(files.size, 3);
  await page.context().close();
  console.log('Saved text, photo, microphone and video. Discarded the original browser profile.');

  // Put the uploaded memory just beyond the first page of family history.
  const [album] = tables.family_messages;
  for (let i = 1; i <= 200; i++) {
    tables.family_messages.unshift({
      ...album, id: '30000000-0000-4000-8000-' + String(i).padStart(12, '0'),
      created_at: new Date(Date.parse(album.created_at) + i).toISOString(),
      message: 'Recent memory ' + i, photo_path: null, audio_path: null, video_path: null,
    });
  }
  const fresh = await openPhone('new');
  await fresh.open(/Family Legacy/);
  const older = fresh.content.getByRole('button', { name: 'Load older memories' });
  await fresh.content.getByText('Recent memory 200', { exact: true }).waitFor();
  assert.equal(await fresh.content.getByText(memory, { exact: true }).count(), 0);
  await Promise.all([
    fresh.page.waitForRequest(req => new URL(req.url()).searchParams.get('offset') === '200'),
    older.click(),
  ]);
  await fresh.content.getByText(memory, { exact: true }).first().waitFor();
  assert.equal(await older.count(), 0);
  assert.equal(await fresh.content.getByText(/^Recent memory \d+$/).count(), 200);
  await fresh.page.waitForFunction(() => document.querySelector('img[src*="token=new"]')?.naturalWidth > 0);
  await fresh.content.getByRole('button', { name: 'Play', exact: true }).first().click();
  await fresh.page.waitForFunction(() => document.querySelector('audio[src*="token=new"]')?.currentTime > 0.1);
  await fresh.content.locator('button video').first().click();
  await fresh.page.waitForFunction(() => {
    const video = document.querySelector('dialog[open] video[src*="token=new"], [role="dialog"] video[src*="token=new"]');
    return video?.videoWidth > 0 && video.currentTime > 0.1;
  });
  console.log('New phone restored memory 201 and decoded all original attachments through renewed URLs.');
  await fresh.page.reload();
  await fresh.open('Family Tree');
  await fresh.content.getByText('Ariane', { exact: true }).waitFor();
  await fresh.open('Journey');
  assert.equal(await fresh.content.getByPlaceholder('City', { exact: true }).inputValue(), 'Lyon');
  await fresh.open('Book of Life');
  await fresh.page.getByText('Family saved').waitFor();
  assert.equal(await fresh.field.inputValue(), chapter);
  await fresh.open('Invite Family');
  const dialog = fresh.page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'FAMILY SPACE' }).selectOption(beta);
  await dialog.getByRole('button', { name: 'CLOSE' }).click();
  await fresh.open('Family Tree');
  await fresh.content.getByText('Beta', { exact: true }).waitFor();
  assert.equal(await fresh.content.getByText('Ariane', { exact: true }).count(), 0);
  assert.deepEqual(writes, ['family_trees', 'family_journeys', 'family_books', 'family_messages']);
  assert.deepEqual(errors, []);
  console.log('New phone restored tree, journey and Premium book, switched families and made no writes.');
} finally {
  await browser?.close();
  globalThis.fetch = nativeFetch;
  await server.close();
}
