const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const originalStripeSecret = process.env.STRIPE_SECRET_KEY || '';
const originalStripePublishable = process.env.STRIPE_PUBLISHABLE_KEY || '';
const skTestAvailable = originalStripeSecret.startsWith('sk_test_')
  && originalStripeSecret.length >= 30
  && originalStripePublishable.startsWith('pk_test_')
  && originalStripePublishable.length >= 30;

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
delete process.env.STRIPE_SECRET_KEY;
delete process.env.STRIPE_PUBLISHABLE_KEY;
delete process.env.DAILY_API_KEY;
delete process.env.DAILY_ALLOWED_DOMAINS;
delete process.env.HUBSPOT_SANDBOX_TOKEN;
delete process.env.DAILY_LIVE_ATTENDANCE;

const STRIPE_WEBHOOK_SECRET = 'whsec_zzqa_unit_test_secret';
const DAILY_WEBHOOK_SECRET = Buffer.from('zzqa-daily-unit-secret').toString('base64');
process.env.STRIPE_WEBHOOK_SECRET = STRIPE_WEBHOOK_SECRET;
process.env.DAILY_WEBHOOK_SECRET = DAILY_WEBHOOK_SECRET;

const { previewGuard } = require('./shim.cjs');
const { bookSandbox, resetSandboxBookings, SANDBOX_DEAL, SANDBOX_EMAIL } = require('./sandbox-booking.cjs');
const { getDeal, publicDeal, resetPaymentState } = require('./payment-state.cjs');
const { handleStripeWebhook, resetStripeWebhookState } = require('./stripe-webhook.cjs');
const { handleDailyWebhook, resetDailyWebhookState, signDaily } = require('./daily-webhook.cjs');
const { captureOnAccept, releaseHold, refundCaptured } = require('./payment-lifecycle.cjs');
const { HOLD_AMOUNT_CENTS, CONSULT_FEE_CENTS } = require('./payment-config.cjs');
const { assertUrlAllowed } = require('./blocked-hosts.cjs');
const { createBackendApp } = require('./index.cjs');

const Stripe = require('stripe');
const stripeHelper = new Stripe('sk_test_webhook_verifier_only', { maxNetworkRetries: 0, timeout: 1000 });

const goodCard = {
  email: SANDBOX_EMAIL,
  phoneLast4: '0000',
  dealId: SANDBOX_DEAL,
  cardNumber: '4242 4242 4242 4242',
  expMonth: 12,
  expYear: 2030,
  cvc: '123',
};

function resetAll() {
  resetSandboxBookings();
  resetPaymentState();
  resetStripeWebhookState();
  resetDailyWebhookState();
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PUBLISHABLE_KEY;
  delete process.env.DAILY_API_KEY;
  delete process.env.DAILY_ALLOWED_DOMAINS;
  process.env.STRIPE_MODE = 'test';
  process.env.STRIPE_WEBHOOK_SECRET = STRIPE_WEBHOOK_SECRET;
  process.env.DAILY_WEBHOOK_SECRET = DAILY_WEBHOOK_SECRET;
}

function signStripe(payload) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const header = stripeHelper.webhooks.generateTestHeaderString({ payload: raw, secret: STRIPE_WEBHOOK_SECRET });
  return { raw, header };
}

function stripeEvent(id, type, object, livemode = false) {
  return {
    id,
    object: 'event',
    type,
    livemode,
    data: { object },
  };
}

function holdObject(extra) {
  return Object.assign({
    id: 'pi_zzqa_hold',
    object: 'payment_intent',
    amount: HOLD_AMOUNT_CENTS,
    currency: 'usd',
    status: 'requires_capture',
    livemode: false,
    metadata: { dealId: SANDBOX_DEAL, purpose: 'consultation-hold' },
  }, extra);
}

