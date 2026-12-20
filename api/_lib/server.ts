import { createClient } from '@supabase/supabase-js';
import Stripe from 'stripe';
import type { ApiRequest } from './http.js';

let stripeClient: Stripe | undefined;
export function getStripe() {
  const key = requireEnv('STRIPE_SECRET_KEY');
  const live = stripeLiveMode();
  if (live !== (process.env.VERCEL_ENV === 'production' || (!process.env.VERCEL_ENV && process.env.STRIPE_MODE === 'live'))) {
    throw new Error('Stripe environment mismatch');
  }
  if (!live && !['localhost', '127.0.0.1'].includes(new URL(requireEnv('SUPABASE_URL')).hostname)
      && process.env.STRIPE_TEST_SUPABASE_URL !== process.env.SUPABASE_URL) {
    throw new Error('An isolated test database is required');
  }
  return stripeClient ??= new Stripe(key);
}

export function stripeLiveMode() {
  const key = requireEnv('STRIPE_SECRET_KEY');
  if (!/^[sr]k_(live|test)_/.test(key)) throw new Error('Invalid Stripe configuration');
  return key.startsWith('sk_live_') || key.startsWith('rk_live_');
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
  if (session.livemode !== stripeLiveMode() || !buyer || session.metadata?.product_code !== lifetimeProduct ||
      session.mode !== 'payment' || session.client_reference_id !== buyer) return null;
  return buyer;
}

async function recordPurchase(session: Stripe.Checkout.Session, buyer: string,
  status: 'active' | 'refunded' | 'revoked', won = false): Promise<boolean> {
  const { data, error } = await getAdminSupabase().rpc('record_premium_purchase', {
    p_user: buyer, p_status: status, p_session: session.id, p_won: won,
    p_customer: typeof session.customer === 'string' ? session.customer : session.customer?.id ?? null,
    p_purchased: new Date(session.created * 1000).toISOString(),
  });
  if (error) throw error;
  return data === true;
}

export async function grantLifetimePremium(session: Stripe.Checkout.Session, checkDispute = false, webhook = false) {
  const buyer = lifetimeBuyer(session);
  const intentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  if (!buyer || !intentId || session.status !== 'complete' || session.payment_status !== 'paid') return false;

  const intent = await getStripe().paymentIntents.retrieve(intentId, { expand: ['latest_charge'] });
  const charge = intent.latest_charge;
  // Older sessions had no pricing version. Never offer the legacy price on new checkouts.
  const legacy = !session.metadata?.pricing_version && session.currency === 'usd' && session.amount_subtotal === 1000;
  if ((!legacy && (session.currency !== 'eur' || session.amount_subtotal !== 999)) ||
      !session.amount_total || session.amount_total !== intent.amount_received || intent.currency !== session.currency ||
      intent.livemode !== session.livemode || intent.metadata.product_code !== lifetimeProduct || intent.metadata.user_id !== buyer ||
      intent.status !== 'succeeded' || !charge || typeof charge === 'string' || !charge.paid || !charge.captured) {
    // Fail delivery for a paid LegacyChain order that cannot be reconciled.
    if (webhook) throw new Error('Paid Premium order requires reconciliation');
    return false;
  }
  if (charge.refunded || charge.amount_refunded > 0) return recordPurchase(session, buyer, 'refunded');
  if (charge.disputed || checkDispute) {
    const disputes = await getStripe().disputes.list({ charge: charge.id, limit: 100 });
    const won = !disputes.has_more && disputes.data.length > 0 && disputes.data.every(d => d.status === 'won');
    return recordPurchase(session, buyer, won ? 'active' : 'revoked', won);
  }
  return recordPurchase(session, buyer, 'active');
}

export async function reconcileLifetimePremium(intentId: string, status: 'refunded' | 'dispute') {
  const { data: [session] } = await getStripe().checkout.sessions.list({ payment_intent: intentId, limit: 1 });
  if (!session) return;
  const buyer = lifetimeBuyer(session);
  if (!buyer) return;
  if (status === 'dispute') {
    await grantLifetimePremium(session, true, true);
  } else {
    await recordPurchase(session, buyer, status);
  }
}

export async function releaseCheckout(sessionId: string) {
  const { error } = await getAdminSupabase().from('premium_checkouts').delete().eq('session_id', sessionId);
  if (error) throw error;
}

export function getAppOrigin() {
  const url = new URL(requireEnv('APP_URL'));
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))) {
    throw new Error('Invalid APP_URL');
  }
  return url.origin;
}
