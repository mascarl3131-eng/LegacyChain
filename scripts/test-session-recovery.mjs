
import assert from 'node:assert/strict';
import { chromium, webkit, devices } from 'playwright';
import { createServer } from 'vite';

// Real React and Supabase JS clients, synthetic sessions and intercepted API
// calls only. No live database, auth credentials, writes or external traffic.
const origin = 'http://127.0.0.1:4317';
const authOrigin = 'https://session-fixture.invalid';
process.env.VITE_SUPABASE_URL = authOrigin;
process.env.VITE_SUPABASE_ANON_KEY = 'fixture-anon';
const server = await createServer({ mode: 'test', cacheDir: 'node_modules/.vite-session-recovery',
  server: { host: '127.0.0.1', port: 4317, strictPort: true } });
await server.listen();
const user = { id: '20000000-0000-4000-8000-000000000001', email: 'session@example.invalid',
  aud: 'authenticated', email_confirmed_at: '2026-01-01T00:00:00Z',
  app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Session Fixture' } };
const familyId = '10000000-0000-4000-8000-000000000001';
const encode = x => Buffer.from(JSON.stringify(x)).toString('base64url');
function makeSession(serial, seconds = 3600) {
  const exp = Math.floor(Date.now() / 1000) + seconds;
  return {
    access_token: encode({ alg: 'HS256', typ: 'JWT' }) + '.' + encode({ sub: user.id, exp, serial }) + '.fixture',
    refresh_token: 'fixture-refresh-' + serial, expires_at: exp, expires_in: seconds, token_type: 'bearer', user,
  };
}
const familyResponse = { families: [{ role: 'owner', family: { id: familyId, name: 'Fixture' } }] };
const initial = makeSession(1), rotated = makeSession(2);
const generic = { messages: [], countries: [], countryCounts: {}, years: [], books: [], total: 0, currentYear: 2026 };
let browser;
try {
  for (const scenario of [
    { engine: chromium, options: { viewport: { width: 1440, height: 900 } }, name: 'desktop', expired: false },
    { engine: webkit, options: devices['iPhone 15'], name: 'iPhone', expired: true },
    { engine: chromium, options: devices['Pixel 7'], name: 'Android', resume: true },
  ]) {
    browser = await scenario.engine.launch();
    const context = await browser.newContext({ ...scenario.options, serviceWorkers: 'block', locale: 'en-US' });
    let refreshes = 0, rejected = 0, successfulReads = 0, attemptedWrites = 0;
    let rejectOld = false, rejectEverything = false;
    const prior = scenario.expired ? makeSession(3, -60) : scenario.resume ? makeSession(4, 180) : initial;
    const errors = [];
    await context.routeWebSocket('**/*', socket => socket.close());
    await context.route('**/*', async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === authOrigin) {
        if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
          refreshes++;
          assert.equal(req.postDataJSON().refresh_token, prior.refresh_token);
          return route.fulfill({ json: rotated });
        }
        if (url.pathname === '/rest/v1/premium_entitlements') return route.fulfill({ json: { status: 'active' } });
        if (url.pathname === '/auth/v1/user') return route.fulfill({ json: user });
        return route.fulfill({ json: [] });
      }
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        if (req.method() !== 'GET') { attemptedWrites++; return route.fulfill({ status: 500, json: {} }); }
        if (url.pathname === '/api/families' || url.pathname === '/api/family-messages') {
          const bearer = req.headers().authorization;
          if (rejectEverything || (rejectOld && bearer === 'Bearer ' + prior.access_token)) {
            rejected++;
            return route.fulfill({ status: 401, json: { error: 'Authentication required' } });
          }
          assert.ok([prior.access_token, rotated.access_token].some(token => bearer === 'Bearer ' + token), 'unexpected identity');
          if (bearer === 'Bearer ' + rotated.access_token && url.pathname === '/api/family-messages') successfulReads++;
          return route.fulfill({ json: url.pathname === '/api/families' ? familyResponse : { messages: [] } });
        }
        return route.fulfill({ json: generic });
      }
      return route.continue();
    });
    await context.addInitScript(({ origin, prior }) => {
      if (location.origin !== origin) return;
      localStorage.setItem('legacychain-onboarding', '1');
      localStorage.setItem('legacychain-theme-confirmed', '1');
      localStorage.setItem('legacychain-language', 'en');
      localStorage.setItem('legacychain-install-dismissed', '1');
      localStorage.setItem('sb-session-fixture-auth-token', JSON.stringify(prior));
    }, { origin, prior });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(origin);
    await page.locator('[data-tab=humanity]').waitFor();
    // The initial family/message read establishes the signed-in workspace.
    if (scenario.expired) {
      await page.waitForResponse(res => res.url().includes('/api/family-messages?') && res.ok()).catch(() => {
        assert.ok(successfulReads > 0, 'expired startup must load family');
      });
      assert.equal(refreshes, 1);
      assert.ok(successfulReads > 0);
      assert.equal(attemptedWrites, 0);
      console.log('PASS iPhone: expired session recovered during startup, exactly one refresh, family data loaded.');
    } else if (scenario.resume) {
      await page.waitForResponse(res => res.url().includes('/api/family-messages?') && res.ok());
      assert.equal(refreshes,0);
      await context.setOffline(true);
      await page.clock.setFixedTime(new Date(Date.now() + 181_000));
      rejectOld = true;
      await context.setOffline(false);
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
      await page.waitForResponse(res=>res.url().includes('/api/family-messages?') && res.ok() &&
        res.request().headers().authorization === 'Bearer ' + rotated.access_token);
      assert.equal(refreshes,1);
      assert.equal(attemptedWrites,0);
      assert.equal(await page.locator('[data-tab=humanity]').count(),1);
      console.log('PASS Android: offline expiry followed by reconnect/foreground restores the family without reloading.');
    } else {
      await page.waitForResponse(res => res.url().includes('/api/family-messages?') && res.ok());
      const intro=page.locator('.workspace-intro');
      if(await intro.isVisible()) await intro.locator('button').first().click();
      await page.locator('.workspace-sidebar nav button').nth(1).click();
      const composer=page.locator('#family-compose');
      await composer.waitFor();
      const field=composer.locator('textarea');
      await field.fill('Synthetic unsent family draft');
      rejectOld = true;
      await page.waitForResponse(res => res.url().includes('/api/family-messages?') && res.ok() &&
        res.request().headers().authorization === 'Bearer ' + rotated.access_token);
      assert.equal(refreshes, 1, 'concurrent family requests must share one recovery');
      assert.ok(rejected>0, '401 must have actually occurred');
      assert.equal(await field.inputValue(), 'Synthetic unsent family draft');
      assert.equal(await page.locator('.workspace-sidebar nav button').nth(1).getAttribute('aria-current'),'page');
      assert.equal(await page.getByText('Family cloud storage is not available yet.',{exact:true}).count(),0);
      assert.equal(await page.getByText('Your sign-in session could not be verified. Please reconnect if this continues.',{exact:true}).count(),0);
      console.log('PASS desktop: 401 recovered, active family tab and unsent draft preserved, no false cloud error.');
      rejectEverything = true;
      await page.getByText('Your sign-in session could not be verified. Please reconnect if this continues.',{exact:true}).waitFor();
      await page.waitForTimeout(6000);
      assert.equal(refreshes, 1, 'persistent refusal must not rotate tokens repeatedly');
      assert.equal(await field.inputValue(), 'Synthetic unsent family draft');
      assert.equal(attemptedWrites,0,'never replay a write or publish a draft');
      console.log('PASS desktop: repeated authorization rejection produces a truthful message, no refresh storm or writes.');
    }
    assert.deepEqual(errors, []);
    await context.close();
    await browser.close();
    browser = null;
  }
} finally {
  await browser?.close();
  await server.close();
}
