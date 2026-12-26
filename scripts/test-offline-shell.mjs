import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

// Exercise the production worker on loopback. No third-party service is needed.
const outDir = process.env.BOOK_TEST_DIST || 'dist';
const origin = 'http://127.0.0.1:4209';
let delayHome = false;
let delayed = 0;
const expected = [
  '/manifest.webmanifest', '/legacychain-icon.svg', '/legacychain-icon-192.png', '/legacychain-icon-512.png', '/legacychain-maskable-512.png',
  ...readdirSync(join(outDir, 'assets')).map(file => '/assets/' + file),
].sort();
function assertPrivateShell(response) {
  assert.ok(response.fromServiceWorker());
  const headers = response.headers();
  assert.equal(headers['cache-control'], 'no-store');
  assert.equal(headers['referrer-policy'], 'no-referrer');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  const directives = headers['content-security-policy']?.split(';').map(rule => rule.trim());
  for (const rule of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'"]) {
    assert.ok(directives?.includes(rule), `Missing offline CSP rule: ${rule}`);
  }
}
const server = await preview({
  build: { outDir },
  preview: { host: '127.0.0.1', port: 4209, strictPort: true },
  plugins: [{
    name: 'local-private-fixtures',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/') {
          res.setHeader('X-QA-Network', 'live');
          if (delayHome) {
            delayed++;
            const timer = setTimeout(() => res.end('late network response'), 4000);
            res.on('close', () => clearTimeout(timer));
            return;
          }
        }
        if (req.url === '/seed') {
          res.setHeader('Content-Type', 'text/html');
          res.setHeader('Set-Cookie', 'session=private-fixture; Path=/');
          return res.end('<title>Existing installation</title>');
        }
        // The installer must fetch public files without cookies.
        if (req.url === '/legacychain-icon-512.png' && req.headers.cookie) {
          return res.end('private-fixture');
        }
        if (req.url.startsWith('/api/') || req.url === '/assets/private.png' ||
              req.url.includes('?token=') || req.headers.authorization || req.headers.range) {
          res.end('private-fixture');
        } else next();
      });
    },
  }],
});
let browser;
let closed = false;
try {
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const context = await browser.newContext({ locale: 'en-US' });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('legacychain-onboarding', '1');
  });
  const guest = page.getByRole('button', { name: /Try the demo without an account/i });
  await page.goto(origin + '/seed');
  await page.evaluate(async () => {
    const legacy = await caches.open('legacychain-v3');
    await legacy.put('/assets/private.png', new Response('obsolete'));
  });
  await page.goto(origin);
  await guest.waitFor();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const privateResponses = await page.evaluate(async () => {
    const checks = [
      ['/api/family-books?familyId=test'], ['/assets/private.png'],
      ['/legacychain-icon.svg?token=fixture'],
      ['/legacychain-icon.svg', { headers: { authorization: 'Bearer fixture' } }],
        ['/legacychain-icon.svg', { headers: { range: 'bytes=0-4' } }],
    ];
    return Promise.all(checks.map(async args => (await fetch(...args)).text()));
  });
    assert.deepEqual(privateResponses, Array(5).fill('private-fixture'));
  const cache = await page.evaluate(async () => {
    const names = await caches.keys();
    const requests = await (await caches.open(names[0])).keys();
    return { names, urls: requests.map(r => r.url).sort() };
  });
  assert.equal(cache.names.length, 1);
  assert.match(cache.names[0], /^legacychain-shell-[a-f0-9]+$/);
  assert.deepEqual(cache.urls, expected.map(path => origin + path));
  const fast = await page.reload();
  assert.equal(fast.headers()['x-qa-network'], 'live');
  await guest.waitFor();
  delayHome = true;
  const slow = await page.reload({ waitUntil: 'commit', timeout: 3000 });
  assert.equal(delayed, 1);
  assert.equal(slow.headers()['x-qa-network'], undefined);
    assertPrivateShell(slow);
  await guest.waitFor();
  console.log('Normal navigation used the network, stalled navigation opened the local app.');

  // Stop the server as well as going offline to rule out service worker network access.
  await server.close();
  closed = true;
  await context.setOffline(true);
  const reload = await page.reload();
    assertPrivateShell(reload);
  await guest.click();
  await page.getByRole('button', { name: /^Heritage / }).click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.locator('div[aria-hidden="false"]').getByRole('button', { name: /Family Tree/i }).click();
  await page.getByTestId('tree-pan-canvas').waitFor();
  const invite = await context.newPage();
  await assert.rejects(invite.goto(origin + '/?familyInvite=private-fixture'), /net::ERR_/);
  assert.deepEqual(errors, []);
  console.log('Offline shell passed: exact public cache, private requests bypassed, reload and lazy tab without a server.');
} finally {
  await browser?.close();
  if (!closed) await server.close();
}
