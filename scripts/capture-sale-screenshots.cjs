const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const outDir = path.resolve(__dirname, '..', 'sale-screenshots-2026-09-02');

async function screenshot(page, name, fullPage = false) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file, fullPage });
  return file;
}

async function waitSettled(page, ms = 2200) {
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(ms);
}

async function setTheme(page, theme) {
  await page.evaluate((nextTheme) => {
    localStorage.setItem('legacychain-onboarding', '1');
    localStorage.setItem('legacychain-language', 'en');
    localStorage.setItem('legacychain-theme', nextTheme);
    localStorage.setItem('legacychain-theme-confirmed', '1');
  }, theme);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
}

async function openMenuTab(page, tabText) {
  await page.locator('button[aria-label="Menu"]').click();
  await page.waitForTimeout(450);
  await page.getByText(tabText, { exact: false }).first().click();
  await page.waitForTimeout(1800);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1100 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on('dialog', async (dialog) => {
    if (dialog.type() === 'prompt') await dialog.accept('Marie Dupont');
    else await dialog.dismiss();
  });

  const files = [];

  await page.goto('http://127.0.0.1:5179/');
  await waitSettled(page);

  await setTheme(page, 'heritage');
  files.push(await screenshot(page, '01-home-heritage-desktop.png'));

  await setTheme(page, 'paper');
  files.push(await screenshot(page, '02-home-paper-desktop.png'));

  await page.getByRole('button', { name: /Continue without an account/i }).click();
  await page.waitForTimeout(900);
  await page.getByText('Heritage', { exact: true }).click();
  await page.waitForTimeout(2500);

  files.push(await screenshot(page, '03-voices-heritage-desktop.png'));
  await openMenuTab(page, 'Family Legacy');
  files.push(await screenshot(page, '04-family-legacy-heritage-desktop.png'));
  await openMenuTab(page, 'Family Tree');
  files.push(await screenshot(page, '05-family-tree-heritage-desktop.png'));
  await openMenuTab(page, 'Origins');
  files.push(await screenshot(page, '06-origins-premium-heritage-desktop.png'));
  await openMenuTab(page, 'Journey');
  files.push(await screenshot(page, '07-life-journey-heritage-desktop.png'));
  await openMenuTab(page, 'Book of Life');
  files.push(await screenshot(page, '08-book-heritage-desktop.png'));

  await page.locator('button[aria-label="Menu"]').click();
  await page.waitForTimeout(450);
  await page.getByText('Papier', { exact: true }).click();
  await page.waitForTimeout(1200);
  await page.getByText('Voices of Humanity', { exact: false }).first().click();
  await page.waitForTimeout(1800);
  files.push(await screenshot(page, '09-voices-paper-desktop.png'));

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(1200);
  files.push(await screenshot(page, '10-voices-paper-mobile.png'));
  await page.getByText('Family Tree', { exact: false }).last().click();
  await page.waitForTimeout(1500);
  files.push(await screenshot(page, '11-family-tree-paper-mobile.png'));

  await browser.close();
  console.log(JSON.stringify({ outDir, files }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
