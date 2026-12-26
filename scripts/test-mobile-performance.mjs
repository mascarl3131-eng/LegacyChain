import assert from 'node:assert/strict';
import { chromium, devices, webkit } from 'playwright';
import { preview } from 'vite';

// Run after npm run build. Emulated devices, local network, real rendering engines.
// Compare medians on the same host. Timing varies with host load, so only fail
// on functional regressions, not on absolute timing thresholds.
const runs = Number(process.env.MOBILE_RUNS || 3);
assert.ok(Number.isSafeInteger(runs) && runs > 0);

async function sample(browser, device) {
  const server = await preview({
    build: { outDir: process.env.BOOK_TEST_DIST || 'dist' },
    preview: { host: '127.0.0.1', port: 4211 },
  });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  let context;
  let closed = false;
  const errors = [];
  const times = {};
  try {
    context = await browser.newContext({ ...devices[device], locale: 'en-US' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        if (closed) return route.abort();
        const json = url.pathname === '/api/admin-premium-preview'
          ? { families: 0, messages: 0, capsules: 0 }
          : { messages: [], total: 0, countries: [], years: [], countryCounts: {} };
        return route.fulfill({ json });
      }
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('legacychain-onboarding', '1');
      document.addEventListener('touchstart', () => performance.mark('tap'), { capture: true, passive: true });
    });
    const guest = page.getByRole('button', { name: /Try the demo without an account/i });
    const nav = page.getByRole('navigation', { name: 'Mobile navigation' });
    const tree = nav.getByRole('button', { name: 'Family Tree' });
    const canvas = page.getByTestId('tree-pan-canvas');
    async function measure(label, target, fromTap = false) {
      await target.waitFor();
      // Two frames allow the newly rendered content to paint. Exclude Playwright's
      // scrolling and actionability checks by measuring from the real touch event.
      const result = await page.evaluate(async fromTap => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const start = fromTap ? performance.getEntriesByName('tap').at(-1).startTime : 0;
        const elapsed = Math.round(performance.now() - start);
        const regions = document.querySelectorAll('html, main, .app-scroll-region, .mobile-tab-bar');
        const overflow = [...regions].filter(el => el.scrollWidth > el.clientWidth + 1)
          .map(el => [el.className || el.tagName, el.scrollWidth, el.clientWidth]);
        return { elapsed, overflow };
      }, fromTap);
      times[label] = result.elapsed;
      if (result.overflow.length) errors.push([label, result.overflow]);
    }

    await page.goto(origin, { waitUntil: 'commit' });
    await measure('landingMs', guest);
    await guest.tap();
    await page.getByRole('button', { name: /^Heritage / }).tap();
    await measure('homeMs', page.locator('.app-scroll-region').getByText(/VOICES OF HUMANITY/i).first(), true);
    await tree.tap();
    await measure('treeMs', canvas, true);
    await page.getByRole('button', { name: /Robert/ }).tap();
    await measure('editorMs', page.getByLabel('FIRST NAME', { exact: true }), true);

    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await server.close();
    closed = true;
    // WebKit's forced offline mode fails before the worker can intercept.
    // Closing the loopback server simulates an unreachable origin on both.
    if (browser.browserType() === chromium) await context.setOffline(true);
    await page.reload({ waitUntil: 'commit' });
    await measure('offlineReloadMs', guest);
    await guest.tap();
    await page.getByRole('button', { name: /^Heritage / }).tap();
    await tree.tap();
    await measure('offlineTreeMs', canvas, true);
    assert.deepEqual(errors, []);
    return times;
  } finally {
    console.log(device, times, errors);
    await context?.close();
    if (!closed) await server.close();
  }
}

for (const [device, engine] of [['Pixel 7', chromium], ['iPhone 15', webkit]]) {
  const browser = await engine.launch();
  try {
    const results = [];
    for (let i = 0; i < runs; i++) results.push(await sample(browser, device));
    const median = {};
    for (const key of Object.keys(results[0])) {
      const sorted = results.map(row => row[key]).sort((a, b) => a - b);
      median[key] = (sorted[Math.floor((runs - 1) / 2)] + sorted[Math.floor(runs / 2)]) / 2;
    }
    console.log(device, engine.name(), browser.version(), 'median', median);
  } catch (error) {
    console.error(device, error);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
