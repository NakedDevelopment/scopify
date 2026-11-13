// Keep the migrated functions importable without inventing Stripe credentials.
// Client initialization is deferred until an explicitly enabled payment action.
let client;
function resolveClient() {
  const live = process.env.STRIPE_MODE === 'live';
  const key = process.env[live ? 'STRIPE_SECRET_KEY_LIVE' : 'STRIPE_SECRET_KEY_TEST'];
  if (!key) throw new Error('Stripe is not connected. Payment actions are unavailable.');
  return client ||= require('stripe')(key);
}
module.exports = new Proxy({}, {
  get(_target, property) {
    const value = resolveClient()[property];
    return typeof value === 'function' ? value.bind(resolveClient()) : value;
  },
});