async function postStripe(event) {
  const signed = signStripe(event);
  return handleStripeWebhook({
    body: signed.raw,
    headers: { 'stripe-signature': signed.header, 'content-type': 'application/json' },
  });
}

function callGuard(name) {
  const req = {
    get: () => undefined,
    path: `/.netlify/functions/${name}`,
    auth: Object.assign(() => ({ userId: null, sessionId: null }), { [Symbol.for('@clerk/express.auth')]: true }),
  };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    set() { return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = JSON.parse(body); return this; },
  };
  let passed = false;
  previewGuard(name, req, res, () => { passed = true; });
  return { status: res.statusCode, body: res.body, passed };
}

function assertAuthorized(deal) {
  assert.equal(deal.holdStatus, 'authorized');
  assert.equal(deal.qpoStatus, 'booked');
  assert.equal(deal.consultFeeStatus, 'none');
  assert.equal(deal.holdAmountCents, HOLD_AMOUNT_CENTS);
}

function assertCaptured(deal) {
  assert.equal(deal.holdStatus, 'captured');
  assert.equal(deal.qpoStatus, 'accepted');
  assert.equal(deal.consultFeeStatus, 'charged');
  assert.equal(deal.consultFeeCents, CONSULT_FEE_CENTS);
  assert.equal(deal.holdAmountCents, HOLD_AMOUNT_CENTS);
}

function assertReleased(deal, qpoStatus) {
  assert.equal(deal.holdStatus, 'released');
  assert.equal(deal.qpoStatus, qpoStatus);
  assert.equal(deal.consultFeeStatus, 'none');
  assert.equal(deal.holdAmountCents, HOLD_AMOUNT_CENTS);
}

function assertRefunded(deal) {
  assert.equal(deal.holdStatus, 'refunded');
  assert.equal(deal.qpoStatus, 'refunded');
  assert.equal(deal.consultFeeStatus, 'refunded');
}

async function runLifecycle() {
  resetAll();
  const booked = await bookSandbox(goodCard);
  assert.equal(booked.statusCode, 200);
  assertAuthorized(booked.payload.deal);

  const accepted = await captureOnAccept(SANDBOX_DEAL);
  assert.equal(accepted.ok, true);
  assertCaptured(accepted.deal);

  resetAll();
  await bookSandbox(goodCard);
  const declined = await releaseHold(SANDBOX_DEAL, 'declined');
  assert.equal(declined.ok, true);
  assertReleased(declined.deal, 'declined');
  assert.match(declined.deal.homeownerMessage, /hold was released/);
  assert.match(declined.deal.homeownerMessage, /nothing was captured/i);

  resetAll();
  await bookSandbox(goodCard);
  const expired = await releaseHold(SANDBOX_DEAL, 'expired');
  assert.equal(expired.ok, true);
  assertReleased(expired.deal, 'expired');

  resetAll();
  await bookSandbox(goodCard);
  await captureOnAccept(SANDBOX_DEAL);
  const refunded = await refundCaptured(SANDBOX_DEAL);
  assert.equal(refunded.ok, true);
  assertRefunded(refunded.deal);
}

