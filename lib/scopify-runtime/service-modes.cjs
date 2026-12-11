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

function dailyAllowlist() {
  return (process.env.DAILY_ALLOWED_DOMAINS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function inspectVideoEnv() {
  const key = (process.env.DAILY_API_KEY || '').trim();
  // No video key is fake mode, the same placeholder room as before.
  // An empty domain allowlist is also fake mode, so a key alone cannot
  // call Daily. "test" means an allowlisted development domain.
  if (!key || dailyAllowlist().length === 0) {
    return {
      mode: 'fake',
      detail: 'Sandbox-fake consultation room.',
    };
  }
  return {
    mode: 'test',
    detail: 'Daily room on an allowlisted development domain.',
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
        ? 'Sandbox-fake Stripe hold. No payment key is set.'
        : 'Stripe test mode.')
      : payments.error,
    video: video.mode,
    videoDetail: video.detail,
  };
}

function webhookConfiguredFlags() {
  return {
    stripeWebhookConfigured: Boolean((process.env.STRIPE_WEBHOOK_SECRET || '').trim()),
    dailyWebhookConfigured: Boolean((process.env.DAILY_WEBHOOK_SECRET || '').trim()),
  };
}

module.exports = { inspectStripeEnv, inspectVideoEnv, bookingServices, dailyAllowlist, webhookConfiguredFlags };
