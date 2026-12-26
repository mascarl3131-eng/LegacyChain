import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const port = 4187;
const remote = process.env.LEGACYCHAIN_PREVIEW;
const origin = remote ? new URL(remote).origin : `http://127.0.0.1:${port}`;
const familyA = '10000000-0000-4000-8000-000000000001';
const familyB = '10000000-0000-4000-8000-000000000002';
const userId = '20000000-0000-4000-8000-000000000001';
const invite = 'a'.repeat(43);
const pendingInviteKey = 'legacychain-pending-invite';
const guestTreeKey = 'legacychain-guest-tree';
const tree = name => ({ nodes: [{ id: 1, n: name, b: 1980, x: 0, y: 0, gen: 0 }], links: [] });
const guestTree = tree('GuestLocal');
const families = [
  { role: 'member', family: { id: familyA, name: 'Fixture Alpha' } },
  { role: 'member', family: { id: familyB, name: 'Fixture Beta' } },
];
const trees = new Map([[familyA, tree('AlphaOnly')], [familyB, tree('BetaOnly')]]);
const treeWrites = [];
const storageMethods = [];
const uploadedMessages = [];
const media = new Map();
const attempts = [];
const offlineMessage = 'Offline family album';
let failedRefreshes = 0;
const treeReads = [];
const inviteRequests = [];
let releaseBeta;
const betaGate = new Promise(resolve => { releaseBeta = resolve; });

