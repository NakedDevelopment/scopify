const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectStripeEnv } = require('./service-modes.cjs');
const { bookSandbox, getSandboxBooking, resetSandboxBookings, SANDBOX_DEAL, SANDBOX_EMAIL } = require('./sandbox-booking.cjs');

const KEYS = ['STRIPE_MODE', 'STRIPE_SECRET_KEY', 'STRIPE_PUBLISHABLE_KEY', 'DAILY_API_KEY'];

function saveEnv() {
  return Object.fromEntries(KEYS.map(key => [key, process.env[key]]));
}

function restoreEnv(saved) {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
}

function useFakeMode() {
  process.env.STRIPE_MODE = 'test';
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PUBLISHABLE_KEY;
  delete process.env.DAILY_API_KEY;
  resetSandboxBookings();
}

const goodCard = {
  email: SANDBOX_EMAIL,
  phoneLast4: '0000',
  dealId: SANDBOX_DEAL,
  cardNumber: '4242 4242 4242 4242',
  expMonth: 12,
  expYear: 2030,
  cvc: '123',
};

test('a live mode or a live key refuses the booking', async () => {
  const saved = saveEnv();
  const fetchCalls = [];
  const originalFetch = global.fetch;
  global.fetch = async (...args) => {
    fetchCalls.push(args[0]);
    throw new Error('network must not be called');
  };
  try {
    resetSandboxBookings();
    process.env.STRIPE_MODE = 'live';
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_example';
    const liveMode = await bookSandbox(goodCard);
    assert.equal(liveMode.statusCode, 403);
    assert.equal(liveMode.payload.code, 'STRIPE_MODE_REFUSED');
    assert.match(liveMode.payload.error, /STRIPE_MODE must be test/);

    process.env.STRIPE_MODE = 'test';
    process.env.STRIPE_SECRET_KEY = 'sk_live_example';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_example';
    const liveSecret = await bookSandbox(goodCard);
    assert.equal(liveSecret.statusCode, 403);
    assert.equal(liveSecret.payload.code, 'STRIPE_KEY_REFUSED');
    assert.match(liveSecret.payload.error, /sk_test_/);

    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_live_example';
    const livePublishable = await bookSandbox(goodCard);
    assert.equal(livePublishable.statusCode, 403);
    assert.match(livePublishable.payload.error, /pk_test_/);

    delete process.env.STRIPE_MODE;
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_example';
    const unset = await bookSandbox(goodCard);
    assert.equal(unset.statusCode, 403);
    assert.equal(unset.payload.code, 'STRIPE_MODE_REFUSED');

    assert.equal(fetchCalls.length, 0);
    assert.equal(getSandboxBooking(SANDBOX_DEAL).payload.hold.status, 'none');
  } finally {
    global.fetch = originalFetch;
    restoreEnv(saved);
    resetSandboxBookings();
  }
});

test('valid test key names select Stripe test mode and are not called from this test', () => {
  const saved = saveEnv();
  try {
    process.env.STRIPE_MODE = 'test';
    process.env.STRIPE_SECRET_KEY = 'sk_test_123';
    process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_123';
    const decision = inspectStripeEnv();
    assert.equal(decision.ok, true);
    assert.equal(decision.mode, 'test');
  } finally {
    restoreEnv(saved);
  }
});

test('with no keys, card 4242 places a fake $199 manual hold and opens a room', async () => {
  const saved = saveEnv();
  const originalFetch = global.fetch;
  global.fetch = async () => {
    throw new Error('sandbox-fake booking must not call Stripe or Daily');
  };
  try {
    useFakeMode();
    const booked = await bookSandbox(goodCard);
    assert.equal(booked.statusCode, 200);
    assert.equal(booked.payload.success, true);
    assert.equal(booked.payload.hubspot, 'not-used');
    assert.equal(booked.payload.hold.status, 'authorized');
    assert.equal(booked.payload.hold.amountCents, 19900);
    assert.equal(booked.payload.hold.captureMethod, 'manual');
    assert.equal(booked.payload.hold.last4, '4242');
    assert.equal(booked.payload.hold.mode, 'fake');
    assert.equal(booked.payload.services.payments, 'fake');
    assert.equal(booked.payload.services.video, 'fake');
    assert.match(booked.payload.hold.paymentIntentId, /^pi_fake_/);
    assert.match(booked.payload.room.url, /^\/consultation-room\.html\?room=/);
    assert.equal(booked.payload.room.mode, 'fake');

    const again = await bookSandbox(goodCard);
    assert.equal(again.payload.hold.paymentIntentId, booked.payload.hold.paymentIntentId);

    const declined = await bookSandbox({ ...goodCard, cardNumber: '4000000000000002' });
    assert.equal(declined.statusCode, 402);
    assert.match(declined.payload.error, /4242/);
  } finally {
    global.fetch = originalFetch;
    restoreEnv(saved);
    resetSandboxBookings();
  }
});
