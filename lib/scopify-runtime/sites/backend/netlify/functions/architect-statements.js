// ══════════════════════════════════════════════════════════════
// ARCHITECT-STATEMENTS.JS — My Account → Billing statements
// ══════════════════════════════════════════════════════════════
// Calculator Backend (the Stripe keys live here). The OS calls it by
// absolute URL (CALC_API), like architect-card.
//
// Returns, for the signed-in architect:
//   cycle        the current 30-day cycle, or null before the first
//                consultation both parties attended
//   current      this cycle so far: the $99, consultations not yet on a
//                statement, fees and credits recorded, and an estimate
//   creditBalance  credit Stripe is holding for the next statement (cents)
//   statements   past statements, newest first, with Stripe's own page
//                (view / pay) and PDF links
//   status       current | past_due | on_hold
//
// Read-only. Auth as architect-card.js: contactId and email must agree.
// ══════════════════════════════════════════════════════════════

const B = require('./architect-billing');

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const out = (code, body) => ({ statusCode: code, headers, body: JSON.stringify(body) });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return out(405, { error: 'POST only' });

  try {
    const { contactId, email } = JSON.parse(event.body || '{}');
    if (!contactId || !email) return out(400, { error: 'Your session is missing details. Please sign in again.' });

    let contact;
    try { contact = await B.readContact(contactId); }
    catch (e) { return out(404, { error: 'Account not found. Please sign in again.' }); }
    if (String(contact.props.email || '').trim().toLowerCase() !== String(email).trim().toLowerCase()) {
      return out(403, { error: 'Account mismatch. Please sign in again.' });
    }

    return out(200, await B.statementsFor(contact));
  } catch (err) {
    console.error('architect-statements error:', err.message);
    return out(500, { error: 'Could not load your statements. Please try again.' });
  }
};
