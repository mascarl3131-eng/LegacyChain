import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { preview } from 'vite';

const port = 4179;
const base = `http://127.0.0.1:${port}`;
const output = process.env.LEGACYCHAIN_QA_DIR || join(homedir(), 'LegacyChain-QA');
const label = process.argv[2] || 'visual';
assert.match(label, /^[a-z0-9_-]+$/i, 'Use letters, digits, hyphens or underscores for the screenshot label.');

const layouts = [
  { name: 'mobile', width: 390, height: 844, mobile: true, theme: 'Papier', otherTheme: 'Heritage' },
  { name: 'desktop', width: 1280, height: 900, mobile: false, theme: 'Heritage', otherTheme: 'Papier' },
];
const destinations = [
  ['Arbre généalogique', 'ARBRE GÉNÉALOGIQUE'],
  ['Origines & ADN', 'ORIGINES & ADN'],
  ['Parcours', 'PARCOURS DE VIE'],
  ['Défis', 'DÉFIS INTERGÉNÉRATIONNELS'],
  ['Livre de vie', 'LIVRE DE VIE'],
  ['Héritage familial', 'CHAÎNE FAMILIALE'],
  ["Voix de l'humanité", "VOIX DE L'HUMANITÉ"],
];
const themeIds = { Heritage: 'heritage', Papier: 'paper' };

