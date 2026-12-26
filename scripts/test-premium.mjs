import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Readable } from 'node:stream';

// Run with Node 22.18+ via node scripts/test-premium.mjs. Never load .env.
registerHooks({
  resolve(specifier, context, next) {
    specifier = specifier.replace('/_lib/server.js','/_lib/server.ts').replace('/_lib/family-mural.js','/_lib/family-mural.ts').replace('./server.js','./server.ts');
    return next(specifier, context);
  },
});
Object.assign(process.env, {
  STRIPE_SECRET_KEY: 'sk_test_offline', STRIPE_WEBHOOK_SECRET: 'whsec_offline',
  SUPABASE_URL: 'https://supabase.invalid', SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service', APP_URL: 'https://legacychain.invalid',
});
process.env.STRIPE_TEST_SUPABASE_URL = process.env.SUPABASE_URL;
process.env.VERCEL_ENV = 'preview';
delete process.env.PREMIUM_CURRENCY;
delete process.env.PREMIUM_PRICE_CENTS;

let row, slot;
const purchases = new Map();
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.hostname, 'supabase.invalid');
  if (url.pathname === '/auth/v1/user') return Response.json({ id: 'buyer', email: 'test@example.invalid' });
  if (url.pathname === '/rest/v1/family_members') {
    assert.equal(url.searchParams.get('user_id'), 'eq.buyer');
    return Response.json(url.searchParams.get('family_id') === 'eq.mine' ? [{ role: 'owner' }] : []);
  }
  if (url.pathname === '/rest/v1/family_books') {
    assert.equal(row?.status, 'active');
    if (options.method === 'GET') return Response.json([]);
    return Response.json(JSON.parse(options.body));
  }
  if (url.pathname === '/rest/v1/premium_checkouts') {
    if (options.method === 'POST') slot ??= { attempt: 'stable' };
    if (options.method === 'PATCH') Object.assign(slot, JSON.parse(options.body));
    if (options.method === 'DELETE') slot = undefined;
    return Response.json(slot ? [slot] : []);
  }
  if (url.pathname === '/rest/v1/rpc/record_premium_purchase') {
    const p = JSON.parse(options.body);
    if (!row) purchases.clear();
    const previous = purchases.get(p.p_session);
    const status = previous?.status === 'refunded' ? 'refunded'
      : previous?.status === 'revoked' && !p.p_won && p.p_status === 'active' ? 'revoked' : p.p_status;
    purchases.set(p.p_session, { status, stripe_checkout_session_id: p.p_session, user_id:p.p_user,
      product_code:'legacychain_lifetime', purchased_at:p.p_purchased });
    const rank = { active: 2, revoked: 1, refunded: 0 };
    row = [...purchases.values()].sort((a,b) => rank[b.status] - rank[a.status] || b.purchased_at.localeCompare(a.purchased_at))[0];
    if (slot?.session_id === p.p_session) slot = undefined;
    return Response.json(status === 'active');
  }
  assert.equal(url.pathname, '/rest/v1/premium_entitlements');
  if (url.searchParams.get('select') === 'status' && options.method === 'GET') {
    assert.equal(url.searchParams.get('user_id'), 'eq.buyer');
    assert.equal(url.searchParams.get('product_code'), 'eq.legacychain_lifetime');
    return Response.json(row ? [row] : []);
  }
  assert.equal(options.method, 'GET');
  return Response.json(row ? [row] : []);
};
delete process.env.STRIPE_SECRET_KEY;
const { getStripe } = await import('../api/_lib/server.ts');
assert.throws(getStripe, /STRIPE_SECRET_KEY/);
process.env.STRIPE_SECRET_KEY = 'sk_test_offline';
process.env.VERCEL_ENV = 'production';
assert.throws(getStripe, /environment mismatch/);
process.env.VERCEL_ENV = 'preview';
delete process.env.STRIPE_TEST_SUPABASE_URL;
assert.throws(getStripe, /isolated test database/);
process.env.STRIPE_TEST_SUPABASE_URL = process.env.SUPABASE_URL;
const stripe = getStripe();
const { default: checkout } = await import('../api/checkout-session.ts');
const { default: webhook } = await import('../api/stripe-webhook.ts');
const metadata = { user_id: 'buyer', product_code: 'legacychain_lifetime' };
const session = {
  id: 'cs_old', mode: 'payment', client_reference_id: 'buyer', metadata, created: 1000,
  status: 'complete', payment_status: 'paid', payment_intent: 'pi_old', livemode: false, amount_subtotal: 999, amount_total: 999, currency: 'eur',
};
const charge = { paid: true, captured: true, disputed: false, refunded: false, amount_refunded: 0 };
const intent = { livemode: false, currency: 'eur', amount_received: 999, metadata, status: 'succeeded', latest_charge: charge };
let created;
const attempts = [];
stripe.checkout.sessions.create = async (options, config) => { attempts.push(config.idempotencyKey); created = options; return { id: 'cs_pending', url: 'https://checkout.invalid' }; };
stripe.checkout.sessions.retrieve = async id => id === 'cs_pending' ? { ...session, status:'open', url:'https://checkout.invalid' } : session;
stripe.checkout.sessions.list = async ({ payment_intent }) => ({ data: payment_intent === 'pi_old' ? [session] : [] });
stripe.paymentIntents.retrieve = async () => intent;
stripe.disputes.list = async () => ({ data: [{status: 'needs_response'}], has_more: false });

