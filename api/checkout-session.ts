import { getAdminSupabase, getAppOrigin, getAuthenticatedUser, grantLifetimePremium, lifetimeProduct, getStripe, releaseCheckout } from './_lib/server.js';
import type { ApiRequest, ApiResponse } from './_lib/http.js';

function getCheckoutAction(req: ApiRequest) {
  const url = new URL(req.url || '', 'http://localhost');
  if (url.searchParams.get('action') === 'verify') return 'verify';
  if (url.pathname.endsWith('/verify-checkout-session')) return 'verify';
  return 'create';
}

async function createCheckoutSession(req: ApiRequest, res: ApiResponse) {
  const user = await getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });

  const origin = getAppOrigin();
  const amount = Number(process.env.PREMIUM_PRICE_CENTS ?? 999);
  const currency = (process.env.PREMIUM_CURRENCY ?? 'eur').trim().toLowerCase();
  if (amount !== 999 || currency !== 'eur') {
    return res.status(503).json({ error: 'Premium checkout price does not match the advertised price' });
  }
  const admin = getAdminSupabase();
  // One persistent attempt per buyer. A crash before saving the Stripe ID
  // retries the same idempotency key, even across clock boundaries.
  const reservations = admin.from('premium_checkouts');
  const reserved = await reservations.upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true });
  if (reserved.error) throw reserved.error;
  const { data: slot, error: slotError } = await reservations.select('attempt,session_id')
    .eq('user_id', user.id).maybeSingle();
  if (slotError) throw slotError;
  const { data, error } = await admin.from('premium_entitlements')
    .select('status,updated_at').eq('user_id', user.id).eq('product_code', lifetimeProduct).maybeSingle();
  if (error) throw error;
  if (data?.status === 'active') return res.status(409).json({ premium: true });
  if (!slot) return res.status(409).json({ error: 'Checkout changed. Please retry.' });

  const stripe = getStripe();
  if (slot.session_id) {
    const current = await stripe.checkout.sessions.retrieve(slot.session_id);
    if (current.client_reference_id !== user.id) throw new Error('Checkout owner mismatch');
    if (current.status === 'open' && current.url) return res.status(200).json({ url: current.url });
    if (current.status === 'expired') {
      await releaseCheckout(current.id);
      return res.status(409).json({ error: 'Checkout expired. Please retry.' });
    }
    if (await grantLifetimePremium(current)) return res.status(409).json({ premium: true });
    return res.status(409).json({ error: 'Payment pending. Please wait before retrying.' });
  }

  const metadata = { user_id: user.id, product_code: lifetimeProduct, pricing_version: 'eur_999' };
  const idempotencyKey = 'legacychain:' + slot.attempt;
  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    adaptive_pricing: { enabled: false },
    client_reference_id: user.id,
    customer_email: user.email,
    line_items: [{
      quantity: 1,
      price_data: {
        currency,
        unit_amount: amount,
        product_data: {
          name: 'LegacyChain Premium - Lifetime',
          description: 'Lifetime access to LegacyChain Premium features.',
        },
      },
    }],
    metadata,
    payment_intent_data: { metadata },
    allow_promotion_codes: false,
    billing_address_collection: 'auto',
    success_url: `${origin}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/?checkout=cancelled`,
  }, { idempotencyKey });

  const saved = await reservations.update({ session_id: session.id })
    .eq('user_id', user.id).eq('attempt', slot.attempt).select('session_id');
  if (saved.error) throw saved.error;
  if (!saved.data.length || !session.url) return res.status(409).json({ error: 'Checkout changed. Please retry.' });
  return res.status(200).json({ url: session.url });
}

async function verifyCheckoutSession(req: ApiRequest, res: ApiResponse) {
  const user = await getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });

  const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : '';
  if (!/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) return res.status(400).json({ error: 'Invalid session' });

  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  if (session.metadata?.user_id !== user.id) {
    return res.status(403).json({ error: 'Checkout session does not belong to this user' });
  }
  if (session.status === 'complete' && session.payment_status === 'unpaid' &&
      session.metadata.product_code === lifetimeProduct && session.client_reference_id === user.id) {
    return res.status(202).json({ pending: true });
  }
  if (!await grantLifetimePremium(session)) {
    return res.status(402).json({ error: 'No valid paid Premium purchase for this session' });
  }
  return res.status(200).json({ premium: true });
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    if (getCheckoutAction(req) === 'verify') {
      return await verifyCheckoutSession(req, res);
    }
    return await createCheckoutSession(req, res);
  } catch (error) {
    console.error('checkout-session:', error instanceof Error ? error.name : 'Request failed');
    return res.status(500).json({ error: 'Unable to process checkout session' });
  }
}
