// ══════════════════════════════════════════════════════════════
// ARCHITECT-BILLING-WEBHOOK.JS — Stripe tells us a statement was paid or wasn't
// ══════════════════════════════════════════════════════════════
// Calculator Backend. Stripe → Developers → Webhooks → Add endpoint:
//   https://pre-alpha-scopify-backend.netlify.app/.netlify/functions/architect-billing-webhook
//   events: invoice.payment_failed, invoice.paid, invoice.voided,
//           invoice.marked_uncollectible
// Its signing secret goes in STRIPE_BILLING_WEBHOOK_SECRET on this site.
// (A new name on purpose: stripe-webhook.js is the retired $19.99 file.)
//
// Only invoices with metadata.purpose = architect-billing are acted on,
// so homeowner holds and anything else on the account pass straight by.
//
// ── WHAT IT SETS (locked 29 Sep 2026, option b) ──────────────
//   scopify_billing_status on the architect's contact:
//     current   nothing unpaid
//     past_due  a statement failed and Stripe is still retrying. The OS
//               shows a banner; the architect keeps working.
//     on_hold   Stripe's retries ran out. Accepting new consultations is
//               paused until the statement is paid or the card replaced.
//               Consultations already underway carry on.
//
// The status is RECOMPUTED from Stripe's open invoices on every event, not
// taken from the one event in hand. Webhooks arrive out of order, and a
// late payment_failed must not re-pause an account that has since paid.
// ══════════════════════════════════════════════════════════════

const B = require('./architect-billing');

const HANDLED = new Set(['invoice.payment_failed', 'invoice.paid', 'invoice.voided', 'invoice.marked_uncollectible']);

exports.handler = async (event) => {
  const secret = process.env.STRIPE_BILLING_WEBHOOK_SECRET;
  if (!secret) {
    console.error('architect-billing-webhook: STRIPE_BILLING_WEBHOOK_SECRET not set');
    return { statusCode: 500, body: 'not configured' };
  }

  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64') : (event.body || '');
  const sig = (event.headers && (event.headers['stripe-signature'] || event.headers['Stripe-Signature'])) || '';

  let evt;
  try {
    evt = B.stripe.webhooks.constructEvent(raw, sig, secret);
  } catch (e) {
    console.error('architect-billing-webhook: bad signature —', e.message);
    return { statusCode: 400, body: 'bad signature' };
  }

  if (!HANDLED.has(evt.type)) return { statusCode: 200, body: 'ignored' };
  const inv = evt.data && evt.data.object;
  if (!inv || !inv.metadata || inv.metadata.purpose !== 'architect-billing') {
    return { statusCode: 200, body: 'not architect billing' };
  }

  const contactId = inv.metadata.hubspotContactId;
  if (!contactId) {
    console.error(`architect-billing-webhook: ${inv.id} has no hubspotContactId`);
    return { statusCode: 200, body: 'no contact' };
  }

  try {
    const status = await B.recomputeStatus(inv.customer);
    const contact = await B.readContact(contactId);
    if ((contact.props.scopify_billing_status || 'current') !== status) {
      await B.patchContact(contactId, { scopify_billing_status: status });
    }
    console.log(`architect-billing-webhook: ${evt.type} ${inv.id} → ${contact.props.email} ${status}`);
    return { statusCode: 200, body: JSON.stringify({ status }) };
  } catch (e) {
    // A 500 makes Stripe retry, which is what we want for a HubSpot blip.
    console.error(`architect-billing-webhook: ${evt.type} ${inv.id} failed —`, e.message);
    return { statusCode: 500, body: 'retry' };
  }
};