function response() {
  return { status(code) { this.code = code; return this; }, json() { return this.code; }, send() { return this.code; } };
}
const request = { method: 'POST', headers: { authorization: 'Bearer offline' }, body: { sessionId: session.id } };
const verify = () => checkout({ ...request, url: '/?action=verify' }, response());
async function event(type, object, expected = 200, livemode = false, secret = 'whsec_offline') {
  const payload = JSON.stringify({ type, livemode, data: { object } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  const req = Object.assign(Readable.from([payload]), { method: 'POST', headers: { 'stripe-signature': signature } });
  assert.equal(await webhook(req, response()), expected);
}

const { default: familyBooks } = await import('../api/family-books.ts');
async function checkBookAccess(expected, familyId = 'mine') {
  for (const method of ['GET', 'PUT']) {
    const req = { ...request, method, url: '/api/family-books?familyId=' + familyId, body: { familyId, data:{}, expectedUpdatedAt:null } };
    const res = { ...response(), setHeader() {} };
    assert.equal(await familyBooks(req, res), expected, method + ' book ' + familyId);
  }
}
await checkBookAccess(403);
assert.equal(await checkout(request, response()), 200);
assert.equal(await checkout(request, response()), 200);
assert.ok(attempts[0]);
assert.equal(attempts.length, 1);
await event('checkout.session.async_payment_failed', { id: 'cs_pending' });
assert.equal(slot, undefined);
await event('checkout.session.completed', session, 400, true);
await event('checkout.session.completed', session, 400, false, 'wrong');
assert.equal(row, undefined);
session.amount_subtotal = 1;
assert.equal(await verify(), 402);
session.amount_subtotal = 999;
assert.equal(created.line_items[0].price_data.unit_amount, 999);
assert.equal(created.line_items[0].price_data.currency, 'eur');
assert.deepEqual(created.payment_intent_data.metadata, {...metadata, pricing_version:'eur_999'});
process.env.PREMIUM_CURRENCY = 'usd';
assert.equal(await checkout(request, response()), 503);
process.env.PREMIUM_CURRENCY = 'EUR';
process.env.PREMIUM_PRICE_CENTS = '1000';
assert.equal(await checkout(request, response()), 503);
session.metadata = { ...metadata, user_id: 'other' };
assert.equal(await verify(), 403);
await event('checkout.session.completed', { ...session, metadata: { ...metadata, product_code: 'other' } });
assert.equal(row, undefined);
session.metadata = metadata;
intent.metadata = { ...metadata, product_code: 'other' };
assert.equal(await verify(), 402);
intent.metadata = metadata;
session.payment_status = 'unpaid';
assert.equal(await verify(), 202);
await event('checkout.session.completed', session);
assert.equal(row, undefined);
session.payment_status = 'paid';
for (const field of ['disputed', 'refunded', 'amount_refunded']) {
  assert.equal(await verify(), 200);
  const original = charge[field];
  charge[field] = field === 'amount_refunded' ? 1 : true;
  assert.equal(await verify(), 402);
  assert.equal(row.status, field === 'disputed' ? 'revoked' : 'refunded');
  await checkBookAccess(403);
  charge[field] = original;
  row = undefined;
}
await event('refund.updated', { status: 'succeeded', payment_intent: 'pi_old' });
assert.equal(await verify(), 402);
row = undefined;
assert.equal(await verify(), 200);
await event('checkout.session.completed', session);
await event('refund.created', { status: 'failed', payment_intent: 'pi_old' });
assert.equal(row.status, 'active');
await checkBookAccess(200);
await checkBookAccess(403, 'other');
await event('charge.refunded', { payment_intent: 'pi_old' });
await checkBookAccess(403);
assert.equal(row.status, 'refunded');
assert.equal(await verify(), 402);
await event('checkout.session.completed', session);
assert.equal(row.status, 'refunded');
await event('checkout.session.async_payment_succeeded', { ...session, id: 'cs_new', created: 2000, payment_intent: 'pi_new' });
await event('charge.dispute.created', { payment_intent: 'pi_old' });
await event('checkout.session.completed', session);
assert.equal(row.stripe_checkout_session_id, 'cs_new');
assert.equal(row.status, 'active');
process.env.PREMIUM_PRICE_CENTS = '999';
assert.equal(await checkout(request, response()), 409);
row = undefined;
await event('checkout.session.completed', session);
assert.equal(row.status, 'active');
const another = { ...session, id:'cs_second', payment_intent:'pi_second', created:2000 };
await event('checkout.session.completed', another);
stripe.checkout.sessions.list = async () => ({ data:[another] });
await event('refund.updated', { payment_intent:'pi_second', status:'succeeded' });
assert.equal(row.stripe_checkout_session_id,session.id);
assert.equal(row.status,'active');
stripe.checkout.sessions.list = async () => ({ data:[session] });
await event('charge.dispute.created', { payment_intent:'pi_old' });
assert.equal(row.status,'revoked');
stripe.disputes.list = async () => ({ data: [{status: 'won'}], has_more:false });
await event('charge.dispute.closed', {payment_intent:'pi_old', status:'won'});
assert.equal(row.status,'active');
row=undefined;
intent.currency='usd';
intent.amount_received=1000;
const legacy = {...session, currency:'usd', amount_total:1000, amount_subtotal:1000};
await event('checkout.session.completed', {...legacy,metadata:created.metadata},500);
assert.equal(row,undefined);
await event('checkout.session.completed',legacy);
assert.equal(row.status,'active');
intent.currency='eur';
intent.amount_received=999;
console.log('Premium checkout, signatures, refunds, disputes, replay and repurchase passed offline.');

if (process.argv.includes('--browser')) {
  const { chromium } = await import('playwright');
  const { preview } = await import('vite');
  const origin = 'http://127.0.0.1:4193';
  const server = await preview({ preview: { host: '127.0.0.1', port: 4193, strictPort: true } });
  let browser;
  try {
    browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    const context = await browser.newContext({ serviceWorkers: 'block', locale: 'en-US' });
    const page = await context.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let checks = 0;
    let reads = 0;
    let bookReads = 0;
    let realtimeAvailable = true;
    let notifyRefund;
    // Simulate Supabase Realtime's Phoenix v2 join and filtered UPDATE, entirely offline.
    await context.routeWebSocket('**/*', socket => {
      socket.onMessage(message => {
        const [join, ref, topic, type, payload] = JSON.parse(message);
        if (type !== 'phx_join' || !realtimeAvailable) return;
        const changes = payload.config.postgres_changes.map((filter, i) => ({ ...filter, id: i + 1 }));
        const subscription = changes.find(change => change.schema === 'public' &&
          change.table === 'premium_entitlements' && change.filter === 'user_id=eq.buyer' &&
          ['*', 'UPDATE'].includes(change.event));
        if (!subscription) return;
        socket.send(JSON.stringify([join, ref, topic, 'phx_reply', {
          status: 'ok', response: { postgres_changes: changes },
        }]));
        notifyRefund = () => socket.send(JSON.stringify([join, null, topic, 'postgres_changes', {
          ids: [subscription.id],
          data: { schema: 'public', table: 'premium_entitlements', type: 'UPDATE', columns: [], record: row, old_record: {} },
        }]));
      });
    });
    row = undefined;
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) {
        if (url.pathname === '/rest/v1/premium_entitlements') {
          reads++;
          return route.fulfill({ json: row ? [row] : [] });
        }
        if (url.pathname === '/auth/v1/authorize') return route.fulfill({ contentType: 'text/html', body: 'fixture' });
        return route.fulfill({status:204});
      }
      if (url.pathname === '/api/verify-checkout-session') {
        checks++;
        const res = response();
        res.json = json => route.fulfill({status:res.code,json});
        return checkout({ ...request, url:url.pathname, body:route.request().postDataJSON() },res);
      }
      if (url.pathname === '/api/families') return route.fulfill({ json: { families: [{ family: { id: 'family', name: 'Test' } }] } });
      if (url.pathname === '/api/family-books') {
        bookReads++;
        assert.equal(route.request().method(), 'GET');
        assert.equal(url.searchParams.get('familyId'), 'family');
        return route.fulfill({ json: { books: [] } });
      }
      if (url.pathname.startsWith('/api/')) return route.fulfill({json:{messages:[]}});
      return route.continue();
    });
    await page.addInitScript(() => {
      localStorage.setItem('legacychain-onboarding','1');
      localStorage.setItem('legacychain-theme-confirmed','1');
    });
    await page.goto(origin);
    const [auth] = await Promise.all([
      page.waitForRequest(req => new URL(req.url()).pathname === '/auth/v1/authorize'),
      page.getByRole('button',{name:'Continue with Google',exact:true}).click(),
    ]);
    const key = 'sb-' + new URL(auth.url()).hostname.split('.')[0] + '-auth-token';
    const exp = Math.floor(Date.now()/1000) + 3600;
    const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
    const fixture = {
      access_token: encode({alg:'HS256',typ:'JWT'})+'.'+encode({sub:'buyer',exp})+'.fixture',
      refresh_token:'offline',expires_at:exp,token_type:'bearer',
      user:{id:'buyer',email:'test@example.invalid',aud:'authenticated',app_metadata:{},user_metadata:{full_name:'Test Buyer'}},
    };
    await context.addInitScript(({origin,key,fixture}) => {
      if (location.origin === origin) localStorage.setItem(key,JSON.stringify(fixture));
    }, {origin,key,fixture});
    const badge = page.locator('span[aria-label="Premium"]');
    const menu = page.getByRole('button',{name:'Menu',exact:true});
    const content = page.locator('.app-scroll-region');
    const fields = content.locator('textarea');
    const unlock = content.getByRole('button', { name: /UNLOCK PREMIUM/ });
    async function openBook() {
      await menu.click();
      await page.locator('div[aria-hidden="false"]').getByRole('button', { name: 'Book of Life' }).click();
      await content.getByText('BOOK OF LIFE', { exact: true }).waitFor();
    }
    async function assertLocked() {
      await unlock.waitFor();
      assert.equal(await badge.count(), 0);
      assert.equal(await fields.count(), 0);
    }
    await page.goto(origin+'/?checkout=cancelled');
    await menu.waitFor();
    await page.waitForURL(origin+'/');
    assert.equal(await badge.count(),0);
    assert.equal(checks,0);
    assert.ok(reads > 0);
    await openBook();
    await assertLocked();
    assert.equal(bookReads, 0);
    await unlock.click();
    const offer = page.locator('dialog[aria-labelledby="upgrade-title"]');
    await offer.waitFor();
    assert.equal(await offer.locator('bdi').textContent(),'€9.99');
    for (const doc of ['terms','refund']) {
      const link = offer.locator('a[href="/legal/'+doc+'.html"]');
      assert.equal(await link.getAttribute('target'),'_blank');
      assert.match(await link.getAttribute('rel'),/noopener/);
    }
    assert.equal(await offer.getByText('Priority support',{exact:true}).count(),0);
    await page.keyboard.press('Escape');
    await offer.waitFor({state:'hidden'});
    assert.equal(checks,0);
    console.log('Premium terms, price, refund link and keyboard dismissal passed.');
    session.payment_status = 'unpaid';
    await page.goto(origin+'/?checkout=success&session_id=cs_old');
    await page.getByText(/Payment processing/).first().waitFor();
    assert.equal(await badge.count(),0);
    assert.equal(row,undefined);
    session.payment_status = 'paid';
    await event('checkout.session.async_payment_succeeded', session);
    assert.equal(row.status,'active');
    await badge.waitFor();
    await page.waitForURL(origin+'/');
    assert.ok(checks >= 2);
    await page.clock.install();
    for (const realtime of [true, false]) {
      if (!realtime) {
        // Repeat the refund when Supabase Realtime cannot connect.
        realtimeAvailable = false;
        row = undefined;
        await event('checkout.session.completed', session);
      }
      notifyRefund = undefined;
      await page.reload();
      await badge.waitFor();
      await Promise.all([page.waitForResponse('**/api/family-books?*'), openBook()]);
      await fields.first().fill('A private memory');
      assert.equal(await unlock.count(), 0);
      // Freeze timers so the polling fallback cannot mask a broken realtime callback.
      await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now()) + 1000));
      assert.equal(Boolean(notifyRefund), realtime, 'Unexpected buyer subscription state');
      await event('charge.refunded', { payment_intent: 'pi_old' });
      assert.equal(row.status, 'refunded');
      if (realtime) notifyRefund();
      else await page.clock.fastForward(5000);
      await assertLocked();
      await page.clock.resume();
      console.log(`Book of Life locked after refund via ${realtime ? 'Realtime' : '5s polling'} without reload or focus.`);
    }
    const readsBeforeReload = bookReads;
    await page.reload();
    await openBook();
    await assertLocked();
    assert.equal(bookReads, readsBeforeReload);
    assert.deepEqual(errors,[]);
    console.log('Chromium offline: cancellation, free access blocked, pending, automatic activation, Premium book and refunds passed.');
  } finally {
    await browser?.close();
    await server.close();
  }
}