describe('payments and video', { concurrency: false }, () => {

test('signed Stripe event updates the ZZQA deal; a bad signature and livemode do not', async () => {
  resetAll();
  const logs = [];
  const original = console.error;
  console.error = (...args) => { logs.push(args.map(String).join(' ')); };
  try {
    const before = JSON.stringify(publicDeal(getDeal(SANDBOX_DEAL)));
    const authorized = await postStripe(stripeEvent(
      'evt_zzqa_auth',
      'payment_intent.amount_capturable_updated',
      holdObject(),
    ));
    assert.equal(authorized.statusCode, 200);
    const authed = JSON.parse(authorized.body);
    assertAuthorized(authed.deal);
    assert.equal(authed.deal.applyCount, 1);
    assert.notEqual(JSON.stringify(authed.deal), before);

    const missing = await handleStripeWebhook({ body: signStripe(stripeEvent('evt_zzqa_missing', 'payment_intent.canceled', holdObject())).raw, headers: {} });
    assert.equal(missing.statusCode, 400);
    assert.equal(JSON.parse(missing.body).code, 'BAD_SIGNATURE');
    assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).applyCount, 1);
    assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).holdStatus, 'authorized');

    const bad = signStripe(stripeEvent('evt_zzqa_bad', 'payment_intent.canceled', holdObject()));
    const rejected = await handleStripeWebhook({
      body: bad.raw,
      headers: { 'stripe-signature': `${bad.header}tampered` },
    });
    assert.equal(rejected.statusCode, 400);
    assert.equal(JSON.parse(rejected.body).code, 'BAD_SIGNATURE');
    assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).applyCount, 1);

    const live = await postStripe(stripeEvent(
      'evt_zzqa_live',
      'payment_intent.succeeded',
      holdObject({ status: 'succeeded' }),
      true,
    ));
    assert.equal(live.statusCode, 400);
    assert.equal(JSON.parse(live.body).code, 'LIVEMODE_REFUSED');
    assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).holdStatus, 'authorized');
    assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).applyCount, 1);
    const logText = logs.join('\n');
    assert.match(logText, /livemode/);
    assert.match(logText, /evt_zzqa_live/);
    assert.equal(logText.includes(STRIPE_WEBHOOK_SECRET), false);
    assert.equal(logText.includes('sk_'), false);
    assert.equal(live.body.includes(STRIPE_WEBHOOK_SECRET), false);
    assert.equal(live.body.includes('sk_'), false);
  } finally {
    console.error = original;
  }
});

test('replaying the same Stripe event id changes state once', async () => {
  resetAll();
  const event = stripeEvent('evt_zzqa_once', 'payment_intent.amount_capturable_updated', holdObject());
  const first = await postStripe(event);
  const second = await postStripe(event);
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
  assert.equal(JSON.parse(first.body).duplicate, false);
  assert.equal(JSON.parse(second.body).duplicate, true);
  assert.equal(JSON.parse(first.body).deal.applyCount, 1);
  assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).applyCount, 1);
  assertAuthorized(publicDeal(getDeal(SANDBOX_DEAL)));
});

test('fake mode authorize, capture on accept, cancel on decline, and refund share one deal shape', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error('fake mode must not call the network'); };
  try {
    await runLifecycle();
  } finally {
    global.fetch = originalFetch;
  }
});

test('sk_test_ lifecycle matches fake mode', {
  skip: skTestAvailable ? false : 'no sk_test_ key in the environment; fake mode is the evidence',
}, async () => {
  process.env.STRIPE_MODE = 'test';
  process.env.STRIPE_SECRET_KEY = originalStripeSecret;
  process.env.STRIPE_PUBLISHABLE_KEY = originalStripePublishable;
  try {
    await runLifecycle();
  } finally {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    process.env.STRIPE_MODE = 'test';
  }
});

test('webhook route refuses live mode and a live key', async () => {
  resetAll();
  const event = stripeEvent('evt_zzqa_mode', 'payment_intent.amount_capturable_updated', holdObject());
  process.env.STRIPE_MODE = 'live';
  const liveMode = await postStripe(event);
  assert.equal(liveMode.statusCode, 400);
  assert.equal(JSON.parse(liveMode.body).code, 'STRIPE_MODE_REFUSED');
  assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).holdStatus, 'none');

  resetAll();
  process.env.STRIPE_MODE = 'test';
  process.env.STRIPE_SECRET_KEY = 'sk_live_example';
  process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_example';
  const liveKey = await postStripe(stripeEvent('evt_zzqa_key', 'payment_intent.amount_capturable_updated', holdObject()));
  assert.equal(liveKey.statusCode, 400);
  assert.equal(JSON.parse(liveKey.body).code, 'STRIPE_KEY_REFUSED');
  assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).applyCount, 0);
  assert.equal(liveKey.body.includes('sk_live_example'), false);
});

