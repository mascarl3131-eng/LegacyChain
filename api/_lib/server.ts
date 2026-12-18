import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import type { ApiRequest } from './http.js';

let stripeClient: Stripe | undefined;
export function getStripe() {
  return stripeClient ??= new Stripe(requireEnv('STRIPE_SECRET_KEY'));
}

export function requireEnv(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server environment variable: ${name}`);
  return value;
}

export function getBearerToken(req: ApiRequest) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) return header.slice('Bearer '.length);

  const bodyToken = req.body?.accessToken;
  return typeof bodyToken === 'string' && bodyToken.length > 20 ? bodyToken : null;
}

export async function getAuthenticatedUser(req: ApiRequest) {
  const token = getBearerToken(req);
  if (!token) return null;

  const supabase = createClient(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_ANON_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { data, error } = await supabase.auth.getUser(token);
  if (error) return null;
  return data.user;
}

export function getAdminSupabase() {
  return createClient(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export const lifetimeProduct = 'legacychain_lifetime';

function lifetimeBuyer(session: Stripe.Checkout.Session) {
  const buyer = session.metadata?.user_id;
  if (!buyer || session.metadata?.product_code !== lifetimeProduct ||
      session.mode !== 'payment' || session.client_reference_id !== buyer) return null;
  return buyer;
}

function entitlement(session: Stripe.Checkout.Session, userId: string, status: 'active' | 'refunded' | 'revoked') {
  return {
    user_id: userId,
    status,
    product_code: lifetimeProduct,
    stripe_customer_id: typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null,
    stripe_checkout_session_id: session.id,
    purchased_at: new Date(session.created * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  };
}

export async function grantLifetimePremium(session: Stripe.Checkout.Session) {
  const buyer = lifetimeBuyer(session);
  const intentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (!buyer || !intentId || session.status !== 'complete' || session.payment_status !== 'paid') return false;

  // The session stays paid after refunds. Check the current charge even for signed webhook retries.
  const intent = await getStripe().paymentIntents.retrieve(intentId, { expand: ['latest_charge'] });
  const charge = intent.latest_charge;
  if (intent.metadata.product_code !== lifetimeProduct || intent.metadata.user_id !== buyer ||
      intent.status !== 'succeeded' || !charge || typeof charge === 'string' || !charge.paid || !charge.captured) {
    return false;
  }
  if (charge.refunded || charge.amount_refunded > 0 || charge.disputed) {
    await revokeSession(session, buyer, charge.disputed ? 'revoked' : 'refunded');
    return false;
  }

  const table = getAdminSupabase().from('premium_entitlements');
  const row = entitlement(session, buyer, 'active');
  // Insert once. Duplicate events must never overwrite a refund or a newer purchase.
  const inserted = await table.upsert(row, { onConflict: 'user_id', ignoreDuplicates: true }).select('status');
  if (inserted.error) throw inserted.error;
  if (inserted.data.length) return true;

  const current = await table.select('status,stripe_checkout_session_id').eq('user_id', buyer).single();
  if (current.error) throw current.error;
  if (current.data.stripe_checkout_session_id === session.id) return current.data.status === 'active';

  const replaced = await table.update(row).eq('user_id', buyer)
    .eq('product_code', lifetimeProduct).lt('purchased_at', row.purchased_at).select('status');
  if (replaced.error) throw replaced.error;
  return replaced.data.length > 0;
}

export async function revokeLifetimePremium(intentId: string, status: 'refunded' | 'revoked') {
  const { data: [session] } = await getStripe().checkout.sessions.list({ payment_intent: intentId, limit: 1 });
  if (!session) return;
  const buyer = lifetimeBuyer(session);
  if (!buyer) return;
  await revokeSession(session, buyer, status);
}

async function revokeSession(session: Stripe.Checkout.Session, buyer: string, status: 'refunded' | 'revoked') {
  const table = getAdminSupabase().from('premium_entitlements');
  // A refund can arrive before delivery of the checkout event.
  const row = entitlement(session, buyer, status);
  const inserted = await table.upsert(row, { onConflict: 'user_id', ignoreDuplicates: true });
  if (inserted.error) throw inserted.error;
  const { error } = await table.update({ status, updated_at: row.updated_at })
    .eq('user_id', buyer).eq('product_code', lifetimeProduct).eq('stripe_checkout_session_id', session.id);
  if (error) throw error;
}

export function getAppOrigin() {
  const url = new URL(requireEnv('APP_URL'));
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('Invalid APP_URL');
  }
  return url.origin;
}
