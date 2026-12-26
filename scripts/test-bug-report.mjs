import { chromium } from 'playwright';

const baseUrl = process.env.LEGACYCHAIN_URL || 'http://127.0.0.1:3010';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ serviceWorkers: 'block',  viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
const reports = [];

await page.route('**/api/bug-reports', async route => {
  reports.push(JSON.parse(route.request().postData() || '{}'));
  await route.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true,"reference":"99999999-1111-4000-8000-111111111111"}' });
});

await page.addInitScript(() => {
  localStorage.setItem('legacychain-onboarding', '1');
  localStorage.removeItem('legacychain-language');
});
await page.route('https://**', route => route.fulfill({ body: '' }));
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Essayer la démo sans compte/i }).click();
await page.getByRole("button", { name: /Heritage/i }).first().click();
await page.getByRole('button', { name: 'SIGNALER UN BUG' }).click();
await page.getByRole('dialog').waitFor();
await page.getByText('Aidez-nous à améliorer LegacyChain').waitFor();
await page.getByLabel('QUE S’EST-IL PASSÉ ?').fill('Le bouton de test ne répond pas après le premier clic.');
await page.getByRole('button', { name: 'ENVOYER LE SIGNALEMENT' }).click();
await page.getByText('SIGNALEMENT REÇU').waitFor();
await page.getByText('99999999-1111-4000-8000-111111111111').waitFor();
await page.getByRole('dialog').locator('a[href="/support.html"]').waitFor();

if (reports.length !== 1) throw new Error('The bug report was not submitted exactly once.');
if (reports[0].contactEmail !== '') throw new Error('Optional contact email should be empty by default.');
if (reports[0].language !== 'fr' || !reports[0].viewport || !reports[0].browser) {
  throw new Error('Technical report context is incomplete.');
}

await browser.close();
console.log('Bug report test passed: modal, French copy, submission and technical context.');