async function assertButtonContrast(button, theme) {
  const contrast = await button.evaluate(element => {
    const style = getComputedStyle(element);
    const luminance = color => color.match(/[\d.]+/g).slice(0, 3).reduce((total, value, index) => {
      const srgb = Number(value) / 255;
      const linear = srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
      return total + linear * [0.2126, 0.7152, 0.0722][index];
    }, 0);
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  assert.ok(contrast >= 4.5, `${theme} Google button contrast is ${contrast.toFixed(2)}:1, expected at least 4.5:1`);
}

await mkdir(output, { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  for (const layout of layouts) {
    const context = await browser.newContext({
      viewport: { width: layout.width, height: layout.height },
      locale: 'fr-FR', isMobile: layout.mobile, hasTouch: layout.mobile,
      serviceWorkers: 'block',
    });
    try {
      await context.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== base) {
          if (url.pathname === '/auth/v1/authorize' && request.isNavigationRequest()) {
            return route.fulfill({ contentType: 'text/html', body: '<title>OAuth fixture</title>' });
          }
          return route.fulfill({ status: 204 });
        }
        if (url.pathname === '/api/admin-premium-preview' && url.searchParams.get('action') === 'landingStats') {
          return route.fulfill({ json: { families: 12, messages: 34, capsules: 56 } });
        }
        if (url.pathname === '/api/humanity-messages') {
          return route.fulfill({ json: { messages: [], total: 0, countries: [], years: [], countryCounts: {} } });
        }
        if (url.pathname.startsWith('/api/')) return route.fulfill({ json: {} });
        return route.continue();
      });

      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => {
        errors.push(error.message);
        console.error(`${layout.name}: ${error.message}`);
      });
      page.setDefaultTimeout(6000);
      const capture = name => page.screenshot({
        path: join(output, `${label}-${layout.name}-${name}.png`), animations: 'disabled',
      });
      const skip = page.getByRole('button', { name: /^Passer/i });
      const guest = page.getByRole('button', { name: 'Essayer la démo sans compte', exact: true });
      const google = page.getByRole('button', { name: 'Continuer avec Google', exact: true });
      const themeState = theme => page.waitForFunction(id => document.documentElement.dataset.theme === id, themeIds[theme]);

      await page.goto(base);
      await skip.waitFor();
      // Keep the brief welcome visible while taking the visual regression screenshot.
      await page.locator('.welcome-language select').focus();
      assert.equal(await page.evaluate(() => localStorage.getItem('legacychain-onboarding')), null);
      await capture('onboarding');
      await skip.click();
      await guest.waitFor();
      await page.getByText(/12 familles/).waitFor();
      await page.reload();
      await guest.waitFor();
      assert.equal(await skip.count(), 0);
      assert.equal(await page.evaluate(() => localStorage.getItem('legacychain-onboarding')), '1');

      await themeState('Heritage');
      await assertButtonContrast(google, 'Heritage');
      await capture('landing-heritage');
      const paper = page.getByRole('button', { name: 'Papier', exact: true });
      await paper.click();
      await themeState('Papier');
      await assertButtonContrast(google, 'Papier');
      assert.equal(await paper.getAttribute('aria-pressed'), 'true');
      await page.getByRole('heading', { level: 1 }).scrollIntoViewIfNeeded();
      await capture('landing-papier');
      const landingOverflows = await page.getByRole('main').evaluate(main => main.scrollWidth > main.clientWidth + 1);
      assert.equal(landingOverflows, false, `${layout.name} landing overflows horizontally`);

      const [request] = await Promise.all([
        page.waitForRequest(candidate => candidate.isNavigationRequest() && new URL(candidate.url()).pathname === '/auth/v1/authorize'),
        google.click(),
      ]);
      const authorize = new URL(request.url());
      assert.equal(authorize.protocol, 'https:');
      assert.equal(authorize.searchParams.get('provider'), 'google');
      assert.equal(authorize.searchParams.get('redirect_to'), `${base}/`);
      await page.waitForURL(authorize.href);
      assert.equal(await page.title(), 'OAuth fixture');
      await page.goto(base);
      await guest.waitFor();
      await themeState('Papier');

      await page.locator('summary').filter({ hasText: /^NOM$/ }).click();
      await page.getByRole('textbox', { name: 'NOM' }).fill('Ada Test');
      await guest.click();
      await page.getByText('Choisis ton thème', { exact: true }).waitFor();
      await capture('theme-picker');
      await page.getByRole('button', { name: new RegExp(`^${layout.theme} `) }).click();
      await themeState(layout.theme);

      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      const drawer = page.locator('div[aria-hidden="false"]');
      const content = page.locator('.app-scroll-region');
      const mobileNav = page.getByRole('navigation', { name: 'Mobile navigation', includeHidden: true });
      await menu.waitFor();
      await mobileNav.waitFor({ state: layout.mobile ? 'visible' : 'hidden' });
      await content.getByText("VOIX DE L'HUMANITÉ", { exact: true }).waitFor();
      await capture(`home-${themeIds[layout.theme]}`);
      await menu.click();
      await drawer.getByText('Ada Test', { exact: true }).waitFor();
      await drawer.getByText('Mode invité', { exact: true }).waitFor();
      await drawer.getByRole('button', { name: new RegExp(`^${layout.otherTheme} `) }).click();
      await themeState(layout.otherTheme);
      await drawer.getByRole('button', { name: 'FERMER' }).click();
      await drawer.waitFor({ state: 'hidden' });
      await capture(`home-${themeIds[layout.otherTheme]}`);

      for (const [name, title] of destinations) {
        await menu.click();
        await drawer.getByRole('button', { name }).click();
        await content.getByText(title, { exact: true }).waitFor();
        if (name === 'Livre de vie') {
          await content.getByRole('button', { name: /DÉBLOQUER PREMIUM/ }).waitFor();
          assert.equal(await content.locator('textarea').count(), 0, 'Guests must not see the book editor');
        }
      }
      if (layout.mobile) {
        await mobileNav.getByRole('button', { name: 'Arbre généalogique' }).click();
        await content.getByText('ARBRE GÉNÉALOGIQUE', { exact: true }).waitFor();
        await capture('mobile-navigation');
      }
      await page.reload();
      await guest.waitFor();
      await themeState(layout.otherTheme);
      assert.deepEqual(errors, [], `${layout.name} browser errors`);
      console.log(`${layout.name}: onboarding, themes, Google redirect, named guest and navigation passed`);
    } finally {
      await context.close();
    }
  }
  console.log(`Screenshots saved to ${output}`);
} finally {
  await browser?.close();
  await server.close();
}
