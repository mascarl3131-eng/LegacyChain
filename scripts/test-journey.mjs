import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import ts from 'typescript';

const root = fileURLToPath(new URL('../', import.meta.url));
const city = { id: 'city-1', city: 'Paris', country: 'France' };
const car = { id: 'car-1', model: 'Renault 4' };

async function checkEndpoint() {
  const source = await readFile(new URL('../api/family-journey.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } });
  const exports = {};
  let row = { cities: [city], cars: [car], updated_at: 'legacy' };
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: () => ({ data: row }),
    update: data => {
      const filters = {};
      const write = {
        eq(field, value) { filters[field] = value; return write; },
        select() { return write; },
        maybeSingle() {
          assert.equal(filters.family_id, 'family');
          if (filters.updated_at !== row.updated_at) return {data:null};
          row = data;
          return {data:row};
        },
      };
      return write;
    },
    insert: () => ({select: () => ({maybeSingle: () => ({error:{code:'23505'}})})}),
    upsert: data => { row = data; return {}; },
  };
  const mockServer = { getAdminSupabase: () => ({ from: () => query }), getAuthenticatedUser: () => ({ id: 'user' }) };
  new Function('require', 'exports', compiled.outputText)(() => mockServer, exports);
  async function call(method, body, expected = 200) {
    let status;
    const result = await exports.default({ method, body, url: '/api/family-journey?familyId=family' }, {
      status(code) { status = code; return this; },
      json(data) { return data; },
    });
    assert.equal(status, expected);
    return result;
  }
  const legacy = await call('GET');
  assert.deepEqual(legacy.items.map(item => [item.section, item.title]), [['cities', 'Paris'], ['cars', 'Renault 4']]);
  await call('PUT', { familyId: 'family', items: legacy.items });
  const roundTrip = await call('GET');
  assert.deepEqual(roundTrip.items, legacy.items);
  assert.equal(roundTrip.cities[0].city, 'Paris');
  assert.equal(roundTrip.cars[0].model, 'Renault 4');
  for (const expectedUpdatedAt of [null, '2000-01-01T00:00:00Z']) {
    await call('PUT', {familyId:'family', items:[], expectedUpdatedAt}, 409);
    assert.deepEqual((await call('GET')).items, legacy.items);
  }
  await call('PUT', { familyId: 'family', items: [], expectedUpdatedAt: roundTrip.updatedAt });
  assert.deepEqual((await call('GET')).items, []);
}

await checkEndpoint();

const fixture = await build({
  stdin: {
    contents: `
      import { createRoot } from 'react-dom/client';
      import { FamilySync } from './src/lib/familySync.ts';
      import { openVault } from './src/lib/vault.ts';
      import Journey from './src/tabs/LifeJourneyTab.tsx';
      const root = createRoot(document.getElementById('root'));
      window.switchFamily = id => { window.fixtureFamily = id; root.render(<><FamilySync /><Journey /></>); };
      openVault().then(() => window.switchFamily('alpha'));
    `,
    loader: 'tsx',
    resolveDir: root,
  },
  bundle: true,
  jsx: 'automatic',
  write: false,
  plugins: [{
    name: 'journey-store',
    setup(builder) {
      builder.onResolve({ filter: /^@\/lib\/(store|i18n)$/ }, args => ({ path: args.path, namespace: 'fixture' }));
      builder.onLoad({ filter: /./, namespace: 'fixture' }, args => ({
        contents: args.path.endsWith('/i18n')
          ? 'export const t = key => key;'
          : `export const useStore = () => ({
              familyName: 'PrivateSurname',
              session: window.fixtureFamily ? { user: { id: 'tester' }, access_token: 'fixture-token' } : null,
              familyVerified: true, activeFamilyId: window.fixtureFamily, lang: 'en',
              showNotif: message => window.notifications.push(message),
            });`,
      }));
    },
  }],
});

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(7000);
  const origin = 'http://127.0.0.1:4139';
  const cacheKey = 'legacychain-life-journey-["tester","alpha",null]';
  const pendingKey = 'legacychain-pending-journey-["tester","beta"]';
  const cached = JSON.stringify({ cities: [city], cars: [car] });
  const writes = [];
  let releaseAlpha;
  const alphaGate = new Promise(resolve => { releaseAlpha = resolve; });
  await page.addInitScript(({ cacheKey, cached }) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(cacheKey, cached);
      localStorage.setItem('legacychain-life-journey-["guest",null,"PrivateSurname"]',
        JSON.stringify({cities:[{city:'GuestCity'}]}));
      sessionStorage.setItem('seeded', '1');
    }
    window.notifications = [];
  }, { cacheKey, cached });
  async function checkEncrypted(key, text) {
    await page.waitForFunction(async ({ key, text }) => {
      const result = request => new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const db = await result(indexedDB.open('legacychain-vault'));
      try {
        const record = await result(db.transaction('records').objectStore('records').get(key));
        return record?.iv.byteLength === 12 && record.cipher.byteLength > 16 &&
          !new TextDecoder().decode(record.cipher).includes(text) &&
          localStorage.getItem(key) === null && !JSON.stringify(localStorage).includes(text);
      } finally { db.close(); }
    }, { key, text });
  }
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="root"></div><script src="/fixture.js"></script>' });
    if (url.pathname === '/fixture.js') return route.fulfill({ contentType: 'application/javascript', body: fixture.outputFiles[0].text });
    if (url.pathname !== '/api/family-journey') return route.fulfill({ status: 404 });
    if (request.method() === 'PUT') {
      writes.push(request.postDataJSON());
      if (writes.length > 2) return route.fulfill({status:409,json:{}});
      if (writes.length > 1) return route.fulfill({json: {ok:true, updatedAt: 'next'}});
      return route.fulfill({ status: 500, json: { error: 'fixture save failure' } });
    }
    if (url.searchParams.get('familyId') === 'alpha') {
      await alphaGate;
      return route.fulfill({ status: 503, json: { error: 'fixture load failure' } });
    }
    return route.fulfill({ json: { cities: [city], cars: [car], updatedAt: 'legacy' } });
  });

  await page.goto(origin);
  await page.getByText('loading', { exact: true }).waitFor();
  await checkEncrypted(cacheKey, 'Paris');
  releaseAlpha();
  const title = page.getByPlaceholder('city', { exact: true });
  await title.waitFor();
  assert.equal(await title.inputValue(), 'Paris');
  assert.equal(await title.isDisabled(), true);
  await page.waitForTimeout(550);
  assert.deepEqual(writes, []);
  await page.reload();
  await title.waitFor();
  assert.equal(await title.inputValue(), 'Paris');
  assert.equal(await title.isDisabled(), true);

  await page.evaluate(() => window.switchFamily('beta'));
  await page.locator('input[placeholder="city"]:enabled').waitFor();
  assert.equal(await title.isEnabled(), true);
  await page.waitForTimeout(550);
  assert.deepEqual(writes, []);
  await page.getByRole('button', {name:'addCity'}).click();
  await page.waitForTimeout(650);
  assert.equal(await title.count(), 2);
  assert.deepEqual(writes, []);
  await page.getByRole('button', {name:'delete'}).last().click();
  await title.fill('Lyon');
  await page.waitForFunction(() => window.notifications.length === 2);
  assert.deepEqual(writes.map(({ familyId, items }) => [familyId, items.map(item => item.title)]), [['beta', ['Lyon', 'Renault 4']]]);
  assert.deepEqual(await page.evaluate(() => window.notifications), ['familyCloudError', 'familyCloudError']);
  await page.context().setOffline(true);
  await page.waitForFunction(() => !navigator.onLine);
  await title.fill('Bruxelles');
  await checkEncrypted(pendingKey, 'Bruxelles');
  await page.waitForTimeout(600);
  assert.equal(writes.length, 1);
  await page.evaluate(() => window.switchFamily('alpha'));
  await page.context().setOffline(false);
  await page.reload();
  await title.waitFor();
  assert.equal(await title.inputValue(), 'Paris');
  await page.waitForTimeout(600);
  assert.equal(writes.length, 1);
  await page.evaluate(() => window.switchFamily('beta'));
  await page.getByText('Sync pending').waitFor({state:'hidden'});
  await page.waitForTimeout(650);
  assert.equal(writes.length, 2);
  assert.equal(writes[1].items[0].title, 'Bruxelles');
  assert.equal(writes[1].expectedUpdatedAt, 'legacy');
  await title.fill('Bordeaux');
  await page.getByRole('alert').waitFor();
  assert.equal(writes[2].expectedUpdatedAt, 'next');
  assert.equal(await title.inputValue(), 'Bordeaux');
  await page.waitForTimeout(650);
  assert.equal(writes.length, 3);
  for (const reload of [false,true]) {
    if (reload) {
      await page.evaluate(()=>localStorage.setItem('legacychain-life-journey-["guest",null,"PrivateSurname"]',
        JSON.stringify({cities:[{city:'OlderCity'}]})));
      await page.reload();
    }
    await page.waitForFunction(()=>typeof window.switchFamily==='function');
    await page.evaluate(()=>window.switchFamily(null));
    await page.waitForFunction(()=>document.querySelector('input[placeholder="city"]')?.value==='GuestCity');
    const keys = await page.evaluate(async ()=>{
      const read = req=>new Promise(resolve=>{ req.onsuccess=()=>resolve(req.result); });
      const db = await read(indexedDB.open('legacychain-vault'));
      try { return await read(db.transaction('records').objectStore('records').getAllKeys()); }
      finally { db.close(); }
    });
    assert.ok(!JSON.stringify(keys).includes('PrivateSurname'));
    if (reload) assert.ok(keys.some(key=>key.startsWith('archive-legacychain-life-journey-guest-')));
    const guestKey = keys.find(key=>key.startsWith('legacychain-life-journey-guest-'));
    assert.ok(guestKey);
    await checkEncrypted(guestKey,'GuestCity');
  }
  console.log('Guest journey restored after migration and reload without surname in record keys.');
} finally {
  await browser.close();
}

console.log('Journey checks passed (encrypted migration, reload, failed GET, offline edits, reconnect, failed PUT and version conflicts).');
