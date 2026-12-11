// Signature-only HTTP routes. They do not accept a Clerk session.
// Their class in route-policy.cjs is `webhook`. This set is the
// enforcement list: previewGuard and the Clerk error fallback let
// these names through so the handler can check the signature.
// architect-billing-webhook is classed webhook but stays on the
// legacy Clerk gate until that handler is the one Stripe calls.

const webhookSignatureRouteNames = new Set([
  'stripe-webhook',
  'daily-webhook',
]);

module.exports = { webhookSignatureRouteNames };
