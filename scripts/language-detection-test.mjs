import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
const cases = [
  ['fr-FR', 'Essayer la démo sans compte'],
  ['es-ES', 'Probar la demo sin cuenta'],
  ['ar-SA', 'جرّب العرض التجريبي بدون حساب'],
  ['ja-JP', 'アカウントなしでデモを試す'],
];

for (const [locale, expected] of cases) {
  const context = await browser.newContext({ serviceWorkers: 'block', locale });
  const page = await context.newPage();
  await page.addInitScript(() => {
    localStorage.setItem('legacychain-onboarding', '1');
    localStorage.removeItem('legacychain-language');
  });
  await page.route('https://**', route => route.fulfill({ body: '' }));
await page.goto(process.env.LEGACYCHAIN_URL || 'http://127.0.0.1:3000', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: expected }).waitFor();
  console.log(`${locale}: ${expected}`);
  await context.close();
}

await browser.close();
console.log('Language detection passed.');
