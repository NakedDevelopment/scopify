// ══════════════════════════════════════════════════════════════
// CHANGE-PASSWORD.JS — Architect self-serve password change
// ══════════════════════════════════════════════════════════════
// Called from My Practice → My Account (app.jsx ChangePassword).
// Scopify OS site only: netlify/functions/change-password.js.
//
// A SEPARATE function from update-profile.js, for the same reason
// cancel-account.js is: update-profile runs on every routine save, and
// a credential change must not share that code path. It has its own
// button in the OS and never rides along with Save Profile.
//
// THE CHECK is the current password, read by contact ID (not search —
// search lags writes by minutes, so a second change made right after
// the first would be checked against the stale password). The caller
// supplies both id and email and they must agree, as in
// cancel-account.js, so a stale or tampered session id cannot reach
// somebody else's account.
//
// STORAGE is unchanged: scopify_os_password, plain text, compared with
// === in login.js. Hashing is a separate change that has to land in
// login.js, signup.js and this file in the same deploy.
//
// Nothing on the session changes. The password is never carried on it.
// ══════════════════════════════════════════════════════════════

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects';

// Matches the manual (Chapter 2: "eight characters or more") and
// PASSWORD_MIN in app.jsx. Keep the two identical.
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;

const hsHeaders = () => ({
  Authorization: `Bearer ${HUBSPOT_TOKEN}`,
  'Content-Type': 'application/json',
});

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  const ok = (b) => ({ statusCode: 200, headers, body: JSON.stringify(b) });
  const bad = (c, error) => ({ statusCode: c, headers, body: JSON.stringify({ error }) });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return bad(405, 'POST only');
  if (!HUBSPOT_TOKEN) return bad(500, 'Server is not configured. Please contact support@scopifyapp.com.');

  try {
    const { contactId, email, currentPassword, newPassword } = JSON.parse(event.body || '{}');

    if (!contactId || !email) return bad(400, 'Your session is missing details. Please sign in again.');
    if (!currentPassword) return bad(400, 'Enter your current password.');
    if (typeof newPassword !== 'string' || newPassword.length < PASSWORD_MIN) {
      return bad(400, `Your new password needs ${PASSWORD_MIN} characters or more.`);
    }
    if (newPassword.length > PASSWORD_MAX) {
      return bad(400, `Your new password can be at most ${PASSWORD_MAX} characters.`);
    }
    if (newPassword === currentPassword) {
      return bad(400, 'Your new password is the same as your current one.');
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // ── Read the contact by ID ────────────────────────────────
    let current;
    try {
      const res = await fetch(
        `${HS}/contacts/${encodeURIComponent(contactId)}?properties=email,scopify_os_password,scopify_account_status`,
        { headers: hsHeaders() }
      );
      if (!res.ok) return bad(404, 'Account not found. Please sign in again.');
      current = (await res.json()).properties || {};
    } catch (e) {
      console.error('change-password contact read failed:', e.message);
      return bad(500, 'Could not read your account. Please try again.');
    }

    if (String(current.email || '').trim().toLowerCase() !== cleanEmail) {
      return bad(403, 'Account mismatch. Please sign in again.');
    }
    if (current.scopify_account_status === 'cancelled') {
      return bad(403, "This account has been closed. Contact support@scopifyapp.com if you'd like to reopen it.");
    }
    if (!current.scopify_os_password || current.scopify_os_password !== currentPassword) {
      return bad(401, 'Your current password is incorrect.');
    }

    // ── Write ─────────────────────────────────────────────────
    try {
      const res = await fetch(`${HS}/contacts/${encodeURIComponent(contactId)}`, {
        method: 'PATCH',
        headers: hsHeaders(),
        body: JSON.stringify({ properties: { scopify_os_password: newPassword } }),
      });
      if (!res.ok) {
        console.error('change-password PATCH failed:', res.status, await res.text());
        return bad(500, 'Could not change your password. Please try again.');
      }
    } catch (e) {
      console.error('change-password PATCH error:', e.message);
      return bad(500, 'Could not change your password. Please try again.');
    }

    // Never log the password itself.
    console.log(`Password changed: ${cleanEmail} (contact ${contactId})`);
    return ok({ success: true });

  } catch (err) {
    console.error('change-password error:', err.message);
    return bad(500, 'Something went wrong. Please contact support@scopifyapp.com.');
  }
};
