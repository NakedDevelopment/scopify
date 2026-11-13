// billing-status.js
//
// Whether an architect is billed. One function, one rule, one place.
//
// NOTHING CALLS THIS YET. Architect billing — $99/month for funnel access
// and $399 per landed consult in arrears — is not built. create-checkout.js
// and stripe-webhook.js are legacy files from the retired $19.99 era and
// have no callers. This module exists so that when billing IS built, the
// exemption is a function it imports rather than a condition someone
// reinvents at three call sites.
//
// THE RULE, as locked 22 Aug 2026:
//   scopify_beta_tester === 'true'  →  not billed. Anything at all.
//   Everything else                 →  billed normally: month one free,
//                                      anchored on join date, $99/month
//                                      from month two, $399 per landed
//                                      consult in arrears.
//
// The flag is a BILLING EXEMPTION and nothing else. It used to also grant
// exclusive routing — match-architects.js early-returned if any beta
// claimed the homeowner's zip, locking every other architect out of that
// market. That coupling was removed on 22 Aug, because a billing exemption
// deciding who receives work meant the twelve exempt architects would hold
// permanent monopolies while every paying architect was shut out. Do not
// reintroduce it. Matching does not read this flag and must not.
//
// HOW THE EXEMPTION ENDS: manually. There is no date property and no
// automatic expiry. Six months out, the flag is flipped to false on each
// record by hand. With twelve records that is a two-minute job and a stored
// date would be a mechanism nobody maintains.
//
// ⚠️ ONE RECORD MUST NEVER BE FLIPPED — mike@sweebearchitecture.com owns
// the platform and is exempt permanently, not for six months. The flag
// carries two different exemptions with two different end dates, and a
// bulk flip of "all the betas" enrolls the owner in billing. Hence
// OWNER_EMAILS below: it survives the flip either way, so the manual step
// cannot get this wrong.

const OWNER_EMAILS = ['mike@sweebearchitecture.com'];

/**
 * @param {object} contact  HubSpot contact PROPERTIES (not the wrapper).
 *                          Must include scopify_beta_tester and email —
 *                          HubSpot returns only what is asked for, so a
 *                          caller that omits either gets a silent `true`
 *                          from this function and bills an exempt account.
 * @returns {boolean}       true when this architect should be charged.
 */
function isBillable(contact) {
  const props = (contact && contact.properties) || contact || {};

  const email = String(props.email || '').trim().toLowerCase();
  if (OWNER_EMAILS.includes(email)) return false;

  // HubSpot stores booleans as the STRINGS 'true' / 'false' over the API,
  // and returns the property absent entirely when it was never set. Compare
  // to the string; never rely on truthiness, or 'false' bills as exempt.
  return props.scopify_beta_tester !== 'true';
}

/**
 * Why an architect is not being billed. For an invoice line, an internal
 * report, or an answer to "why is this account at zero" six months from now.
 * Returns null when they ARE billable.
 */
function exemptionReason(contact) {
  const props = (contact && contact.properties) || contact || {};
  const email = String(props.email || '').trim().toLowerCase();
  if (OWNER_EMAILS.includes(email)) return 'platform-owner';
  if (props.scopify_beta_tester === 'true') return 'founding-cohort';
  return null;
}

module.exports = { isBillable, exemptionReason, OWNER_EMAILS };