// Only static assets come from the preview. Supabase and API requests use fixtures.
const server = remote ? null : await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE ' + new URL(origin).hostname] });
  const context = await browser.newContext({
    locale: 'en-US', viewport: { width: 1100, height: 900 },
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: 'legacychain-onboarding', value: '1' },
      { name: guestTreeKey, value: JSON.stringify(guestTree) },
    ] }] },
  });
  await context.routeWebSocket('**/*', socket => socket.close());
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) {
      if (url.pathname === '/auth/v1/authorize') {
        return route.fulfill({ contentType: 'text/html', body: '<title>OAuth fixture</title>' });
      }
      if (url.pathname === '/rest/v1/premium_entitlements') return route.fulfill({ json: {status:'active'} });
      if (url.pathname.startsWith('/storage/v1/object/')) {
        storageMethods.push(request.method());
        if (request.method() === 'POST') {
          const upload = new Response(request.postDataBuffer(), { headers: request.headers() });
          const file = (await upload.formData()).get('');
          const path = url.pathname.split('/family-media/')[1];
          const data = Buffer.from(await file.arrayBuffer());
          if (media.has(path)) {
            assert.ok(data.equals(media.get(path).body));
            return route.fulfill({ status: 409, json: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' } });
          }
          media.set(path, { body: data, contentType: file.type });
        }
        return route.fulfill({json:{Key:'sample'}});
      }
      return route.fulfill({ status: 204 });
    }
    if (url.pathname === '/api/families') {
      if (request.method() === 'GET') return route.fulfill({ json: { families } });
      const data = request.postDataJSON();
      inviteRequests.push({ data, authorization: request.headers().authorization });
      return route.fulfill({ json: { familyId: familyA } });
    }
    if (url.pathname === '/api/family-messages') {
      if (request.method() === 'POST') {
        const message = request.postDataJSON();
        if (message.message === offlineMessage) {
          attempts.push(message);
          if (attempts.length > 1) return route.fulfill({ status: 200, json: { id: attempts[0].requestId } });
          // Commit the first delivery, then lose the acknowledgement.
          uploadedMessages.push(message);
          return route.fulfill({ status: 503, json: { error: 'Lost acknowledgement' } });
        }
        uploadedMessages.push(message);
        return route.fulfill({status:201,json:{id:message.requestId || 'sample'}});
      }
      if (uploadedMessages.length) {
        failedRefreshes++;
        return route.fulfill({status:503,json:{error:'Fixture read failure'}});
      }
    }
    if (url.pathname === '/api/family-tree') {
      if (request.method() !== 'GET') {
        treeWrites.push({ method: request.method(), body: request.postData() });
        const update = request.postDataJSON();
        if (update.familyId !== familyB) return route.fulfill({status:403, json:{}});
        const updatedAt = new Date().toISOString();
        trees.set(familyB, {nodes:update.nodes, links:update.links, updatedAt});
        return route.fulfill({json: {ok:true, updatedAt}});
      }
      const id = url.searchParams.get('familyId');
      treeReads.push(id);
      if (id === familyB) await betaGate;
      return route.fulfill({ json: trees.get(id) ?? { nodes: [], links: [] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [] } });
    if (request.method() !== 'GET' || request.headers().authorization) return route.abort();
    return route.continue();
  });

  const page = await context.newPage();
  page.setDefaultTimeout(remote ? 30000 : 10000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const drawer = page.locator('div[aria-hidden="false"]');
  const picker = page.getByRole('button', { name: /^Heritage / });
  const content = page.locator('.app-scroll-region');
  const openLegacy = async () => {
    await menu.click();
    await drawer.getByRole('button', { name: /Family Legacy/ }).click();
    await content.locator('textarea').first().waitFor();
  };
  async function checkVault(key, text, mediaCount = 0, previousIv = '') {
    const state = await page.waitForFunction(async ({ key, text, mediaCount, previousIv }) => {
      const result = request => new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const db = await result(indexedDB.open('legacychain-vault'));
      try {
        const store = db.transaction('records').objectStore('records');
        const keys = await result(store.getAllKeys());
        const blobs = keys.filter(k => k.startsWith('legacychain-media-'));
        if (blobs.length !== mediaCount) return false;
        if (!text) return !keys.includes(key);
        const records = await Promise.all([key, ...blobs].map(k => result(store.get(k))));
        const valid = records.every(record => record?.iv?.byteLength === 12 && record.cipher?.byteLength > 16 &&
          !new TextDecoder().decode(record.cipher).includes(text) && !JSON.stringify(record).includes(text));
        return valid && String(records[0].iv) !== previousIv && String(records[0].iv);
      } finally {
        db.close();
      }
    }, { key, text, mediaCount, previousIv }, { polling: 100 });
    assert.equal(await page.evaluate(({ key, text }) => {
      const raw = JSON.stringify(localStorage);
      return !localStorage.getItem(key) && (!text || !raw.includes(text)) &&
        !raw.includes('legacychain-media-') && !raw.includes('data:image') && !raw.includes('blob:');
    }, { key, text }), true);
    return state.jsonValue();
  }
  const openTree = async () => {
    await menu.click();
    await drawer.getByRole('button', { name: 'Family Tree' }).click();
  };

  await page.goto(origin);
  await page.getByRole('button', { name: 'Try the demo without an account', exact: true }).click();
  await picker.click();
  await openTree();
  await content.getByText('GuestLocal', { exact: true }).waitFor();
  assert.deepEqual(treeReads, []);
  assert.deepEqual(treeWrites, []);

  for (const separator of ['?', '#']) {
    await page.goto(`${origin}/${separator}familyInvite=${invite}&joinSource=whatsapp`);
    await page.waitForFunction(() => !location.href.includes('familyInvite'));
    assert.equal(await page.evaluate(key=>sessionStorage.getItem(key),pendingInviteKey), 'familyInvite='+invite+'&joinSource=whatsapp');
  }
  const [authorize] = await Promise.all([
    page.waitForRequest(request => request.isNavigationRequest() && new URL(request.url()).pathname === '/auth/v1/authorize'),
    page.getByRole('button', { name: 'Continue with Google', exact: true }).click(),
  ]);
  const authUrl = new URL(authorize.url());
  await page.waitForURL(authUrl.href);
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const encode = payload => Buffer.from(JSON.stringify(payload)).toString('base64url');
  const accessToken = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: userId, exp: expiresAt })}.fixture`;
  const session = {
    access_token: accessToken, refresh_token: 'fixture-refresh', expires_at: expiresAt, token_type: 'bearer',
    user: { id: userId, email: 'family@example.invalid', aud: 'authenticated', app_metadata: {}, user_metadata: { full_name: 'Fixture User' } },
  };
  await context.addInitScript(({ key, session, origin }) => {
    if (location.origin === origin && location.pathname === '/qa-oauth-return') {
      localStorage.setItem(key, JSON.stringify(session));
    }
  }, { key: `sb-${authUrl.hostname.split('.')[0]}-auth-token`, session, origin });

  await page.goto(`${origin}/qa-oauth-return`);
  await page.evaluate(() => history.replaceState({}, '', '/'));
  await page.getByText('WhatsApp invitation accepted. Welcome to the family space.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), pendingInviteKey), null);
  assert.deepEqual(inviteRequests, [{ data: { action: 'accept', token: invite }, authorization: `Bearer ${accessToken}` }]);
  await menu.waitFor();
  assert.equal(await picker.count(), 0);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await openLegacy();
  await openTree();
  await content.getByText('AlphaOnly', { exact: true }).waitFor();
  assert.equal(await content.getByText('GuestLocal', { exact: true }).count(), 0);

  await menu.click();
  await drawer.getByRole('button', { name: 'Invite Family' }).click();
  const dialog = page.getByRole('dialog');
  const [betaRequest] = await Promise.all([
    page.waitForRequest(request => new URL(request.url()).searchParams.get('familyId') === familyB
      && new URL(request.url()).pathname === '/api/family-tree'),
    dialog.getByRole('combobox', { name: 'FAMILY SPACE' }).selectOption(familyB),
  ]);
  assert.equal(betaRequest.headers().authorization, `Bearer ${accessToken}`);
  await dialog.getByRole('button', { name: 'CLOSE' }).click();
  await content.getByRole('status').filter({ hasText: 'Connecting to the family tree' }).waitFor();
  assert.equal(await content.getByText('AlphaOnly', { exact: true }).count(), 0);
  assert.equal(await content.getByText('GuestLocal', { exact: true }).count(), 0);
  assert.deepEqual(treeWrites, []);
  releaseBeta();

  await content.getByText('BetaOnly', { exact: true }).waitFor();
  await content.getByText('BetaOnly', { exact: true }).click();
  const firstName = page.getByLabel('FIRST NAME', { exact: true });
  await firstName.fill('Draft');
  const observedPoll = await page.waitForRequest(request => request.method() === 'GET'
    && new URL(request.url()).pathname === '/api/family-tree'
    && new URL(request.url()).searchParams.get('familyId') === familyB);
  await observedPoll.response();
  assert.equal(await firstName.inputValue(), 'Draft');
  assert.equal(await content.getByText('AlphaOnly', { exact: true }).count(), 0);
  assert.equal(await content.getByText('GuestLocal', { exact: true }).count(), 0);
  assert.deepEqual([...new Set(treeReads)], [familyA, familyB]);
  assert.deepEqual(treeWrites, []);
  await checkVault(guestTreeKey, 'GuestLocal');
  await context.setOffline(true);
  await page.getByText(/Offline · sync paused/).waitFor();
  await page.getByRole('button', {name: 'SAVE MEMBER'}).click();
  const treeKey = 'legacychain-pending-tree-' + JSON.stringify([userId, familyB]);
  await checkVault(treeKey, 'Draft');
  await page.keyboard.press('Escape');
  await menu.click();
  await drawer.getByRole('button', { name: /Family Legacy/ }).click();
  await page.waitForTimeout(600);
  assert.deepEqual(treeWrites, []);
  await context.setOffline(false);
  await page.waitForResponse(res => res.request().method() === 'PUT' && new URL(res.url()).pathname === '/api/family-tree');
  await checkVault(treeKey);
  assert.equal(treeWrites.length, 1);
  assert.equal(JSON.parse(treeWrites[0].body).nodes[0].n, 'Draft');
  assert.equal(JSON.parse(treeWrites[0].body).familyId, familyB);
  assert.equal(JSON.parse(treeWrites[0].body).expectedUpdatedAt, null);
  console.log('Offline tree edit synced once after leaving the tab.');
  await content.locator('textarea').first().fill('A summer memory');
  await content.locator('input[type=file][accept="image/*"]').setInputFiles('public/legacychain-icon-192.png');
  await content.locator('img[src^="blob:"]').first().waitFor();
  await content.getByRole('button', { name: /SEAL THIS MESSAGE/ }).click();
  await page.waitForFunction(() => document.querySelector('.app-scroll-region textarea')?.value === '');
  assert.equal(uploadedMessages.length, 1);
  assert.ok(uploadedMessages[0].photoPath.startsWith(`${familyB}/${userId}/`));
  assert.deepEqual(storageMethods, ['POST']);
  console.log('A failed refresh after submission preserved the photo.');
  await content.locator('textarea').first().fill('Video memory');
  await content.getByRole('button', {name:/Tap to record or review a video/}).click();
  await page.waitForFunction(() => document.querySelector('video[autoplay]')?.currentTime > 0.7);
  await content.getByRole('button', {name:/Recording/}).click();
  await page.waitForFunction(() => document.querySelector('video[controls]')?.videoWidth > 0);
  await content.getByRole('button', { name: /SEAL THIS MESSAGE/ }).click();
  await page.waitForFunction(() => document.querySelector('.app-scroll-region textarea')?.value === '');
  assert.equal(uploadedMessages.length, 2);
  assert.ok(uploadedMessages[1].videoPath.startsWith(`${familyB}/${userId}/video-`));
  assert.deepEqual(storageMethods, ['POST','POST']);
  console.log('Synthetic camera recording, playable preview and simulated video upload passed.');
  const editor = content.locator('textarea').first();
  const queue = content.getByRole('button', {name:'Send when back online'});
  const key = 'legacychain-message-draft-' + JSON.stringify([userId, familyB]);
  const cancel = content.getByRole('button', {name:'Cancel sending and keep draft'});
  const submitted = req => req.method() === 'POST' && new URL(req.url()).pathname === '/api/family-messages';
  await checkVault(key);
  await context.setOffline(true);
  await queue.waitFor();
  await editor.fill('Private offline note');
  await checkVault(key, 'Private offline note');
  await queue.click();
  await cancel.click();
  await queue.waitFor();
  await context.setOffline(false);
  await content.getByRole('button', {name:/SEAL THIS MESSAGE/}).waitFor();
  await page.waitForFunction(() => !document.querySelector('.app-scroll-region fieldset .btn-primary')?.matches(':disabled'));
  assert.equal(uploadedMessages.length, 2);
  assert.equal(await editor.inputValue(), 'Private offline note');
  await context.setOffline(true);
  await queue.click();
  await cancel.waitFor();
  const delivery = page.waitForRequest(submitted);
  await context.setOffline(false);
  const posted = await delivery;
  assert.equal(posted.headers().authorization, 'Bearer ' + accessToken);
  assert.equal(posted.postDataJSON().familyId, familyB);
  assert.match(posted.postDataJSON().requestId, /^[a-f0-9-]{36}$/);
  assert.equal(posted.postDataJSON().message, 'Private offline note');
  await checkVault(key);
  assert.equal(await editor.inputValue(), '');
  assert.equal(uploadedMessages.length, 3);
  console.log('Offline draft, cancellation, authenticated delivery and cleanup passed.');

  await context.setOffline(true);
  await queue.waitFor();
  await editor.fill(offlineMessage);
  await content.locator('input[type=file][accept="image/*"]').setInputFiles('public/legacychain-icon-192.png');
  await content.locator('img[src^="blob:"]').first().waitFor();
  await content.getByRole('button', { name: 'Tap to start recording' }).click();
  const stop = content.getByRole('button', { name: /Recording/ });
  await stop.waitFor();
  await page.waitForTimeout(1100);
  await stop.click();
  await content.locator('audio[src^="blob:"]').waitFor({ state: 'attached' });
  await content.getByRole('button', { name: /Tap to record or review a video/ }).click();
  await page.waitForFunction(() => document.querySelector('video[autoplay]')?.currentTime > 0.7);
  await stop.click();
  await page.waitForFunction(() => document.querySelector('video[controls]')?.videoWidth > 0);
  const initialIv = await checkVault(key, offlineMessage, 3);
  await queue.click();
  await cancel.waitFor();
  await checkVault(key, offlineMessage, 3, initialIv);
  assert.deepEqual(storageMethods, ['POST', 'POST']);
  assert.equal(uploadedMessages.length, 3);
  const reload = await page.reload();
  assert.ok(reload.fromServiceWorker());
  await openLegacy();
  await cancel.waitFor();
  assert.equal(await editor.inputValue(), offlineMessage);
  await page.waitForFunction(() => document.querySelector('img[src^="blob:"]')?.naturalWidth > 0 &&
    document.querySelector('audio[src^="blob:"]')?.readyState >= 1 &&
    document.querySelector('video[controls]')?.videoWidth > 0);
  await checkVault(key, offlineMessage, 3);
  assert.deepEqual(storageMethods, ['POST', 'POST']);
  assert.equal(uploadedMessages.length, 3);
  console.log('Encrypted text, photo, microphone and camera restored after offline reload.');
  const lostAck = page.waitForResponse(res => submitted(res.request()) && res.status() === 503);
  await context.setOffline(false);
  await lostAck;
  await context.setOffline(true);
  await page.getByText(/Offline · sync paused/).waitFor();
  await checkVault(key, offlineMessage, 3);
  const retried = page.waitForRequest(submitted);
  await context.setOffline(false);
  assert.equal((await retried).headers().authorization, 'Bearer ' + accessToken);
  await checkVault(key);
  await page.waitForFunction(() => document.querySelector('.app-scroll-region textarea')?.value === '');
  assert.equal(attempts.length, 2);
  assert.deepEqual(attempts[0], attempts[1]);
  assert.equal(uploadedMessages.length, 4);
  assert.equal(media.size, 5);
  assert.ok(failedRefreshes > 0);
  const clip = attempts[0];
  assert.equal(clip.familyId, familyB);
  for (const kind of ['photo', 'audio', 'video']) {
    const path = clip[kind + 'Path'];
    assert.ok(path.startsWith(`${familyB}/${userId}/${kind}-${clip.requestId}.`));
    assert.ok(media.get(path).contentType.startsWith((kind === 'photo' ? 'image' : kind) + '/'));
  }
  console.log('Retried a lost acknowledgement with identical metadata and no duplicate storage objects.');

  // Play the exact uploaded bytes in a separate browser profile with a different session.
  const recipientId = '20000000-0000-4000-8000-000000000002';
  const recipientToken = `${encode({ alg:'HS256', typ:'JWT' })}.${encode({ sub: recipientId, exp: expiresAt })}.fixture`;
  const recipient = await browser.newContext({
    serviceWorkers: 'block', locale: 'en-US', viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: 'legacychain-onboarding', value: '1' },
      { name: `sb-${authUrl.hostname.split('.')[0]}-auth-token`, value: JSON.stringify({
        ...session, access_token: recipientToken, refresh_token: 'recipient-refresh',
        user: { ...session.user, id: recipientId, email: 'recipient@example.invalid' },
      }) },
    ] }] },
  });
  const received = [];
  await recipient.routeWebSocket('**/*', socket => socket.close());
  await recipient.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.fulfill({ status: 204 });
    if (url.pathname.startsWith('/qa-media/')) return route.fulfill(media.get(url.pathname.slice('/qa-media/'.length)));
    if (url.pathname === '/api/families') return route.fulfill({ json: { families: [families[1]] } });
    if (url.pathname === '/api/family-messages') {
      received.push([req.headers().authorization, url.searchParams.get('familyId'), req.method()]);
      return route.fulfill({ json: { messages: [{
        id: clip.requestId, authorId: userId, a: 'Fixture User', text: clip.message, type: 'standard',
        e: clip.emotion, y: new Date().getFullYear(), canEdit: false,
        photo: origin + '/qa-media/' + clip.photoPath,
        audioUrl: origin + '/qa-media/' + clip.audioPath, videoUrl: origin + '/qa-media/' + clip.videoPath,
      }] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [] } });
    if (req.method() !== 'GET' || req.headers().authorization) return route.abort();
    return route.continue();
  });
  const mobile = await recipient.newPage();
  mobile.on('pageerror', error => errors.push(error.message));
  mobile.setDefaultTimeout(remote ? 30000 : 10000);
  await mobile.goto(origin);
  await mobile.getByRole('button', { name: /^Heritage / }).click();
  await mobile.getByRole('button', { name: 'Menu', exact: true }).click();
  await mobile.locator('div[aria-hidden="false"]').getByRole('button', { name: /Family Legacy/ }).click();
  await mobile.getByText(offlineMessage, { exact: true }).first().waitFor();
  await mobile.waitForFunction(() => document.querySelector('img[src*="/qa-media/"]')?.naturalWidth > 0);
  await mobile.getByRole('button', { name: 'Play', exact: true }).first().click();
  await mobile.waitForFunction(() => document.querySelector('audio[src*="/qa-media/"]')?.currentTime > 0.1);
  await mobile.locator('button video').first().click();
  await mobile.waitForFunction(() => {
    const video = document.querySelector('dialog[open] video, [role="dialog"] video');
    return video?.videoWidth > 0 && video.currentTime > 0.1;
  });
  assert.ok(received.length);
  for (const request of received) assert.deepEqual(request, [`Bearer ${recipientToken}`, familyB, 'GET']);
  console.log('Separate mobile recipient loaded the photo and played the original audio and video.');
  await mobile.reload();
  await mobile.getByRole('button', { name: 'Menu', exact: true }).waitFor();
  assert.equal(await mobile.getByRole('button', { name: /^Heritage / }).count(), 0);
  await recipient.close();
  const other = await context.newPage();
  await other.goto(origin);
  await other.getByRole('button', { name: 'Menu', exact: true }).waitFor();
  await context.setOffline(true);
  await queue.waitFor();
  await editor.fill('Must stay local');
  await queue.click();
  await cancel.waitFor();
  await other.getByRole('button', { name: 'Menu', exact: true }).click();
  await other.getByRole('button', {name:'Sign out'}).click();
  for (const tab of [other, page]) {
    await tab.getByRole('button', {name:'Try the demo without an account', exact:true}).waitFor({timeout:7000});
  }
  await context.setOffline(false);
  await page.waitForTimeout(900);
  assert.equal(uploadedMessages.length, 4);
  console.log('Offline logout cleared both tabs and prevented delivery.');
  assert.deepEqual(errors, []);
  console.log('Family isolation passed: local guest tree, pending invite after mocked OAuth, and read-only family switch.');
} finally {
  releaseBeta();
  await browser?.close();
  await server?.close();
}
