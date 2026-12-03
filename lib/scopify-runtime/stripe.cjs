// Stripe client for migrated functions.
// Booking fails closed unless STRIPE_MODE=test and any configured key is
// a test key (sk_test_ / pk_test_) under STRIPE_SECRET_KEY and
// STRIPE_PUBLISHABLE_KEY. With both keys unset, callers receive the
// sandbox-fake client and no request leaves the process.

const { inspectStripeEnv } = require('./service-modes.cjs');
const { fakeStripe } = require('./sandbox-stripe.cjs');

let client;
let clientKey;

function resolveClient() {
  const decision = inspectStripeEnv();
  if (!decision.ok) {
    const error = new Error(decision.error);
    error.code = decision.code;
    throw error;
  }
  if (decision.mode === 'fake') return fakeStripe;
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!client || clientKey !== key) {
    client = require('stripe')(key);
    clientKey = key;
  }
  return client;
}

const api = {
  resetStripeClient() {
    client = undefined;
    clientKey = undefined;
  },
};

module.exports = new Proxy(api, {
  get(target, property) {
    if (typeof property === 'symbol' || Object.prototype.hasOwnProperty.call(target, property)) {
      return target[property];
    }
    const value = resolveClient()[property];
    return typeof value === 'function' ? value.bind(resolveClient()) : value;
  },
});