test('Daily webhook accepts a valid HMAC, rejects a bad one, and ignores a duplicate id', async () => {
  resetAll();
  const Daily = require('./sites/backend/netlify/functions/daily-api');
  Daily.resetFakeRooms();
  const start = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
  const end = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000).toISOString();
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error('fake room must not call Daily'); };
  try {
    const room = await Daily.createRoom(start, end);
    assert.equal(room.mode, 'fake');
    assert.match(room.url, /^\/consultation-room\.html\?room=/);
    assert.ok(room.exp > room.nbf);
    assert.equal(Daily.roomRecord(room.name).status, 'open');

    const payload = JSON.stringify({
      id: 'evt_daily_zzqa_1',
      type: 'meeting.ended',
      payload: { room: room.name, dealId: SANDBOX_DEAL, end_ts: Math.floor(Date.now() / 1000) },
    });
    const signed = signDaily(payload, DAILY_WEBHOOK_SECRET);
    const ok = await handleDailyWebhook({
      body: payload,
      headers: { 'X-Webhook-Signature': signed.signature, 'X-Webhook-Timestamp': signed.timestamp },
    });
    assert.equal(ok.statusCode, 200);
    const body = JSON.parse(ok.body);
    assert.equal(body.duplicate, false);
    assert.equal(body.deal.consultationStatus, 'ended');
    assert.equal(body.deal.meetingEndedCount, 1);
    assert.equal(Daily.roomRecord(room.name).status, 'expired');

    const again = await handleDailyWebhook({
      body: payload,
      headers: { 'X-Webhook-Signature': signed.signature, 'X-Webhook-Timestamp': signed.timestamp },
    });
    assert.equal(again.statusCode, 200);
    assert.equal(JSON.parse(again.body).duplicate, true);
    assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).meetingEndedCount, 1);

    const bad = await handleDailyWebhook({
      body: payload.replace('evt_daily_zzqa_1', 'evt_daily_zzqa_2'),
      headers: { 'X-Webhook-Signature': signed.signature, 'X-Webhook-Timestamp': signed.timestamp },
    });
    assert.equal(bad.statusCode, 400);
    assert.equal(JSON.parse(bad.body).code, 'BAD_SIGNATURE');
    assert.equal(publicDeal(getDeal(SANDBOX_DEAL)).meetingEndedCount, 1);
  } finally {
    global.fetch = originalFetch;
  }
});

test('a video key with an empty allowlist stays in fake mode', async () => {
  resetAll();
  process.env.DAILY_API_KEY = 'present-but-not-used';
  delete process.env.DAILY_ALLOWED_DOMAINS;
  const Daily = require('./sites/backend/netlify/functions/daily-api');
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url) => { calls.push(String(url)); throw new Error('must not call Daily'); };
  try {
    const room = await Daily.createRoom(new Date().toISOString(), new Date(Date.now() + 3600000).toISOString());
    assert.equal(room.mode, 'fake');
    assert.equal(calls.length, 0);
    await Daily.finishRoom(room.name);
    assert.equal(Daily.roomRecord(room.name).status, 'expired');
  } finally {
    global.fetch = originalFetch;
    delete process.env.DAILY_API_KEY;
  }
});

