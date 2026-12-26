import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { chromium, webkit, devices } from 'playwright';
import { createServer } from 'vite';

const origin = 'http://127.0.0.1:4373';
const phase = process.argv[2] || 'candidate';
const out = join(homedir(), 'LegacyChain-QA', 'book-v2', phase);
mkdirSync(out, { recursive: true });
const axePath = process.env.LEGACYCHAIN_AXE_PATH;
const results = [];
const server = await createServer({
  mode: 'demo',
  cacheDir: 'node_modules/.vite-book-v2-qa',
  server: { host: '127.0.0.1', port: 4373, strictPort: true, watch: null, hmr: false },
  plugins: [{
    name: 'book-v2-demo-entitlement',
    enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/lib/store.tsx')) return code.replace(
        'premium: premium || premiumPreview,',
        "premium: premium || premiumPreview || new URLSearchParams(location.search).has('book-v2-fixture'),"
      );
    }
  }]
});
await server.listen();
try {
  for (const c of [
    { engine: chromium, name: 'desktop-heritage', theme: 'heritage', options: { viewport: { width: 1440, height: 900 } } },
    { engine: chromium, name: 'desktop-paper', theme: 'paper', options: { viewport: { width: 1440, height: 900 } } },
    { engine: webkit, name: 'iphone-heritage', theme: 'heritage', options: devices['iPhone 15'] },
    { engine: webkit, name: 'iphone-paper', theme: 'paper', options: devices['iPhone 15'] }
  ]) {
    const browser = await c.engine.launch();
    try {
      const ctx = await browser.newContext({ ...c.options, locale: 'en-US', reducedMotion: 'reduce', serviceWorkers: 'block' });
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [], countries: [], years: [], families: [], total: 0, books: [] } });
        return route.continue();
      });
      await ctx.addInitScript(theme => {
        localStorage.setItem('legacychain-onboarding', '1');
        localStorage.setItem('legacychain-language', 'en');
        localStorage.setItem('legacychain-theme', theme);
        localStorage.setItem('legacychain-theme-confirmed', '1');
        localStorage.setItem('legacychain-install-dismissed', '1');
      }, c.theme);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      page.setDefaultTimeout(15000);
      const nav = async () => {
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        await page.locator('.workspace-drawer').getByRole('button', { name: 'Book of Life', exact: true }).click();
        await page.locator('.book-premium-screen').waitFor();
      };
      const enter = async premium => {
        await page.goto(origin + (premium ? '/?book-v2-fixture=1' : '/'));
        await page.getByRole('button', { name: 'Try the demo without an account', exact: true }).click();
        await page.getByRole('button', { name: c.theme === 'paper' ? /^Papier |^Paper / : /^Heritage / }).first().click();
        const intro = page.locator('.workspace-intro .workspace-dismiss');
        if (await intro.isVisible()) await intro.click();
        await nav();
      };
      const capture = async (name, scope = '.book-premium-screen') => {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: join(out, `${c.name}-${name}.png`), animations: 'disabled', caret: 'hide' });
        const wd = await page.evaluate(() => ({ w: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
        assert.ok(wd.scroll <= wd.w + 2, JSON.stringify(wd));
        if (phase !== 'baseline' && axePath && existsSync(axePath)) {
          if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ path: axePath });
          const violations = await page.locator(scope).evaluate(async el => (await window.axe.run(el, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })).violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ html: n.html, failure: n.failureSummary })) })));
          results.push({ case: c.name, name, violations });
          assert.deepEqual(violations, []);
        }
      };
      await enter(false);
      await page.getByRole('button', { name: /UNLOCK PREMIUM/i }).waitFor();
      assert.equal(await page.locator('.book-premium-screen textarea').count(), 0);
      await capture('locked');
      await enter(true);
      const field = page.locator('.book-premium-screen textarea').first();
      await field.waitFor();
      await field.fill('A fictional summer in the hills. We gathered around the table and shared stories that I still remember.');
      const chapterButtons = page.locator('.book-chapter-button');
      await capture('editor');
      assert.equal(await page.getByRole('progressbar', { name: 'BOOK PROGRESS' }).getAttribute('aria-valuenow'), '6');
      await chapterButtons.nth(1).click();
      await chapterButtons.first().click();
      assert.match(await field.inputValue(), /^A fictional summer/);
      if (phase !== 'baseline') {
        const open = page.getByRole('button', { name: 'READ', exact: true });
        await open.click();
        const reader = page.locator('dialog.book-v2-reader');
        await reader.waitFor();
        await reader.getByText('A fictional summer in the hills.', { exact: false }).waitFor();
        assert.equal(await reader.locator('textarea').count(), 0);
        await capture('reader', 'dialog.book-v2-reader');
        await reader.locator('[data-reader-next]').click();
        await reader.locator('[data-reader-prev]').click();
        await reader.getByText('A fictional summer in the hills.', { exact: false }).waitFor();
        await page.keyboard.press('Escape');
        await reader.waitFor({ state: 'hidden' });
        assert.match(await field.inputValue(), /^A fictional summer/);
        const save = page.locator('.book-premium-screen button.btn-amber').last();
        await field.fill('x'.repeat(3001));
        assert.equal(await save.isDisabled(), true);
        await field.fill('A fictional summer in the hills. We gathered around the table and shared stories that I still remember.');
        await save.click();
        assert.equal(await field.getAttribute('readonly'), '');
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        assert.equal(await field.getAttribute('readonly'), null);
      }
      assert.deepEqual(errors, []);
      console.log('PASS', c.name, phase, 'premium gate, chapter navigation, draft and screenshots');
      await ctx.close();
    } finally { await browser.close(); }
  }
} finally {
  writeFileSync(join(out, 'audit.json'), JSON.stringify(results, null, 2));
  await server.close();
}
