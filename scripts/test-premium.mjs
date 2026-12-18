import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Readable } from 'node:stream';

// Run with Node 22.18+ via node scripts/test-premium.mjs. Never load .env.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('/_lib/server.js')) specifier = specifier.replace(/js$/, 'ts');
    return next(specifier, context);
  },
});
Object.assign(process.env, {
  STRIPE_SECRET_KEY: 'sk_test_offline', STRIPE_WEBHOOK_SECRET: 'whsec_offline',
  SUPABASE_URL: 'https://supabase.invalid', SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service', APP_URL: 'https://legacychain.invalid',
});
delete process.env.PREMIUM_CURRENCY;
delete process.env.PREMIUM_PRICE_CENTS;

let row;
globalThis.fetch = async (input, options) => {
  const url = new URL(input);
  assert.equal(url.hostname, 'supabase.invalid');
  if (url.pathname === '/auth/v1/user') return Response.json({ id: 'buyer', email: 'test@example.invalid' });
  assert.equal(url.pathname, '/rest/v1/premium_entitlements');
  if (options.method === 'POST') {
    assert.match(new Headers(options.headers).get('prefer'), /ignore-duplicates/);
    if (row) return Response.json([]);
    row = JSON.parse(options.body);
    return Response.json([row]);
  }
  if (options.method === 'GET') return Response.json(row);
  assert.equal(options.method, 'PATCH');
  for (const [key, filter] of url.searchParams) {
    if (key === 'select') continue;
    if (filter.startsWith('lt.') ? row[key] >= filter.slice(3) : row[key] !== filter.slice(3)) {
      return Response.json([]);
    }
  }
  Object.assign(row, JSON.parse(options.body));
  return Response.json([row]);
};
delete process.env.STRIPE_SECRET_KEY;
const { getStripe } = await import('../api/_lib/server.ts');
assert.throws(getStripe, /STRIPE_SECRET_KEY/);
process.env.STRIPE_SECRET_KEY = 'sk_test_offline';
const stripe = getStripe();
const { default: checkout } = await import('../api/checkout-session.ts');
const { default: webhook } = await import('../api/stripe-webhook.ts');
const metadata = { user_id: 'buyer', product_code: 'legacychain_lifetime' };
const session = {
  id: 'cs_old', mode: 'payment', client_reference_id: 'buyer', metadata, created: 1000,
  status: 'complete', payment_status: 'paid', payment_intent: 'pi_old', amount_total: 1000, currency: 'usd',
};
const charge = { paid: true, captured: true, disputed: false, refunded: false, amount_refunded: 0 };
const intent = { metadata, status: 'succeeded', latest_charge: charge };
let created;
stripe.checkout.sessions.create = async options => { created = options; return { url: 'https://checkout.invalid' }; };
stripe.checkout.sessions.retrieve = async () => session;
stripe.checkout.sessions.list = async ({ payment_intent }) => ({ data: payment_intent === 'pi_old' ? [session] : [] });
stripe.paymentIntents.retrieve = async () => intent;

function response() {
  return { status(code) { this.code = code; return this; }, json() { return this.code; }, send() { return this.code; } };
}
const request = { method: 'POST', headers: { authorization: 'Bearer offline' }, body: { sessionId: session.id } };
const verify = () => checkout({ ...request, url: '/?action=verify' }, response());
async function event(type, object) {
  const payload = JSON.stringify({ type, data: { object } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_offline' });
  const req = Object.assign(Readable.from([payload]), { method: 'POST', headers: { 'stripe-signature': signature } });
  assert.equal(await webhook(req, response()), 200);
}

assert.equal(await checkout(request, response()), 200);
assert.equal(created.line_items[0].price_data.unit_amount, 999);
assert.equal(created.line_items[0].price_data.currency, 'eur');
assert.deepEqual(created.payment_intent_data.metadata, metadata);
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
await event('checkout.session.completed', session);
assert.equal(row, undefined);
session.payment_status = 'paid';
for (const field of ['disputed', 'refunded', 'amount_refunded']) {
  assert.equal(await verify(), 200);
  const original = charge[field];
  charge[field] = field === 'amount_refunded' ? 1 : true;
  assert.equal(await verify(), 402);
  assert.equal(row.status, field === 'disputed' ? 'revoked' : 'refunded');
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
await event('charge.refunded', { payment_intent: 'pi_old' });
assert.equal(row.status, 'refunded');
assert.equal(await verify(), 402);
await event('checkout.session.completed', session);
assert.equal(row.status, 'refunded');
await event('checkout.session.async_payment_succeeded', { ...session, id: 'cs_new', created: 2000, payment_intent: 'pi_new' });
await event('charge.dispute.created', { payment_intent: 'pi_old' });
await event('checkout.session.completed', session);
assert.equal(row.stripe_checkout_session_id, 'cs_new');
assert.equal(row.status, 'active');
console.log('Premium checkout, signatures, refunds, disputes, replay and repurchase passed offline.');
