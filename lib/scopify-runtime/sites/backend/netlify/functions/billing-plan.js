// ══════════════════════════════════════════════════════════════
// BILLING-PLAN.JS — who pays what, and when a card is needed
// ══════════════════════════════════════════════════════════════
// MIRRORED FILE (5 Oct 2026): identical copies in BOTH repos' netlify/
// functions. The Calculator Backend copy exists only because its mirror of
// update-qpo.js requires this file and the build fails without it; billing
// itself never runs there. Edit both copies together.
// Read by update-qpo.js (the Accept gate) and get-qpos.js (the
// dashboard's labels), so the number an architect is shown and the number
// the server enforces come from one function and cannot disagree.
//
// ── THE FOUR PLANS (contact.scopify_billing_plan; rules locked 29 Sep 2026) ──
//   Every plan except internal pays the $99/month Scopify OS subscription.
//   The 30-day cycle starts at the architect's first consultation and the
//   $99 bills in arrears at each cycle close.
//
//   standard  Consultations free until the FIRST signed contract or the
//             consultation cap (scopify_free_consultations, default 4),
//             whichever comes first; then $399 per consultation held.
//             Pays the $199 no-show / second-release fees, earns the $149
//             homeowner no-show credit. BLANK READS AS STANDARD, so an
//             untagged contact is billed rather than silently comped.
//   special   Same, but free until the SECOND signed contract or a cap of
//             8 (scopify_free_consultations, set per architect).
//   free      Architect-facing name "Free Consults". Pays the $99 only:
//             never $399, no $199 fees, no $149 credit.
//   internal  Never billed. Mike's own account and test accounts.
//
// A signed contract ends the free period because it is the proof Scopify
// delivered; the cap stops an architect who never converts — or who takes
// a first client off-platform — from consulting free indefinitely.
//
// ── "USED" IS COUNTED FROM THE DEALS, NOT STORED ─────────────
// A counter on the contact would have to be incremented by every path that
// accepts, adjudicates, releases or archives, and the first path that
// forgot would leave it wrong forever. The deals already record the facts.
//
//   held     qpo_consult_outcome = 'Both Attended'. The billable event.
//            Homeowner no-shows, architect no-shows and cancellations do
//            NOT use an allowance: nothing was delivered.
//   pending  Accepted and not yet adjudicated: still in scheduling or
//            scheduled, not archived, trashed or declined. Counted so an
//            architect cannot accept six consultations at once on a
//            one-consultation allowance and have five of them become free.
//
// A pending consultation that later dies (homeowner never books) drops out
// of the count on its own the next time anyone reads it.
//
// ── THE GATE ─────────────────────────────────────────────────
// A card is needed before an architect's FIRST acceptance, on every plan
// except internal: the $99 always follows their first consultation, and a
// $199 fee can land before any consultation is charged.
//
// And no acceptance at all while a statement is ON HOLD — Stripe's retries
// ran out on it. The statements themselves are built and charged on the
// Calculator Backend (architect-billing.js), which mirrors planOf and the
// free-consultation terms below. Change a rule in both.
// ══════════════════════════════════════════════════════════════

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects';

const PLANS = ['standard', 'free', 'special', 'internal'];
const HELD = 'Both Attended';

// ── HOMEOWNER LIGHTS — MIRRORED (3 Nov 2026) ─────────────────
// Same rules in architect-billing.js, set-light.js, update-qpo.js and
// stage-expiry-sweep.js. A held consultation the architect passed on uses
// no allowance; one still waiting on the light or on the architect's
// Pursue/Pass counts as PENDING, so the cap holds while it is open.
// HOMEOWNER_LIGHTS_EPOCH must be set on BOTH sites, to the same value.
function toMsLight(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n;
  const d = Date.parse(v);
  return Number.isFinite(d) ? d : null;
}
function lightVerdict(p) {
  const epoch = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
  const at = toMsLight(p.qpo_discovery_held_at) || toMsLight(p.qpo_slot_start_at);
  if (!Number.isFinite(epoch) || !at || at < epoch) return 'counts';
  const decision = p.qpo_architect_light_decision || '';
  if (decision === 'pass') return 'free';
  if (decision === 'pursue') return 'counts';
  if (p.qpo_homeowner_light === 'green') return 'counts';
  return 'pending';
}
const PENDING_STAGES = new Set(['scheduling-discovery', 'scheduled-discovery']);

const hsHeaders = () => ({
  Authorization: `Bearer ${HUBSPOT_TOKEN}`,
  'Content-Type': 'application/json',
});

function planOf(props) {
  const v = String((props && props.scopify_billing_plan) || '').trim().toLowerCase();
  return PLANS.includes(v) ? v : 'standard';
}

// Free-consultation terms per plan. cap = consultations free at most;
// contracts = signed contracts that end the free period early.
const DEFAULT_CAP = { standard: 4, special: 8 };
const CONTRACTS_TO_END = { standard: 1, special: 2 };

function freeTermsOf(plan, props) {
  if (plan === 'internal' || plan === 'free') return null;   // never $399
  const raw = props && props.scopify_free_consultations;
  const n = raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
  const cap = Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_CAP[plan];
  return { cap, contracts: CONTRACTS_TO_END[plan] };
}

