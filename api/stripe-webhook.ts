import { grantLifetimePremium, requireEnv, revokeLifetimePremium, getStripe } from './_lib/server.js';
import type { ApiRequest, ApiResponse } from './_lib/http.js';

export const config = {
  api: { bodyParser: false },
};

async function readRawBody(req: ApiRequest) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') return res.status(405).end();

  try {
    const signature = req.headers['stripe-signature'];
    if (typeof signature !== 'string') return res.status(400).send('Missing Stripe signature');

    const event = getStripe().webhooks.constructEvent(
      await readRawBody(req),
      signature,
      requireEnv('STRIPE_WEBHOOK_SECRET'),
    );

    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      await grantLifetimePremium(event.data.object);
    }
    if (event.type === 'charge.refunded' || event.type === 'refund.created' ||
        event.type === 'refund.updated' || event.type === 'charge.dispute.created') {
      if ((event.type === 'refund.created' || event.type === 'refund.updated') &&
          event.data.object.status !== 'succeeded') return res.status(200).json({ received: true });

      const intent = event.data.object.payment_intent;
      let intentId = typeof intent === 'string' ? intent : intent?.id;
      if (!intentId && event.type === 'charge.dispute.created') {
        const charge = event.data.object.charge;
        const payment = (typeof charge === 'string' ? await getStripe().charges.retrieve(charge) : charge).payment_intent;
        intentId = typeof payment === 'string' ? payment : payment?.id;
      }
      if (intentId) await revokeLifetimePremium(intentId, event.type === 'charge.dispute.created' ? 'revoked' : 'refunded');
    }

    return res.status(200).json({ received: true });
  } catch (error) {
    console.error('stripe-webhook:', error);
    return res.status(400).send('Webhook error');
  }
}
