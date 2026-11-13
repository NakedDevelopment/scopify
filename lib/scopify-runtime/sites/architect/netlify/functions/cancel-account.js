// ══════════════════════════════════════════════════════════════
// CANCEL-ACCOUNT.JS — Architect self-serve cancellation
// ══════════════════════════════════════════════════════════════
// Deliberately a SEPARATE function from update-profile.js. That file
// handles routine saves and runs on every profile edit; a destructive,
// irreversible wipe must not share a code path with "the architect
// changed their fee rate". Separate function, separate blast radius.
//
// WHAT CANCELLATION IS (locked 26 Aug 2026):
//   - Stops matching, stops billing, wipes the profile.
//   - KEEPS the HubSpot contact. "Reversible" means the person is still
//     recognised if they come back — not that their profile survives.
//     Reactivation is manual: set a new scopify_os_password.
//   - Distinct from PAUSE. Pause removes an architect from matching but
//     billing continues, because they keep dashboard access and data
//     storage. Cancellation ends both.
//
// THE GATE — zero active QPOs.
// An architect cannot cancel out from under a homeowner. Eight stages sit
// between scheduling-discovery and client-converted; one at
// draft-under-review has a homeowner inside a shared 120-business-hour
// window, and one at awaiting-signature has issued a final contract with
// no revise path. The architect archives each outstanding QPO through the
// normal dismiss flow first — which, since 26 Aug, always notifies the
// homeowner (update-qpo.js `archive-qpo` →
// send-notification.js `homeowner-architect-withdrew`).
//
// That ordering is the whole design: cancellation routes THROUGH archive
// rather than around it, so no homeowner is ever silently stranded.
//
// WHAT SURVIVES THE WIPE, and why:
//   firstname / lastname / email / company — the contact shell.
//   scopify_terms_accepted_at / _version   — the acceptance record. You
//     need proof of what they agreed to AFTER they leave, not before.
//   architect_terms_confirmed_at           — unrelated to platform terms;
//     it stamps their own contract boilerplate at each issuance.
//   Executed contracts on deals            — Privacy §10: retained because
//     either party may need to rely on them. Deletion cannot cascade.
//
// HOSTED IMAGES are deleted, not just dereferenced.
// Architect photos live in the Netlify Blobs store `architect-images` on
// the pre-alpha-scopify-backend site, keyed {contactId}/{slot}.{ext}.
// Clearing scopify_portfolio_images and scopify_hero_image alone would
// only remove the POINTERS — the files would stay fetchable forever by
// anyone holding a direct img.scopifyapp.com URL. So this calls
// /api/delete-images on that site to purge them by prefix.
//
// The call is CROSS-SITE because getStore() binds to the ambient site
// context: this function runs on the OS site and cannot reach the store
// directly. Requires ADMIN_UPLOAD_KEY in the OS site's environment,
// matching the value on pre-alpha-scopify-backend.
//
// ORDER MATTERS: images are purged BEFORE the HubSpot wipe. Afterwards
// there is no record that the architect ever had images, so a failure
// there would leave orphans nobody can find. A purge failure is logged
// and surfaced but does NOT abort the cancellation — an image-service
// hiccup must not trap someone in a paid membership.
// ══════════════════════════════════════════════════════════════

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects';

const hsHeaders = () => ({
  Authorization: `Bearer ${HUBSPOT_TOKEN}`,
  'Content-Type': 'application/json',
});

const isTrue = (v) => v === true || v === 'true';

// Site hosting the architect-images Blobs store and its delete endpoint.
const IMAGE_API_BASE = process.env.IMAGE_API_BASE || 'https://img.scopifyapp.com';

// Calculator Backend, for the final Scopify statement (29 Sep 2026).
const BILLING_API_BASE = process.env.BILLING_API_BASE
  || 'https://pre-alpha-scopify-backend.netlify.app/.netlify/functions';

// A clone is ACTIVE if the architect still owes the homeowner something.
// Mirrors the activeDeals predicate in get-qpos.js.
//
// `trashed` is excluded on purpose and it is NOT a loophole: the Trash
// control in app.jsx only operates on the Archive tab, so an architect
// cannot trash a live QPO out of view. The one class of trashed-but-
// unarchived deal comes from stage-expiry-sweep.js — a scheduling no-show
// that never became a consultation. Nothing is owed there.
const TERMINAL = ['declined', 'archived', 'converted'];