function isTrue(v) { return v === true || v === 'true'; }

// Held and pending consultations for one architect, optionally leaving one
// deal out (the one being accepted right now).
async function usageFor(email, excludeDealId) {
  const clean = String(email || '').trim().toLowerCase();
  let held = 0, pending = 0, signed = 0, after;
  // Paged. An architect with more than 100 clones must not quietly get
  // free consultations because the search stopped at page one.
  for (let page = 0; page < 20; page++) {
    const res = await fetch(`${HS}/deals/search`, {
      method: 'POST',
      headers: hsHeaders(),
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: 'qpo_matched_architect', operator: 'EQ', value: clean },
          { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' },
        ] }],
        // Every property enumerated: HubSpot returns only what is asked for,
        // and a missing outcome would read as "never held".
        properties: [
          'qpo_consult_outcome', 'qpo_accepted_at', 'qpo_workflow_stage',
          'qpo_status', 'qpo_archived', 'qpo_trashed_by_architect',
          // The signature stamp — the same key get-qpos.js gates contact
          // release on. A signed contract ends the free period.
          'qpo_homeowner_signed_at',
          // Homeowner lights (3 Nov 2026) — see lightVerdict.
          'qpo_discovery_held_at', 'qpo_slot_start_at',
          'qpo_homeowner_light', 'qpo_architect_light_decision',
        ],
        limit: 100,
        ...(after ? { after } : {}),
      }),
    });
    if (!res.ok) throw new Error(`deal search ${res.status}: ${await res.text()}`);
    const data = await res.json();
    for (const d of data.results || []) {
      if (excludeDealId && String(d.id) === String(excludeDealId)) continue;
      const p = d.properties || {};
      if (p.qpo_homeowner_signed_at) signed++;
      if (p.qpo_consult_outcome === HELD) {
        const v = lightVerdict(p);
        if (v === 'counts') held++;
        else if (v === 'pending') pending++;
        continue;                                       // 'free': a pass uses nothing
      }
      if (p.qpo_consult_outcome) continue;             // adjudicated, not held
      if (!p.qpo_accepted_at) continue;                // never accepted
      if (isTrue(p.qpo_archived) || isTrue(p.qpo_trashed_by_architect)) continue;
      if (p.qpo_status === 'declined' || p.qpo_status === 'archived') continue;
      if (PENDING_STAGES.has(p.qpo_workflow_stage || '')) pending++;
    }
    after = data.paging && data.paging.next && data.paging.next.after;
    if (!after) break;
  }
  return { held, pending, signed };
}

async function contactByEmail(email) {
  const res = await fetch(`${HS}/contacts/search`, {
    method: 'POST',
    headers: hsHeaders(),
    body: JSON.stringify({
      filterGroups: [{ filters: [
        { propertyName: 'email', operator: 'EQ', value: String(email || '').trim().toLowerCase() },
      ] }],
      properties: [
        'scopify_billing_plan', 'scopify_free_consultations',
        'scopify_payment_method_id', 'scopify_card_label',
        // Set by the Calculator Backend's architect-billing-webhook.js:
        // current | past_due | on_hold (29 Sep 2026).
        'scopify_billing_status',
      ],
      limit: 1,
    }),
  });
  if (!res.ok) throw new Error(`contact search ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const hit = data.results && data.results[0];
  return hit ? hit.properties || {} : null;
}

// Everything the dashboard and the gate need, in one shape.
//   excludeDealId: leave the deal being accepted out of the count.
async function billingState(email, excludeDealId) {
  const props = await contactByEmail(email);
  if (!props) return null;
  const plan = planOf(props);
  const terms = freeTermsOf(plan, props);
  const { held, pending, signed } = plan === 'internal'
    ? { held: 0, pending: 0, signed: 0 }
    : await usageFor(email, excludeDealId);
  const used = held + pending;
  const cardOnFile = !!String(props.scopify_payment_method_id || '').trim();
  const billingStatus = ['past_due', 'on_hold'].includes(props.scopify_billing_status)
    ? props.scopify_billing_status : 'current';
  // Over when enough contracts are signed or the cap is reached. Pending
  // consultations count toward the cap, so six can't be accepted at once
  // on a four-consultation allowance.
  const freeOver = terms ? (signed >= terms.contracts || used >= terms.cap) : null;
  return {
    plan,
    // null for plans that never pay $399.
    allowance: terms ? terms.cap : null,
    contractsToEnd: terms ? terms.contracts : null,
    signed,
    held,
    pending,
    used,
    remaining: terms ? (freeOver ? 0 : Math.max(0, terms.cap - used)) : null,
    freeOver,
    cardOnFile,
    cardLabel: props.scopify_card_label || '',
    needsCardToAccept: plan !== 'internal' && !cardOnFile,
    // Unpaid statement. past_due: Stripe is still retrying, the dashboard
    // shows a banner. on_hold: retries ran out, and Accept is paused until
    // the statement is paid or the card replaced (locked 29 Sep 2026).
    billingStatus,
    paymentHold: plan !== 'internal' && billingStatus === 'on_hold',
  };
}

module.exports = { billingState, planOf, freeTermsOf, usageFor, lightVerdict, PLANS };
