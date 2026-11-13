// ══════════════════════════════════════════════════════════════
// ARCHITECT-CARD.JS — save an architect's card for billing
// ══════════════════════════════════════════════════════════════
// Calculator Backend (pre-alpha-scopify-backend): netlify/functions/.
// Lives here, not on the OS site, because this is where the Stripe keys
// and stripe-hold.js already are. OS calls it by absolute URL (CALC_API),
// the same way it reaches the hold endpoints.
//
// Two steps, the homeowner card form's shape:
//   open  Find or create the architect's Stripe Customer, open a
//         SetupIntent, hand the browser its client secret and the
//         publishable key for whichever mode STRIPE_MODE says.
//   save  After Stripe.js confirms the card in the browser: check the
//         SetupIntent belongs to THIS architect's Customer, make the card
//         the Customer's default, and record it on the HubSpot contact.
//
// NO MONEY MOVES HERE — with one exception. A SetupIntent saves a card;
// nothing reaches the architect's statement. The exception: if a Scopify
// statement is unpaid when the card is replaced, save charges it to the
// new card (see the end of save). usage: 'off_session' forces any 3-D Secure
// challenge now, while they are at the screen, because the billing run
// charges later with nobody there to answer one.
//
// THE CARD NUMBER NEVER TOUCHES SCOPIFY. It is typed into Stripe's own
// iframe. HubSpot holds only the Customer id, the PaymentMethod id and a
// display label ("Visa •••• 4242 · exp 08/28").
//
// ── ONE CUSTOMER PER ARCHITECT, KEYED ON THE CONTACT ─────────
// The homeowner form finds its Customer by email. This one deliberately
// does not: an architect who has also scoped a project of their own (Mike,
// every tester) already has a homeowner Customer under that email, and a
// billing card must not land on it. The architect's Customer id is stored
// on the contact (scopify_stripe_customer_id) and is the only way back.
//
// A stored id Stripe cannot find is treated as absent and replaced: the
// 21 Sep lesson from paymentMethodFromSetup, where an id minted in test
// mode 404'd after the flip to live.
//
// ── WHY SAVE RE-CHECKS OWNERSHIP ─────────────────────────────
// The browser supplies the setupIntentId on save. The id alone must not be
// enough to attach a card to an account, so save refuses unless the
// SetupIntent's Customer is the one on THIS contact and it carries this
// contact's id in its metadata. A client-supplied id is a claim; Stripe's
// record of it is the fact.
//
// Auth model matches cancel-account.js: contactId and email must agree.
// ══════════════════════════════════════════════════════════════

const isLive = (process.env.STRIPE_MODE || '').toLowerCase() === 'live';
const stripe = require('../../../../stripe.cjs');

// Open statements and the billing status, for paying an unpaid statement
// on the new card (29 Sep 2026).
const Billing = require('./architect-billing');

const HUBSPOT_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects';

const hsHeaders = () => ({
  Authorization: `Bearer ${HUBSPOT_TOKEN}`,
  'Content-Type': 'application/json',
});

const BRAND = {
  visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express',
  discover: 'Discover', diners: 'Diners Club', jcb: 'JCB', unionpay: 'UnionPay',
};

function cardLabelOf(card) {
  if (!card) return 'Card on file';
  const brand = BRAND[card.brand] || (card.brand ? card.brand[0].toUpperCase() + card.brand.slice(1) : 'Card');
  const mm = String(card.exp_month || '').padStart(2, '0');
  const yy = String(card.exp_year || '').slice(-2);
  return `${brand} •••• ${card.last4 || '····'}${mm && yy ? ` · exp ${mm}/${yy}` : ''}`;
}

async function readContact(contactId) {
  const props = [
    'email', 'firstname', 'lastname', 'company',
    'scopify_account_status', 'scopify_stripe_customer_id', 'scopify_payment_method_id',
  ].join(',');
  const res = await fetch(`${HS}/contacts/${encodeURIComponent(contactId)}?properties=${props}`, {
    headers: hsHeaders(),
  });
  if (!res.ok) return null;
  return (await res.json()).properties || {};
}

async function patchContact(contactId, properties) {
  const res = await fetch(`${HS}/contacts/${encodeURIComponent(contactId)}`, {
    method: 'PATCH',
    headers: hsHeaders(),
    body: JSON.stringify({ properties }),
  });
  if (!res.ok) throw new Error(`HubSpot PATCH ${res.status}: ${await res.text()}`);
}

