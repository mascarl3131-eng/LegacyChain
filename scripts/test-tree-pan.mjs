import { chromium } from 'playwright';

const baseUrl = process.env.LEGACYCHAIN_URL || 'http://127.0.0.1:3010';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ serviceWorkers: 'block',  viewport: { width: 620, height: 800 } });
const errors = [];

page.on('pageerror', error => errors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error' && !message.text().includes('ERR_NETWORK_ACCESS_DENIED')) {
    errors.push(message.text());
  }
});

await page.addInitScript(() => localStorage.setItem('legacychain-onboarding', '1'));
await page.route('https://**', route => route.fulfill({ body: '' }));
await page.goto(baseUrl, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: /Try the demo without an account/i }).click();
await page.getByRole("button", { name: /Heritage/i }).first().click();
await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Family Tree' }).click();

const canvas = page.getByTestId('tree-pan-canvas');
await canvas.waitFor();
await canvas.scrollIntoViewIfNeeded();
await canvas.evaluate(element => { element.scrollLeft = 20; });
const before = await canvas.evaluate(element => element.scrollLeft);
const box = await canvas.boundingBox();
if (!box) throw new Error('Tree canvas is not visible.');

await page.mouse.move(box.x + 120, box.y + 35);
await page.mouse.down({ button: 'left' });
await page.mouse.move(box.x + 50, box.y + 35, { steps: 8 });
await page.mouse.up({ button: 'left' });
const after = await canvas.evaluate(element => element.scrollLeft);
if (after <= before) throw new Error(`Tree did not pan: ${before} → ${after}`);

await page.getByRole('button', { name: /Robert/ }).click();
await page.getByText(/Robert/, { exact: false }).last().waitFor();

await page.getByLabel('FIRST NAME', { exact: true }).fill('Robin');
await page.getByRole('button', {name: 'SAVE MEMBER'}).click();
const saved = await (await page.waitForFunction(async () => {
  const id = 'legacychain-guest-tree';
  if (localStorage.getItem(id)) throw new Error('Tree in plaintext');
  const get = req => new Promise((resolve,reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const db = await get(indexedDB.open('legacychain-vault'));
  try {
    const record = await get(db.transaction('records').objectStore('records').get(id));
    if (!record) return false;
    const key = await get(db.transaction('keys').objectStore('keys').get('device'));
    const additionalData = new TextEncoder().encode(JSON.stringify([1,id,'']));
    const bytes = await crypto.subtle.decrypt({name:'AES-GCM',iv:record.iv,additionalData},key,record.cipher);
    return JSON.parse(new TextDecoder().decode(bytes));
  } finally { db.close(); }
})).jsonValue();
if (saved.nodes.length !== 6 || saved.nodes[0].n !== 'Robin Doe' || saved.links.length !== 8) {
  throw new Error('Renaming a member must keep all eight family relationships.');
}
await browser.close();
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`Tree pan test passed: scrollLeft ${before} → ${after}, member click preserved.`);