function isActiveClone(p) {
  if (isTrue(p.qpo_archived)) return false;
  if (isTrue(p.qpo_trashed_by_architect)) return false;
  return !TERMINAL.includes(p.qpo_status);
}

// Every property blanked on cancellation.
//
// The two enumerations — scopify_day and scopify_slot_times — MUST be ''
// and never a placeholder. HubSpot rejects the ENTIRE payload if any enum
// value falls outside its option list, with no partial success and no
// field-level error, so one bad value silently kills the whole wipe.
const WIPE = {
  scopify_os_password: '',        // sign-in dies immediately
  scopify_portfolio_images: '',
  scopify_hero_image: '',
  scopify_service_prefixes: '',
  scopify_scheduling_url: '',
  scopify_project_types: '',
  scopify_min_budget: '',
  architect_fee_rate: '',
  architect_renewal_months: '',
  architect_services_excluded: '',
  scopify_day: '',                // enumeration
  scopify_slot_times: '',         // enumeration
  scopify_profile_complete: 'false',
  // Belt and braces. match-architects.js:158 and get-slots.js:144 already
  // exclude paused architects, so setting this means a cancelled account
  // drops out of matching even if some later caller forgets to read
  // scopify_account_status.
  scopify_paused: 'true',
};

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  const ok = (b) => ({ statusCode: 200, headers, body: JSON.stringify(b) });
  const bad = (c, error, extra) =>
    ({ statusCode: c, headers, body: JSON.stringify(Object.assign({ error }, extra || {})) });

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return bad(405, 'POST only');
  if (!HUBSPOT_TOKEN) return bad(500, 'Server is not configured. Please contact support@scopifyapp.com.');

  try {
    const { contactId, email, confirmText, contractsDownloaded } = JSON.parse(event.body || '{}');

    if (!contactId) return bad(400, 'contactId required');
    if (!email) return bad(400, 'email required');

    // Typed confirmation. A destructive action gets a deliberate act, not
    // a mis-click on a button that happens to sit under the save control.
    if (String(confirmText || '').trim().toUpperCase() !== 'CANCEL') {
      return bad(400, 'Type CANCEL to confirm.');
    }

    // Acknowledgement, not proof — the server cannot observe a browser print
    // dialog. Its job is to make sure the architect was ASKED before their
    // copies of executed agreements stop being reachable here.
    //
    // Executed contracts live in the Clients tab, where the contract overlay
    // carries Print / Save as PDF. The earlier wording sent architects to a
    // control that did not exist on their side at all — it described the
    // homeowner's contract.html button.
    if (contractsDownloaded !== true) {
      return bad(400, 'Please confirm you have saved any contracts you need to keep. They are in your Clients tab.');
    }

    const cleanEmail = String(email).trim().toLowerCase();

    // ── Confirm the contact, and that it is not already cancelled ──
    let current;
    try {
      const res = await fetch(
        `${HS}/contacts/${contactId}?properties=email,scopify_account_status,scopify_contact_type`,
        { headers: hsHeaders() }
      );
      if (!res.ok) return bad(404, 'Account not found.');
      current = (await res.json()).properties || {};
    } catch (e) {
      console.error('cancel-account contact read failed:', e.message);
      return bad(500, 'Could not read your account. Please contact support@scopifyapp.com.');
    }

    // The caller supplies both id and email; they must agree. Stops a
    // stale or tampered session id wiping somebody else's account.
    if (String(current.email || '').trim().toLowerCase() !== cleanEmail) {
      return bad(403, 'Account mismatch. Please sign in again.');
    }

    if (current.scopify_account_status === 'cancelled') {
      return ok({ success: true, alreadyCancelled: true });
    }

    // ── The gate: no live QPOs ────────────────────────────────
    let activeCount = 0;
    let activeSample = [];
    try {
      const res = await fetch(`${HS}/deals/search`, {
        method: 'POST',
        headers: hsHeaders(),
        body: JSON.stringify({
          filterGroups: [{
            filters: [
              { propertyName: 'qpo_matched_architect', operator: 'EQ', value: cleanEmail },
              { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' },
            ],
          }],
          // Every custom property must be enumerated explicitly. Omitting
          // one returns undefined silently, which here would read as
          // "not archived" and let a live QPO slip through the gate.
          properties: ['qpo_status', 'qpo_archived', 'qpo_trashed_by_architect', 'dealname'],
          limit: 100,
        }),
      });
      if (!res.ok) {
        console.error('cancel-account deal search failed:', res.status, await res.text());
        return bad(500, 'Could not check your active projects. Please contact support@scopifyapp.com.');
      }
      const data = await res.json();
      const active = (data.results || []).filter(d => isActiveClone(d.properties || {}));
      activeCount = active.length;
      activeSample = active.slice(0, 5).map(d => d.properties.dealname || `Deal ${d.id}`);
    } catch (e) {
      console.error('cancel-account deal search error:', e.message);
      return bad(500, 'Could not check your active projects. Please contact support@scopifyapp.com.');
    }

    // Refuse, and say exactly what is blocking. An architect who wants out
    // immediately can pause — that stops new matches at once — then cancel
    // when the last project clears.
    if (activeCount > 0) {
      return bad(409, `You have ${activeCount} active project${activeCount === 1 ? '' : 's'}. Close each one from your dashboard first — your homeowner is told when you do.`, {
        activeCount,
        activeSample,
      });
    }

    // ── Purge hosted images ───────────────────────────────────
    // Best-effort and deliberately non-fatal. See header note on ordering.
    let imagesPurged = null;
    const adminKey = process.env.ADMIN_UPLOAD_KEY;
    if (!adminKey) {
      console.error('cancel-account: ADMIN_UPLOAD_KEY missing — images NOT purged for', contactId);
    } else {
      try {
        const res = await fetch(`${IMAGE_API_BASE}/api/delete-images`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-scopify-admin-key': adminKey,
          },
          body: JSON.stringify({ contactId: String(contactId) }),
        });
        const out = await res.json().catch(() => ({}));
        if (res.ok && out.ok) {
          imagesPurged = out.deleted;
        } else {
          imagesPurged = false;
          console.error('cancel-account: image purge failed for', contactId, res.status, out);
        }
      } catch (e) {
        imagesPurged = false;
        console.error('cancel-account: image purge error for', contactId, e.message);
      }
    }

    // ── Final statement (29 Sep 2026) ─────────────────────────
    // Bills the open cycle up to today, with the $99 prorated to the day,
    // and stops further cycles. Non-fatal for the same reason the image
    // purge is: a billing hiccup must never trap someone in a membership
    // they are leaving. If it fails, the daily billing run sees the
    // cancelled account and closes it from scopify_cancelled_at.
    let billingClosed = null;
    if (adminKey) {
      try {
        const res = await fetch(`${BILLING_API_BASE}/architect-billing-close`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-scopify-admin-key': adminKey },
          body: JSON.stringify({ contactId: String(contactId), email: cleanEmail }),
        });
        const out = await res.json().catch(() => ({}));
        billingClosed = res.ok ? (out.invoiceId || out.skipped || out.off || true) : false;
        if (!res.ok) console.error('cancel-account: final statement failed for', contactId, res.status, out);
      } catch (e) {
        billingClosed = false;
        console.error('cancel-account: final statement error for', contactId, e.message);
      }
    }

    // ── Wipe ──────────────────────────────────────────────────
    const properties = Object.assign({}, WIPE, {
      scopify_account_status: 'cancelled',
      scopify_cancelled_at: new Date().toISOString(),
      scopify_paused_at: Date.now(),
    });

    try {
      const res = await fetch(`${HS}/contacts/${contactId}`, {
        method: 'PATCH',
        headers: hsHeaders(),
        body: JSON.stringify({ properties }),
      });
      if (!res.ok) {
        const detail = await res.text();
        console.error('cancel-account PATCH failed:', res.status, detail);
        return bad(500, 'Could not close your account. Please contact support@scopifyapp.com.');
      }
    } catch (e) {
      console.error('cancel-account PATCH error:', e.message);
      return bad(500, 'Could not close your account. Please contact support@scopifyapp.com.');
    }

    console.log(`Account cancelled: ${cleanEmail} (contact ${contactId}) — images purged: ${imagesPurged} — billing closed: ${billingClosed}`);
    return ok({ success: true, cancelled: true, imagesPurged, billingClosed });

  } catch (err) {
    console.error('cancel-account error:', err.message);
    return bad(500, 'Something went wrong. Please contact support@scopifyapp.com.');
  }
};
