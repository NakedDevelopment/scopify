// How the sandbox booking path talks to Stripe and Daily.
// Read on every request. STRIPE_MODE and the keys are not cached.

const TEST_SECRET = /^sk_test_/;
const TEST_PUBLISHABLE = /^pk_test_/;

function inspectStripeEnv() {
  const mode = (process.env.STRIPE_MODE || '').trim().toLowerCase();
  const secret = (process.env.STRIPE_SECRET_KEY || '').trim();
  const publishable = (process.env.STRIPE_PUBLISHABLE_KEY || '').trim();

  if (mode !== 'test') {
    return {
      ok: false,
      mode: 'not-configured',
      code: 'STRIPE_MODE_REFUSED',
      error: 'Booking refused: STRIPE_MODE must be test. Live or unset mode cannot place a hold.',
    };
  }
  if (secret && !TEST_SECRET.test(secret)) {
    return {
      ok: false,
      mode: 'not-configured',
      code: 'STRIPE_KEY_REFUSED',
      error: 'Booking refused: STRIPE_SECRET_KEY must start with sk_test_. Live keys are not accepted.',
    };
  }
  if (publishable && !TEST_PUBLISHABLE.test(publishable)) {
    return {
      ok: false,
      mode: 'not-configured',
      code: 'STRIPE_KEY_REFUSED',
      error: 'Booking refused: STRIPE_PUBLISHABLE_KEY must start with pk_test_. Live keys are not accepted.',
    };
  }
  if (Boolean(secret) !== Boolean(publishable)) {
    return {
      ok: false,
      mode: 'not-configured',
      code: 'STRIPE_KEY_REFUSED',
      error: 'Booking refused: set both STRIPE_SECRET_KEY and STRIPE_PUBLISHABLE_KEY to test keys, or leave both unset for sandbox-fake mode.',
    };
  }
  if (!secret) {
    return {
      ok: true,
      mode: 'fake',
      code: 'STRIPE_SANDBOX_FAKE',
      error: null,
    };
  }
  return { ok: true, mode: 'test', code: 'STRIPE_TEST', error: null };
}

function inspectVideoEnv() {
  const key = (process.env.DAILY_API_KEY || '').trim();
  if (!key) {
    return {
      mode: 'fake',
      detail: 'Sandbox-fake consultation room (DAILY_API_KEY is not set).',
    };
  }
  return {
    mode: 'test',
    detail: 'Daily room (DAILY_API_KEY is set).',
  };
}

function bookingServices() {
  const payments = inspectStripeEnv();
  const video = inspectVideoEnv();
  return {
    payments: payments.ok ? payments.mode : 'not-configured',
    paymentsCode: payments.code,
    paymentsDetail: payments.ok
      ? (payments.mode === 'fake'
        ? 'Sandbox-fake Stripe hold (STRIPE_SECRET_KEY is not set).'
        : 'Stripe test mode (sk_test_ / pk_test_).')
      : payments.error,
    video: video.mode,
    videoDetail: video.detail,
  };
}

module.exports = { inspectStripeEnv, inspectVideoEnv, bookingServices };
