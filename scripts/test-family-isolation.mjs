import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const port = 4187;
const origin = `http://127.0.0.1:${port}`;
const familyA = '10000000-0000-4000-8000-000000000001';
const familyB = '10000000-0000-4000-8000-000000000002';
const userId = '20000000-0000-4000-8000-000000000001';
const invite = 'qa-invite-token';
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
let recordedVideo;
let failedRefreshes = 0;
const treeReads = [];
const inviteRequests = [];
let releaseBeta;
const betaGate = new Promise(resolve => { releaseBeta = resolve; });

const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  const context = await browser.newContext({
    serviceWorkers: 'block', locale: 'en-US', viewport: { width: 1100, height: 900 },
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: 'legacychain-onboarding', value: '1' },
      { name: guestTreeKey, value: JSON.stringify(guestTree) },
    ] }] },
  });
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
        if (request.method() === 'POST' && url.pathname.includes('/video-')) {
          const upload = new Response(request.postDataBuffer(), { headers: request.headers() });
          const file = (await upload.formData()).get('');
          recordedVideo = { path: url.pathname, data: Buffer.from(await file.arrayBuffer()), type: file.type };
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
        uploadedMessages.push(request.postDataJSON());
        return route.fulfill({status:201,json:{id:'sample'}});
      }
      if (uploadedMessages.length) {
        failedRefreshes++;
        return route.fulfill({status:503,json:{error:'Fixture read failure'}});
      }
    }
    if (url.pathname === '/api/family-tree') {
      if (request.method() !== 'GET') {
        treeWrites.push({ method: request.method(), body: request.postData() });
        return route.fulfill({ json: { error: 'Unexpected tree write in read-only scenario' }, status: 400 });
      }
      const id = url.searchParams.get('familyId');
      treeReads.push(id);
      if (id === familyB) await betaGate;
      return route.fulfill({ json: trees.get(id) ?? { nodes: [], links: [] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [] } });
    return route.continue();
  });

  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const drawer = page.locator('div[aria-hidden="false"]');
  const picker = page.getByRole('button', { name: /^Heritage / });
  const content = page.locator('.app-scroll-region');
  const openTree = async () => {
    await menu.click();
    await drawer.getByRole('button', { name: 'Family Tree' }).click();
  };

  await page.goto(origin);
  await page.getByRole('button', { name: 'Continue without an account', exact: true }).click();
  await picker.click();
  await openTree();
  await content.getByText('GuestLocal', { exact: true }).waitFor();
  assert.deepEqual(treeReads, []);
  assert.deepEqual(treeWrites, []);

  await page.goto(`${origin}/?familyInvite=${invite}&joinSource=whatsapp`);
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
  await page.getByText('WhatsApp invitation accepted. Welcome to the family space.', { exact: true }).waitFor();
  assert.equal(await page.evaluate(key => sessionStorage.getItem(key), pendingInviteKey), null);
  assert.deepEqual(inviteRequests, [{ data: { action: 'accept', token: invite }, authorization: `Bearer ${accessToken}` }]);
  await menu.waitFor();
  assert.equal(await picker.count(), 0);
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
  assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), guestTreeKey), guestTree);
  await page.keyboard.press('Escape');
  await menu.click();
  await drawer.getByRole('button', { name: /Family Legacy/ }).click();
  await content.locator('textarea').first().fill('A summer memory');
  await content.locator('input[type=file][accept="image/*"]').setInputFiles('public/legacychain-icon-192.png');
  await content.getByRole('button', { name: /SEAL THIS MESSAGE/ }).click();
  await page.waitForFunction(() => document.querySelector('.app-scroll-region textarea')?.value === '');
  assert.equal(uploadedMessages.length, 1);
  assert.ok(uploadedMessages[0].photoPath.startsWith(`${familyB}/${userId}/`));
  assert.ok(failedRefreshes > 0);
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
  const clip = uploadedMessages[1];
  assert.ok(recordedVideo.path.endsWith('/' + clip.videoPath));
  assert.match(recordedVideo.type, /^video\//);
  const received = [];
  await recipient.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== origin) return route.fulfill({ status: 204 });
    if (url.pathname === '/qa-media') return route.fulfill({ body: recordedVideo.data, contentType: recordedVideo.type });
    if (url.pathname === '/api/families') return route.fulfill({ json: { families: [families[1]] } });
    if (url.pathname === '/api/family-messages') {
      received.push([req.headers().authorization, url.searchParams.get('familyId'), req.method()]);
      return route.fulfill({ json: { messages: [{
        id: 'video', authorId: userId, a: 'Fixture User', text: clip.message, type: 'standard',
        e: clip.emotion, y: new Date().getFullYear(), canEdit: false, videoUrl: origin + '/qa-media',
      }] } });
    }
    if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { messages: [] } });
    return route.continue();
  });
  const mobile = await recipient.newPage();
  mobile.on('pageerror', error => errors.push(error.message));
  mobile.setDefaultTimeout(10000);
  await mobile.goto(origin);
  await mobile.getByRole('button', { name: /^Heritage / }).click();
  await mobile.getByRole('button', { name: 'Menu', exact: true }).click();
  await mobile.locator('div[aria-hidden="false"]').getByRole('button', { name: /Family Legacy/ }).click();
  await mobile.getByText('Video memory', { exact: true }).first().waitFor();
  await mobile.locator('button video').first().click();
  await mobile.waitForFunction(() => {
    const video = document.querySelector('[role="dialog"] video');
    return video?.videoWidth > 0 && video.currentTime > 0.1;
  });
  assert.ok(received.length);
  for (const request of received) assert.deepEqual(request, [`Bearer ${recipientToken}`, familyB, 'GET']);
  console.log('Mobile recipient played the original clip through a separate simulated family session.');
  await mobile.reload();
  await mobile.getByRole('button', { name: 'Menu', exact: true }).waitFor();
  assert.equal(await mobile.getByRole('button', { name: /^Heritage / }).count(), 0);
  await recipient.close();
  assert.deepEqual(errors, []);
  console.log('Family isolation passed: local guest tree, pending invite after mocked OAuth, and read-only family switch.');
} finally {
  releaseBeta();
  await browser?.close();
  await server.close();
}