// The stored Customer if Stripe still has it, else null.
async function liveCustomer(id) {
  if (!id) return null;
  try {
    const c = await stripe.customers.retrieve(id);
    return c && !c.deleted ? c : null;
  } catch (e) {
    console.warn(`architect-card: stored customer ${id} not found at Stripe (${e.code || e.statusCode}) — replacing`);
    return null;
  }
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const ok = (b) => ({ statusCode: 200, headers, body: JSON.stringify(b) });
  const bad = (code, error) => ({ statusCode: code, headers, body: JSON.stringify({ error }) });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return bad(405, 'POST only');
  if (!HUBSPOT_TOKEN) return bad(500, 'Server is not configured. Please contact support@scopifyapp.com.');

  try {
    const { action, contactId, email, setupIntentId } = JSON.parse(event.body || '{}');
    if (!contactId || !email) return bad(400, 'Your session is missing details. Please sign in again.');

    const contact = await readContact(contactId);
    if (!contact) return bad(404, 'Account not found. Please sign in again.');
    if (String(contact.email || '').trim().toLowerCase() !== String(email).trim().toLowerCase()) {
      return bad(403, 'Account mismatch. Please sign in again.');
    }
    if (contact.scopify_account_status === 'cancelled') {
      return bad(403, 'This account has been closed.');
    }

    // ── open ────────────────────────────────────────────────
    if (action === 'open') {
      let customer = await liveCustomer(contact.scopify_stripe_customer_id);
      if (!customer) {
        const person = [contact.firstname, contact.lastname].filter(Boolean).join(' ');
        customer = await stripe.customers.create({
          email: contact.email,
          name: contact.company || person || undefined,
          description: person && contact.company ? `${person}, ${contact.company}` : undefined,
          metadata: { role: 'architect', hubspotContactId: String(contactId) },
        });
        // Written before the card is confirmed, for the same reason
        // create-hold-setup.js writes early: a tab closed between confirm and
        // save would otherwise leave a card this system could never find.
        await patchContact(contactId, { scopify_stripe_customer_id: customer.id });
      }

      const si = await stripe.setupIntents.create({
        customer: customer.id,
        usage: 'off_session',
        payment_method_types: ['card'],
        metadata: { purpose: 'architect-billing', hubspotContactId: String(contactId) },
      });

      return ok({
        clientSecret: si.client_secret,
        setupIntentId: si.id,
        // From the server so the form always matches STRIPE_MODE.
        publishableKey: isLive
          ? process.env.STRIPE_PUBLISHABLE_KEY_LIVE
          : process.env.STRIPE_PUBLISHABLE_KEY_TEST,
      });
    }

    // ── save ────────────────────────────────────────────────
    if (action === 'save') {
      if (!setupIntentId) return bad(400, 'setupIntentId required');

      let si;
      try {
        si = await stripe.setupIntents.retrieve(setupIntentId, { expand: ['payment_method'] });
      } catch (e) {
        return bad(404, 'That card setup could not be found. Please try again.');
      }

      const customerId = contact.scopify_stripe_customer_id;
      if (!customerId || si.customer !== customerId
          || (si.metadata && si.metadata.hubspotContactId) !== String(contactId)) {
        console.error(`architect-card: ownership mismatch on ${setupIntentId} for contact ${contactId}`);
        return bad(403, 'That card setup does not belong to this account.');
      }
      if (si.status !== 'succeeded') {
        return bad(409, 'The card has not been confirmed yet. Please try again.');
      }

      const pm = si.payment_method;
      const pmId = typeof pm === 'string' ? pm : pm.id;
      const label = cardLabelOf(typeof pm === 'object' ? pm.card : null);

      await stripe.customers.update(customerId, {
        invoice_settings: { default_payment_method: pmId },
      });

      await patchContact(contactId, {
        scopify_payment_method_id: pmId,
        scopify_card_label: label,
      });

      // The replaced card is detached AFTER the new one is recorded, so a
      // failure anywhere above leaves the architect with the old card rather
      // than none. Best-effort: a card left attached costs nothing.
      const oldPm = contact.scopify_payment_method_id;
      if (oldPm && oldPm !== pmId) {
        try { await stripe.paymentMethods.detach(oldPm); }
        catch (e) { console.warn(`architect-card: could not detach old card ${oldPm}:`, e.message); }
      }

      // ── An unpaid statement is paid on the new card, now ──────
      // Replacing the card is the fix the past-due banner asks for, so it
      // should work without a second step. Each open statement is charged
      // to the new card; the status is then recomputed from Stripe, which
      // lifts a paused Accept the moment the money clears. Best-effort: the
      // card is already saved, and the webhook reaches the same answer.
      let paidStatements = 0;
      let billingStatus = null;
      try {
        const open = await Billing.openInvoices(customerId);
        for (const inv of open) {
          if (inv.amount_remaining <= 0) continue;
          try {
            await stripe.invoices.pay(inv.id, { payment_method: pmId });
            paidStatements++;
          } catch (e) {
            console.warn(`architect-card: new card declined on statement ${inv.id}:`, e.message);
          }
        }
        if (open.length) {
          billingStatus = await Billing.recomputeStatus(customerId);
          await patchContact(contactId, { scopify_billing_status: billingStatus });
        }
      } catch (e) {
        console.error(`architect-card: open statement retry failed for ${contactId}:`, e.message);
      }

      console.log(`Architect card saved: contact ${contactId} → ${label}${paidStatements ? ` (paid ${paidStatements} open statement${paidStatements === 1 ? '' : 's'})` : ''}`);
      return ok({ success: true, cardLabel: label, paidStatements, billingStatus });
    }

    return bad(400, 'Unknown action');
  } catch (err) {
    console.error('architect-card error:', err);
    return bad(500, 'Could not save the card. Please try again.');
  }
};
