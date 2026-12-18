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
    upsert: data => { row = data; return {}; },
  };
  const mockServer = { getAdminSupabase: () => ({ from: () => query }), getAuthenticatedUser: () => ({ id: 'user' }) };
  new Function('require', 'exports', compiled.outputText)(() => mockServer, exports);
  async function call(method, body) {
    let status;
    const result = await exports.default({ method, body, url: '/api/family-journey?familyId=family' }, {
      status(code) { status = code; return this; },
      json(data) { return data; },
    });
    assert.equal(status, 200);
    return result;
  }
  const legacy = await call('GET');
  assert.deepEqual(legacy.items.map(item => [item.section, item.title]), [['cities', 'Paris'], ['cars', 'Renault 4']]);
  await call('PUT', { familyId: 'family', items: legacy.items });
  const roundTrip = await call('GET');
  assert.deepEqual(roundTrip.items, legacy.items);
  assert.equal(roundTrip.cities[0].city, 'Paris');
  assert.equal(roundTrip.cars[0].model, 'Renault 4');
  await call('PUT', { familyId: 'family', items: [] });
  assert.deepEqual((await call('GET')).items, []);
}

await checkEndpoint();

const fixture = await build({
  stdin: {
    contents: `
      import { createRoot } from 'react-dom/client';
      import Journey from './src/tabs/LifeJourneyTab.tsx';
      const root = createRoot(document.getElementById('root'));
      window.switchFamily = id => { window.fixtureFamily = id; root.render(<Journey />); };
      window.switchFamily('alpha');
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
              session: { user: { id: 'tester' }, access_token: 'fixture-token' },
              activeFamilyId: window.fixtureFamily, lang: 'en',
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
  const cached = JSON.stringify({ cities: [city], cars: [car] });
  const writes = [];
  let releaseAlpha;
  const alphaGate = new Promise(resolve => { releaseAlpha = resolve; });
  await page.addInitScript(({ cacheKey, cached }) => {
    localStorage.setItem(cacheKey, cached);
    window.notifications = [];
  }, { cacheKey, cached });
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<div id="root"></div><script src="/fixture.js"></script>' });
    if (url.pathname === '/fixture.js') return route.fulfill({ contentType: 'application/javascript', body: fixture.outputFiles[0].text });
    if (url.pathname !== '/api/family-journey') return route.fulfill({ status: 404 });
    if (request.method() === 'PUT') {
      writes.push(request.postDataJSON());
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
  assert.equal(await page.evaluate(key => localStorage.getItem(key), cacheKey), cached);
  releaseAlpha();
  const title = page.getByPlaceholder('city', { exact: true });
  await title.waitFor();
  assert.equal(await title.inputValue(), 'Paris');
  assert.equal(await title.isDisabled(), true);
  await page.waitForTimeout(550);
  assert.deepEqual(writes, []);
  assert.equal(await page.evaluate(key => localStorage.getItem(key), cacheKey), cached);

  await page.evaluate(() => window.switchFamily('beta'));
  await page.locator('input[placeholder="city"]:enabled').waitFor();
  assert.equal(await title.isEnabled(), true);
  await page.waitForTimeout(550);
  assert.deepEqual(writes, []);
  await title.fill('Lyon');
  await page.waitForFunction(() => window.notifications.length === 2);
  assert.deepEqual(writes.map(({ familyId, items }) => [familyId, items.map(item => item.title)]), [['beta', ['Lyon', 'Renault 4']]]);
  assert.deepEqual(await page.evaluate(() => window.notifications), ['familyCloudError', 'familyCloudError']);
} finally {
  await browser.close();
}

console.log('Journey checks passed (legacy records, failed GET, real edit and failed PUT).');
