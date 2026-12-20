import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { registerHooks } from 'node:module';

// Run after a Vite build. All database and browser API traffic stays offline.
registerHooks({
  resolve(specifier, context, next) {
    return next(specifier.replace('/_lib/server.js', '/_lib/server.ts'), context);
  },
});
const { default: books } = await import('../api/family-books.ts');
const origin = 'http://127.0.0.1:4198';
const server = await preview({
  build: { outDir: process.env.BOOK_TEST_DIST || 'dist' },
  preview: { host: '127.0.0.1', port: 4198, strictPort: true },
});
Object.assign(process.env, {
  SUPABASE_URL: 'https://db.invalid', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
});
const nativeFetch = globalThis.fetch;
let row;
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.hostname, 'db.invalid');
  if (url.pathname === '/auth/v1/user') return Response.json({ id: 'buyer' });
  if (url.pathname === '/rest/v1/family_members') return Response.json([{ role: 'owner' }]);
  if (url.pathname === '/rest/v1/premium_entitlements') return Response.json([{ status: 'active' }]);
  assert.equal(url.pathname, '/rest/v1/family_books');
  if (options.method === 'POST' && row) return Response.json({ code: '23505' }, { status: 409 });
  if (options.method === 'PATCH') {
    assert.equal(url.searchParams.get('family_id'), 'eq.family');
    assert.equal(url.searchParams.get('author_id'), 'eq.buyer');
    if (url.searchParams.get('updated_at') !== 'eq.' + row.updated_at) return Response.json([]);
  }
  if (options.method !== 'GET') row = { ...row, ...JSON.parse(options.body) };
  return Response.json(row ? [row] : []);
};
async function request(method, body) {
  const req = { method, body, headers: { authorization: 'Bearer fixture' }, url: '/api/family-books?familyId=family' };
  return books(req, {
    setHeader() {},
    status(status) { this.code = status; return this; },
    json(json) { return { status: this.code, json }; },
  });
}
let browser;
try {
  const put = (answer, expectedUpdatedAt) => request('PUT', { familyId: 'family', data: { '0-0': answer }, expectedUpdatedAt });
  assert.equal((await put('x'.repeat(3010), null)).status, 422);
  assert.equal(row, undefined);
  assert.equal((await put(' cloud ', null)).status, 200);
  assert.equal(row.data['0-0'], ' cloud ');
  assert.equal((await put('duplicate', null)).status, 409);
  assert.equal((await put('stale', '2000-01-01T00:00:00Z')).status, 409);
  assert.equal((await put('invalid')).status, 428);
  assert.equal(row.data['0-0'], ' cloud ');

  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const page = await browser.newPage({ locale: 'en-US', serviceWorkers: 'block' });
  page.setDefaultTimeout(10000);
  await page.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname === '/auth/v1/authorize') return route.fulfill({ contentType: 'text/html', body: 'fixture' });
    if (url.pathname === '/rest/v1/premium_entitlements') return route.fulfill({ json: [{ status: 'active', product_code: 'legacychain_lifetime' }] });
    if (url.origin !== origin) return route.fulfill({ status: 204 });
    if (url.pathname === '/api/families') return route.fulfill({ json: { families: [{ family: { id: 'family', name: 'Test' } }] } });
    if (url.pathname === '/api/family-books') return route.fulfill(await request(req.method(), req.postDataJSON()));
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [] } });
    return route.continue();
  });
  await page.addInitScript(() => {
    localStorage.setItem('legacychain-onboarding', '1');
    localStorage.setItem('legacychain-theme-confirmed', '1');
  });
  await page.goto(origin);
  const [auth] = await Promise.all([
    page.waitForRequest(req => new URL(req.url()).pathname === '/auth/v1/authorize'),
    page.getByRole('button', { name: 'Continue with Google', exact: true }).click(),
  ]);
  const key = 'sb-' + new URL(auth.url()).hostname.split('.')[0] + '-auth-token';
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
  const fixture = {
    access_token: encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: 'buyer', exp }) + '.fixture',
    refresh_token: 'offline', expires_at: exp, token_type: 'bearer',
    user: { id: 'buyer', email: 'test@example.invalid', aud: 'authenticated', app_metadata: {}, user_metadata: { full_name: 'Test Buyer' } },
  };
  await page.addInitScript(({ key, fixture }) => localStorage.setItem(key, JSON.stringify(fixture)), { key, fixture });
  const button = name => page.getByRole('button', { name, exact: true });
  async function open() {
    await page.goto(origin);
    await page.locator('span[aria-label="Premium"]').waitFor();
    await button('Menu').click();
    await page.locator('div[aria-hidden="false"]').getByRole('button', { name: 'Book of Life' }).click();
  }
  const content = page.locator('.app-scroll-region');
  const field = content.locator('textarea').first();
  const save = content.locator('button.btn-amber:visible').last();
  await open();
  await page.getByText('Family saved').waitFor();
  assert.equal(await field.inputValue(), ' cloud ');
  await button('Edit').click();
  await field.fill('x'.repeat(3010));
  assert.equal(await save.isDisabled(), true);
  assert.equal((await field.inputValue()).length, 3010);
  await field.fill('my draft');
  await open();
  await button('View family copy').click();
  assert.equal(await field.inputValue(), ' cloud ');
  await button('View draft').click();
  await button('Keep draft').click();
  assert.equal(await field.inputValue(), 'my draft');
  await put('another device', row.updated_at);
  await save.click();
  await button('Keep draft').waitFor();
  assert.equal(row.data['0-0'], 'another device');
  assert.equal(await field.inputValue(), 'my draft');
  await button('Keep draft').click();
  await save.click();
  await page.getByText('Family saved').waitFor();
  assert.equal(row.data['0-0'], 'my draft');
  console.log('Book API and Chromium passed offline: length, drafts, cloud comparison and stale writes.');
} finally {
  globalThis.fetch = nativeFetch;
  await browser?.close();
  await server.close();
}
