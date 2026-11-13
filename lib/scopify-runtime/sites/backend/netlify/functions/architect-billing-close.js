// ══════════════════════════════════════════════════════════════
// ARCHITECT-BILLING-CLOSE.JS — the final statement when an account closes
// ══════════════════════════════════════════════════════════════
// Calculator Backend. Called server-to-server by the OS site's
// cancel-account.js, BEFORE it wipes the profile, with the shared
// ADMIN_UPLOAD_KEY (already set on both sites for /api/delete-images).
//
// Bills what the open cycle owes up to today: the $99 prorated to the day
// (locked 29 Sep 2026), any consultation charges, and any fees or credits
// still pending. Clears the next close so no further cycle bills.
//
// cancel-account.js treats a failure here as non-fatal: a billing hiccup
// must never trap someone in a membership they are leaving. The daily run
// finishes the job for any cancelled account whose next close survived.
// ══════════════════════════════════════════════════════════════

const B = require('./architect-billing');

exports.handler = async (event) => {
  const headers = { 'Content-Type': 'application/json' };
  const out = (code, body) => ({ statusCode: code, headers, body: JSON.stringify(body) });

  if (event.httpMethod !== 'POST') return out(405, { error: 'POST only' });
  const key = (event.headers && (event.headers['x-scopify-admin-key'] || event.headers['X-Scopify-Admin-Key'])) || '';
  if (!process.env.ADMIN_UPLOAD_KEY || key !== process.env.ADMIN_UPLOAD_KEY) return out(403, { error: 'forbidden' });

  try {
    const { contactId, email } = JSON.parse(event.body || '{}');
    if (!contactId || !email) return out(400, { error: 'contactId and email required' });

    const contact = await B.readContact(contactId);
    if (String(contact.props.email || '').trim().toLowerCase() !== String(email).trim().toLowerCase()) {
      return out(403, { error: 'Account mismatch' });
    }
    if (!B.billingEpoch()) return out(200, { ok: true, off: true });
    if (B.planOf(contact.props) === 'internal') {
      await B.patchContact(contact.id, { scopify_billing_next_close: '' });
      return out(200, { ok: true, skipped: 'internal' });
    }

    const r = await B.closeAccount(contact, Date.now());
    return out(r.error ? 500 : 200, Object.assign({ ok: !r.error }, r));
  } catch (err) {
    console.error('architect-billing-close error:', err.message);
    return out(500, { error: err.message });
  }
};