test('scripts refuse production and Netlify hosts', () => {
  assert.throws(() => assertUrlAllowed('https://app.scopifyapp.com/sandbox-booking.html'), (error) => error.code === 'REFUSED_HOST');
  assert.throws(() => assertUrlAllowed('https://os.scopifyapp.com/'), (error) => error.code === 'REFUSED_HOST');
  assert.throws(() => assertUrlAllowed('https://img.scopifyapp.com/img/x'), (error) => error.code === 'REFUSED_HOST');
  assert.throws(() => assertUrlAllowed('https://beta.scopifyapp.com/'), (error) => error.code === 'REFUSED_HOST');
  assert.throws(() => assertUrlAllowed('https://scopifyapp.com/'), (error) => error.code === 'REFUSED_HOST');
  assert.throws(() => assertUrlAllowed('https://scopify.sweebearchitecture.com/'), (error) => error.code === 'REFUSED_HOST');
  assert.throws(() => assertUrlAllowed('https://pre-alpha-scopify-backend.netlify.app/'), (error) => error.code === 'REFUSED_HOST');
  assert.equal(assertUrlAllowed('http://127.0.0.1:18111/backend/').hostname, '127.0.0.1');
});

test('stripe webhook bypasses Clerk; other unauthenticated writes do not', () => {
  assert.equal(callGuard('stripe-webhook').passed, true);
  assert.equal(callGuard('daily-webhook').passed, true);
  for (const name of ['book-slot', 'architect-billing-webhook', 'cancel-account', 'update-profile']) {
    const result = callGuard(name);
    assert.equal(result.passed, false);
    assert.equal(result.status, 401);
    assert.equal(result.body.code, 'SIGN_IN_REQUIRED');
  }
});

let server;
let port;

function request(method, path, { headers, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    if (body) req.end(body);
    else req.end();
  });
}

test('HTTP webhook is reachable without a session and does not leak secrets', async (t) => {
  resetAll();
  const app = await createBackendApp();
  server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  port = server.address().port;
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const event = stripeEvent('evt_zzqa_http', 'payment_intent.succeeded', holdObject({ status: 'succeeded' }));
  const signed = signStripe(event);
  const accepted = await request('POST', '/.netlify/functions/stripe-webhook', {
    headers: {
      'content-type': 'application/json',
      'stripe-signature': signed.header,
      'content-length': Buffer.byteLength(signed.raw),
    },
    body: signed.raw,
  });
  assert.equal(accepted.status, 200, accepted.body);
  const acceptedBody = JSON.parse(accepted.body);
  assert.equal(acceptedBody.deal.qpoStatus, 'accepted');
  assert.equal(acceptedBody.deal.holdStatus, 'captured');
  assert.equal(accepted.body.includes(STRIPE_WEBHOOK_SECRET), false);
  assert.equal(accepted.body.includes('sk_'), false);

  const blocked = await request('POST', '/.netlify/functions/book-slot', {
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  assert.notEqual(blocked.status, 200);
  assert.ok(blocked.status === 401 || blocked.status === 503);

  const billing = await request('POST', '/.netlify/functions/architect-billing-webhook', {
    headers: { 'content-type': 'application/json', 'stripe-signature': signed.header },
    body: signed.raw,
  });
  assert.notEqual(billing.status, 200);
  assert.ok(billing.status === 401 || billing.status === 503);

  const page = await request('GET', '/backend/');
  const health = await request('GET', '/backend/healthz');
  assert.equal(page.status, 200);
  assert.equal(health.status, 200);
  assert.match(page.body, /id="payments-mode">fake</);
  assert.match(page.body, /id="video-mode">fake</);
  assert.match(page.body, /id="stripe-webhook-configured">yes</);
  assert.match(page.body, /id="daily-webhook-configured">yes</);
  for (const body of [page.body, health.body]) {
    assert.equal(body.includes('sk_'), false);
    assert.equal(body.includes('whsec_'), false);
    assert.equal(body.includes('DAILY_'), false);
    assert.equal(body.includes(STRIPE_WEBHOOK_SECRET), false);
    assert.equal(body.includes(DAILY_WEBHOOK_SECRET), false);
  }
  const healthJson = JSON.parse(health.body);
  assert.equal(healthJson.payments, 'fake');
  assert.equal(healthJson.video, 'fake');
  assert.equal(healthJson.stripeWebhookConfigured, true);
  assert.equal(healthJson.dailyWebhookConfigured, true);
});

});
