// Stripe webhook for the consultation hold and the consultation fee.
// Signature only (STRIPE_WEBHOOK_SECRET). No Clerk session.
// Refuses livemode events and any STRIPE_MODE other than test.
// State changes are idempotent by Stripe event id.

const { inspectStripeEnv } = require('./service-modes.cjs');
const { createMemoryEventStore } = require('./event-store.cjs');
const {
  SANDBOX_DEAL_ID,
  isSandboxDeal,
  getDeal,
  publicDeal,
  writeDeal,
} = require('./payment-state.cjs');
const { CONSULT_FEE_CENTS, HOLD_AMOUNT_CENTS } = require('./payment-config.cjs');

const HANDLED = new Set([
  'payment_intent.amount_capturable_updated',
  'payment_intent.canceled',
  'payment_intent.succeeded',
  'charge.refunded',
]);

const eventStore = createMemoryEventStore();

function resetStripeWebhookState() {
  eventStore.reset();
}

function webhookSecret() {
  return (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
}

function stripeVerifier() {
  const Stripe = require('stripe');
  // Signature checks are local HMAC. This value is not a credential and
  // is never sent to Stripe.
  return new Stripe('sk_test_webhook_verifier_only', { maxNetworkRetries: 0, timeout: 1000 });
}

function rawBody(event) {
  if (!event) return '';
  if (event.isBase64Encoded) return Buffer.from(event.body || '', 'base64').toString('utf8');
  if (Buffer.isBuffer(event.body)) return event.body.toString('utf8');
  return event.body || '';
}

function headerOf(headers, name) {
  if (!headers) return '';
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return '';
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body),
  };
}

function logLivemodeRefusal(evt) {
  const id = evt && evt.id ? String(evt.id) : 'unknown';
  const type = evt && evt.type ? String(evt.type) : 'unknown';
  console.error(`stripe-webhook refused livemode event id=${id} type=${type}`);
}

function dealIdOf(object) {
  const metadata = object && object.metadata;
  const fromMeta = metadata && (metadata.dealId || metadata.deal_id);
  if (fromMeta) return String(fromMeta);
  return '';
}

function applyEvent(evt) {
  const type = evt.type;
  const object = (evt.data && evt.data.object) || {};
  const dealId = dealIdOf(object) || SANDBOX_DEAL_ID;
  if (!isSandboxDeal(dealId)) {
    return { ignored: 'not-sandbox-deal' };
  }
  const current = getDeal(dealId);
  if (!HANDLED.has(type)) return { ignored: type };

  if (type === 'payment_intent.amount_capturable_updated') {
    if (current.holdStatus === 'captured' || current.holdStatus === 'refunded' || current.holdStatus === 'released') {
      return { noop: true, deal: publicDeal(current) };
    }
    const deal = writeDeal(dealId, {
      holdStatus: 'authorized',
      qpoStatus: current.qpoStatus === 'open' ? 'booked' : current.qpoStatus,
      paymentIntentId: object.id || current.paymentIntentId,
      holdAmountCents: Number(object.amount) || HOLD_AMOUNT_CENTS,
      applyCount: current.applyCount + 1,
    });
    return { deal };
  }

  if (type === 'payment_intent.canceled') {
    if (current.holdStatus === 'refunded') return { noop: true, deal: publicDeal(current) };
    const resolution = object.metadata && object.metadata.resolution;
    const deal = writeDeal(dealId, {
      holdStatus: 'released',
      qpoStatus: resolution === 'expired' ? 'expired' : 'declined',
      paymentIntentId: object.id || current.paymentIntentId,
      applyCount: current.applyCount + 1,
    });
    return { deal };
  }

  if (type === 'payment_intent.succeeded') {
    const purpose = object.metadata && object.metadata.purpose;
    if (purpose === 'consultation-fee') {
      const deal = writeDeal(dealId, {
        consultFeeStatus: 'charged',
        consultFeePaymentIntentId: object.id || current.consultFeePaymentIntentId,
        consultFeeCents: Number(object.amount) || CONSULT_FEE_CENTS,
        applyCount: current.applyCount + 1,
      });
      return { deal };
    }
    const deal = writeDeal(dealId, {
      holdStatus: 'captured',
      qpoStatus: 'accepted',
      consultFeeStatus: 'charged',
      consultFeeCents: CONSULT_FEE_CENTS,
      paymentIntentId: object.id || current.paymentIntentId,
      applyCount: current.applyCount + 1,
    });
    return { deal };
  }

  if (type === 'charge.refunded') {
    const deal = writeDeal(dealId, {
      holdStatus: 'refunded',
      qpoStatus: 'refunded',
      consultFeeStatus: current.consultFeeStatus === 'charged' ? 'refunded' : current.consultFeeStatus,
      applyCount: current.applyCount + 1,
    });
    return { deal };
  }

  return { ignored: type };
}

async function handleStripeWebhook(event) {
  const secret = webhookSecret();
  if (!secret) return json(400, { error: 'webhook not configured', code: 'WEBHOOK_NOT_CONFIGURED' });

  const raw = rawBody(event);
  const signature = headerOf(event && event.headers, 'stripe-signature');
  if (!raw || !signature) return json(400, { error: 'bad signature', code: 'BAD_SIGNATURE' });

  let evt;
  try {
    evt = stripeVerifier().webhooks.constructEvent(raw, signature, secret);
  } catch (error) {
    console.error(`stripe-webhook bad signature (${error && error.type ? error.type : 'error'})`);
    return json(400, { error: 'bad signature', code: 'BAD_SIGNATURE' });
  }

  if (evt.livemode === true) {
    logLivemodeRefusal(evt);
    return json(400, { error: 'livemode refused', code: 'LIVEMODE_REFUSED' });
  }

  const decision = inspectStripeEnv();
  if (!decision.ok) {
    console.error(`stripe-webhook refused mode code=${decision.code}`);
    return json(400, { error: decision.error, code: decision.code });
  }

  if (!evt.id) return json(400, { error: 'missing event id', code: 'MISSING_EVENT_ID' });
  if (eventStore.seen(evt.id)) {
    return json(200, { received: true, duplicate: true, deal: publicDeal(getDeal(dealIdOf(evt.data && evt.data.object) || SANDBOX_DEAL_ID)) });
  }

  const applied = applyEvent(evt);
  eventStore.record(evt.id, { type: evt.type });
  return json(200, { received: true, duplicate: false, ...applied, deal: applied.deal || publicDeal(getDeal(SANDBOX_DEAL_ID)) });
}

function webhookConfigured() {
  return Boolean(webhookSecret());
}

module.exports = {
  handleStripeWebhook,
  resetStripeWebhookState,
  webhookConfigured,
  eventStore,
};
