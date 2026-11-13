// ══════════════════════════════════════════════════════════════
// ARCHITECT-BILLING.JS — every rule and every Stripe call for billing architects
// ══════════════════════════════════════════════════════════════
// Calculator Backend (pre-alpha-scopify-backend): netlify/functions/.
// A library, not an endpoint. Required by:
//   architect-billing-run.js      the daily cycle close
//   architect-billing-close.js    the final statement when an account closes
//   architect-statements.js       My Account → Billing statements
//   architect-billing-webhook.js  payment failed / paid
//   architect-card.js             retrying an unpaid statement on a new card
//   consultation-reminder-sweep.js  records the $199 no-show fee and the $149 credit
//   release-consultation.js       records the $199 second-release fee
//
// ── THE MODEL (locked 29 Sep 2026) ───────────────────────────
//   standard  $99 per 30-day cycle. Consultations free until the FIRST
//             signed contract or the cap (scopify_free_consultations,
//             default 4), whichever comes first; then $399 each.
//             $199 fees apply; earns the $149 credit.
//   special   Same, but the SECOND signed contract or a cap of 8.
//   free      "Free Consults". $99 per cycle only. Never $399, no $199
//             fees, no $149 credit.
//   internal  Never billed.
//
// THE CYCLE starts at the architect's first consultation BOTH parties
// attended (qpo_discovery_held_at), on or after BILLING_EPOCH. It closes
// every 30 days from there, and the $99 bills every cycle whether or not
// anything happened in it, until the account is closed. Closing an account
// mid-cycle bills the $99 prorated to the day.
//
// ── THE MIRROR ───────────────────────────────────────────────
// planOf and the free-consultation terms are ALSO in the OS site's
// billing-plan.js, which drives the Accept labels and the card gate. Two
// sites, two deploys, no shared module. If a rule changes, change both —
// the labels and the invoices must never disagree.
//
// ── WHERE EACH CHARGE COMES FROM ─────────────────────────────
//   $99      Added at the cycle close.
//   $399     Worked out at the close, from the deals: held consultations
//            in date order against the free-consultation terms. Held is a
//            permanent fact on a deal (Both Attended is never overwritten),
//            so it can be counted late.
//   $199     Recorded in Stripe THE MOMENT IT HAPPENS, as a pending invoice
//   -$149    item. An architect no-show's verdict is wiped when scheduling
//            reopens, so it cannot be counted late: by the close there is
//            nothing left on the deal to count. Pending items ride onto the
//            next statement automatically.
//
// A credit bigger than the statement it lands on leaves the statement at
// $0 and the remainder on the architect's Stripe balance, which Stripe
// takes off the next statement by itself. Carried forward, never paid out.
//
// ── THE SWITCH ───────────────────────────────────────────────
// ARCHITECT_BILLING_EPOCH (ISO date) must be set in this site's env or
// nothing is billed: no cycles start, no fees or credits are recorded, no
// statements are closed. Consultations held before it still count toward
// the free-consultation order but are never charged. Set it the day
// billing goes live and leave it.
// ══════════════════════════════════════════════════════════════

const isLive = (process.env.STRIPE_MODE || '').toLowerCase() === 'live';
const stripe = require('../../../../stripe.cjs');

const HUBSPOT_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects';

const DAY = 24 * 60 * 60 * 1000;
const CYCLE_MS = 30 * DAY;
const CURRENCY = 'usd';

const CENTS = {
  os: 9900,          // Scopify OS, per 30-day cycle
  consult: 39900,    // a consultation held after the free period
  fee: 19900,        // architect no-show, or a second release in a cycle
  credit: -14900,    // homeowner no-show courtesy credit
};

const PLANS = ['standard', 'free', 'special', 'internal'];
const DEFAULT_CAP = { standard: 4, special: 8 };
const CONTRACTS_TO_END = { standard: 1, special: 2 };
const HELD = 'Both Attended';
const TZ = 'America/New_York';

// ── HOMEOWNER LIGHTS — MIRRORED (3 Nov 2026) ─────────────────
// Same rules in set-light.js, update-qpo.js (both sites),
// stage-expiry-sweep.js and billing-plan.js (both sites).
//
// A held consultation under the lights is a billable event only when the
// homeowner lit it green or the architect chose Pursue. One the architect
// passed on is not billed, does not use a free consultation and does not
// start the $99 cycle. One still waiting (no answer, or yellow/red with no
// decision) is left off THIS close and picked up by the first close after
// it resolves — it carries no qpo_billed_invoice_id, so nothing is lost.
// HOMEOWNER_LIGHTS_EPOCH unset → every held consultation counts, as before.
function lightsEpoch() {
  const ms = Date.parse(process.env.HOMEOWNER_LIGHTS_EPOCH || '');
  return Number.isFinite(ms) ? ms : null;
}
function lightVerdict(p) {
  const epoch = lightsEpoch();
  const at = toMs(p.qpo_discovery_held_at) || toMs(p.qpo_slot_start_at);
  if (!epoch || !at || at < epoch) return 'counts';
  const decision = p.qpo_architect_light_decision || '';
  if (decision === 'pass') return 'free';
  if (decision === 'pursue') return 'counts';
  if (p.qpo_homeowner_light === 'green') return 'counts';
  return 'pending';
}

// Contact properties every billing path reads. Enumerated once: HubSpot
// returns only what is asked for, and a missing plan reads as standard.
const CONTACT_PROPS = [
  'email', 'firstname', 'lastname', 'company',
  'scopify_account_status', 'scopify_cancelled_at',
  'scopify_billing_plan', 'scopify_free_consultations',
  'scopify_stripe_customer_id', 'scopify_payment_method_id', 'scopify_card_label',
  'scopify_billing_cycle_start', 'scopify_billing_next_close', 'scopify_billing_status',
  'architect_release_count_cycle', 'architect_billing_credit',
];

// ── Switch ────────────────────────────────────────────────────
function billingEpoch() {
  const raw = process.env.ARCHITECT_BILLING_EPOCH;
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

// ── Plans ─────────────────────────────────────────────────────
function planOf(props) {
  const v = String((props && props.scopify_billing_plan) || '').trim().toLowerCase();
  return PLANS.includes(v) ? v : 'standard';   // blank bills as standard
}

// null for plans that never pay $399.
function freeTermsOf(plan, props) {
  if (plan !== 'standard' && plan !== 'special') return null;
  const raw = props && props.scopify_free_consultations;
  const n = raw === undefined || raw === null || raw === '' ? NaN : Number(raw);
  const cap = Number.isFinite(n) && n >= 0 ? Math.floor(n) : DEFAULT_CAP[plan];
  return { cap, contracts: CONTRACTS_TO_END[plan] };
}

// $199 fees and the $149 credit: standard and special only.
const feesApply = (plan) => plan === 'standard' || plan === 'special';

// ── Helpers ───────────────────────────────────────────────────
const toMs = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n;
  const p = Date.parse(v);
  return Number.isFinite(p) ? p : null;
};

const fmtDay = (ms) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' }).format(new Date(ms));
// A cycle's last day is the day BEFORE it closes: Sep 29 – Oct 28, and the
// next one starts Oct 29. A final (cancelled) period ends on the day itself.
const fmtRange = (startMs, endMs, endsThatDay) =>
  `${fmtDay(startMs)} – ${fmtDay(endsThatDay ? endMs : Math.max(startMs, endMs - DAY))}`;

const hsHeaders = () => ({ Authorization: `Bearer ${HUBSPOT_TOKEN}`, 'Content-Type': 'application/json' });

async function hs(path, opts) {
  const res = await fetch(`${HS}${path}`, Object.assign({ headers: hsHeaders() }, opts || {}));
  if (!res.ok) throw new Error(`HubSpot ${(opts && opts.method) || 'GET'} ${path} ${res.status}: ${await res.text()}`);
  return res.status === 204 ? {} : res.json();
}

async function readContact(contactId) {
  const data = await hs(`/contacts/${encodeURIComponent(contactId)}?properties=${CONTACT_PROPS.join(',')}`);
  return { id: String(data.id), props: data.properties || {} };
}

async function findContact(email) {
  const data = await hs('/contacts/search', {
    method: 'POST',
    body: JSON.stringify({
      filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: String(email || '').trim().toLowerCase() }] }],
      properties: CONTACT_PROPS,
      limit: 1,
    }),
  });
  const hit = data.results && data.results[0];
  return hit ? { id: String(hit.id), props: hit.properties || {} } : null;
}

async function patchContact(contactId, properties) {
  return hs(`/contacts/${encodeURIComponent(contactId)}`, { method: 'PATCH', body: JSON.stringify({ properties }) });
}

async function patchDeal(dealId, properties) {
  return hs(`/deals/${encodeURIComponent(dealId)}`, { method: 'PATCH', body: JSON.stringify({ properties }) });
}

// Every clone deal for one architect with what billing needs. Paged: an
// architect with more than 100 clones must not get free consultations
// because the search stopped at page one.
async function dealsFor(email) {
  const clean = String(email || '').trim().toLowerCase();
  const out = [];
  let after;
  for (let page = 0; page < 30; page++) {
    const data = await hs('/deals/search', {
      method: 'POST',
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: 'qpo_matched_architect', operator: 'EQ', value: clean },
          { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' },
        ] }],
        properties: [
          'qpo_consult_outcome', 'qpo_discovery_held_at', 'qpo_slot_start_at',
          'qpo_homeowner_signed_at', 'qpo_billed_invoice_id',
          // Homeowner lights (3 Nov 2026) — see lightVerdict.
          'qpo_homeowner_light', 'qpo_architect_light_decision',
        ],
        limit: 100,
        ...(after ? { after } : {}),
      }),
    });
    for (const d of data.results || []) out.push({ id: String(d.id), p: d.properties || {} });
    after = data.paging && data.paging.next && data.paging.next.after;
    if (!after) break;
  }
  return out;
}

// Held consultations in date order, each marked chargeable or free.
//
// The k-th held consultation (0-based) is free while k < cap AND fewer
// than `contracts` contracts had been signed before it was held. A
// contract signed AFTER a consultation doesn't reach back and bill it.
//
// Before BILLING_EPOCH: counted in the order, never charged.
function classifyHeld(deals, plan, props) {
  const terms = freeTermsOf(plan, props);
  const epoch = billingEpoch();
  const signedAts = deals.map(d => toMs(d.p.qpo_homeowner_signed_at)).filter(Boolean).sort((a, b) => a - b);
  const held = deals
    .filter(d => d.p.qpo_consult_outcome === HELD)
    // Only consultations that count go into the order (3 Nov 2026). A pass
    // never uses a free slot; a pending one joins the order once resolved.
    .filter(d => lightVerdict(d.p) === 'counts')
    .map(d => ({
      dealId: d.id,
      // held_at is stamped when the call ends; the slot start stands in for
      // a call still in progress, so it is never missing from the order.
      at: toMs(d.p.qpo_discovery_held_at) || toMs(d.p.qpo_slot_start_at),
      billedInvoiceId: d.p.qpo_billed_invoice_id || '',
      closed: !!toMs(d.p.qpo_discovery_held_at),
    }))
    .filter(h => h.at)
    .sort((a, b) => (a.at - b.at) || (a.dealId < b.dealId ? -1 : 1));

  held.forEach((h, k) => {
    const signedBefore = signedAts.filter(t => t < h.at).length;
    const free = !terms || (k < terms.cap && signedBefore < terms.contracts);
    h.index = k;
    h.chargeable = !free && !!epoch && h.at >= epoch;
  });
  return held;
}

// ── Stripe: fees and credits, recorded as they happen ─────────
async function recordLine({ email, kind, dealId, at }) {
  if (!billingEpoch()) return { recorded: false, reason: 'billing-off' };
  const contact = await findContact(email);
  if (!contact) return { recorded: false, reason: 'no-contact' };
  const plan = planOf(contact.props);
  if (!feesApply(plan)) return { recorded: false, reason: `plan:${plan}` };
  const customer = contact.props.scopify_stripe_customer_id;
  if (!customer) {
    // Should not happen — a card is required before the first acceptance.
    console.error(`BILLING: ${kind} for ${email} on deal ${dealId} NOT RECORDED — no Stripe customer. RESOLVE BY HAND.`);
    return { recorded: false, reason: 'no-customer' };
  }
  const when = at || Date.now();
  const spec = {
    'architect-no-show': { amount: CENTS.fee, description: `Missed consultation fee · ${fmtDay(when)}` },
    'second-release': { amount: CENTS.fee, description: `Second release this cycle · ${fmtDay(when)}` },
    'homeowner-no-show-credit': { amount: CENTS.credit, description: `Homeowner no-show credit · ${fmtDay(when)}` },
  }[kind];
  if (!spec) throw new Error(`recordLine: unknown kind ${kind}`);

  // One per deal per event. A retried sweep pass must not record it twice.
  const key = `arch-${kind}-${dealId}-${when}`;
  const item = await stripe.invoiceItems.create({
    customer,
    amount: spec.amount,
    currency: CURRENCY,
    description: spec.description,
    metadata: { purpose: 'architect-billing', kind, dealId: String(dealId || ''), hubspotContactId: contact.id, line_key: key },
  }, { idempotencyKey: key });
  console.log(`BILLING: ${kind} recorded for ${email} (deal ${dealId}) → ${item.id} ${spec.amount}`);
  return { recorded: true, itemId: item.id, plan };
}

const recordArchitectNoShowFee = (email, dealId, at) => recordLine({ email, kind: 'architect-no-show', dealId, at });
const recordSecondReleaseFee = (email, dealId, at) => recordLine({ email, kind: 'second-release', dealId, at });
const recordHomeownerNoShowCredit = (email, dealId, at) => recordLine({ email, kind: 'homeowner-no-show-credit', dealId, at });

// ── The statement for one period ──────────────────────────────
// Lines this close ADDS to the invoice. Pending fees and credits are not
// here: Stripe pulls them onto the invoice itself.
function closeLines({ contact, plan, held, periodStart, periodEnd, final, cycleStarted }) {
  const lines = [];
  if (plan !== 'internal' && cycleStarted) {
    const full = periodEnd - periodStart >= CYCLE_MS - 60 * 1000;
    const amount = final && !full
      ? Math.max(0, Math.round(CENTS.os * (periodEnd - periodStart) / CYCLE_MS))
      : CENTS.os;
    if (amount > 0) {
      lines.push({
        key: `os-${periodEnd}`,
        amount,
        description: `Scopify OS · ${fmtRange(periodStart, periodEnd, final && !full)}${final && !full ? ' (prorated)' : ''}`,
      });
    }
  }
  // Every chargeable consultation held before the close and not yet on a
  // statement — including any a failed earlier run missed.
  for (const h of held) {
    if (!h.chargeable || h.billedInvoiceId || h.at >= periodEnd || !h.closed) continue;
    lines.push({
      key: `consult-${h.dealId}`,
      amount: CENTS.consult,
      description: `Consultation · ${fmtDay(h.at)}`,
      dealId: h.dealId,
    });
  }
  // Credit recorded on the contact before billing existed.
  const legacy = Number(contact.props.architect_billing_credit) || 0;
  if (legacy > 0 && feesApply(plan)) {
    lines.push({ key: `legacy-credit-${periodEnd}`, amount: -Math.round(legacy * 100), description: 'Homeowner no-show credit (earlier)', legacyCredit: true });
  }
  return lines;
}

async function findPeriodInvoice(customer, periodEnd) {
  const list = await stripe.invoices.list({ customer, limit: 20 });
  return (list.data || []).find(inv => inv.metadata
    && inv.metadata.purpose === 'architect-billing'
    && inv.metadata.scopify_period_end === String(periodEnd)) || null;
}

// Close one period for one architect: build the invoice, finalize it,
// charge the card, stamp the deals, move the contact to the next cycle.
//
// Safe to run twice. An invoice already finalized for this period is not
// rebuilt; a draft left by a crashed run is finished, not duplicated.
async function closePeriod({ contact, periodStart, periodEnd, final, cycleStarted }) {
  const props = contact.props;
  const plan = planOf(props);
  const email = String(props.email || '').toLowerCase();
  const result = { contactId: contact.id, email, plan, periodStart, periodEnd, final: !!final };

  const nextProps = {
    architect_release_count_cycle: '0',
    scopify_billing_next_close: final ? '' : String(periodEnd + CYCLE_MS),
  };

  if (plan === 'internal') {
    await patchContact(contact.id, nextProps);
    return Object.assign(result, { skipped: 'internal' });
  }

  const customer = props.scopify_stripe_customer_id;
  if (!customer) {
    console.error(`BILLING: ${email} has a cycle to close but no Stripe customer. Cycle left open — RESOLVE BY HAND.`);
    return Object.assign(result, { error: 'no-customer' });
  }

  const deals = await dealsFor(email);
  const held = classifyHeld(deals, plan, props);
  const lines = closeLines({ contact, plan, held, periodStart, periodEnd, final, cycleStarted });

  let inv = await findPeriodInvoice(customer, periodEnd);

  if (!inv) {
    // Nothing to add and nothing pending: no statement. Happens on a final
    // close for an architect whose cycle never started.
    const pending = await stripe.invoiceItems.list({ customer, pending: true, limit: 1 });
    if (!lines.length && !(pending.data || []).length) {
      await patchContact(contact.id, nextProps);
      return Object.assign(result, { skipped: 'nothing-to-bill' });
    }
    inv = await stripe.invoices.create({
      customer,
      collection_method: 'charge_automatically',
      auto_advance: false,   // finalized below, once every line is on it
      pending_invoice_items_behavior: 'include',
      description: `Scopify statement · ${fmtRange(periodStart, periodEnd, !!final)}`,
      metadata: {
        purpose: 'architect-billing',
        hubspotContactId: contact.id,
        scopify_period_start: String(periodStart),
        scopify_period_end: String(periodEnd),
        final: final ? 'true' : 'false',
      },
    }, { idempotencyKey: `arch-inv-${contact.id}-${periodEnd}` });
  }

  if (inv.status === 'draft') {
    const existing = await stripe.invoices.listLineItems(inv.id, { limit: 100 });
    const have = new Set((existing.data || []).map(l => l.metadata && l.metadata.line_key).filter(Boolean));
    for (const line of lines) {
      if (have.has(line.key)) continue;
      await stripe.invoiceItems.create({
        customer,
        invoice: inv.id,
        amount: line.amount,
        currency: CURRENCY,
        description: line.description,
        metadata: { purpose: 'architect-billing', line_key: line.key, dealId: line.dealId || '', hubspotContactId: contact.id },
      }, { idempotencyKey: `arch-line-${inv.id}-${line.key}` });
    }
    inv = await stripe.invoices.finalizeInvoice(inv.id, { auto_advance: true });
  }

  // Charge now rather than wait for Stripe's hour. A decline is not an
  // error here: the invoice stays open, Smart Retries take over, and the
  // webhook moves the architect to past due.
  if (inv.status === 'open' && inv.amount_due > 0 && !inv.attempted) {
    try {
      inv = await stripe.invoices.pay(inv.id);
    } catch (e) {
      console.warn(`BILLING: first charge declined for ${email} on ${inv.id}: ${e.message}`);
    }
  }

  // Stamp the consultations this statement carried, from the invoice
  // itself so a re-run after a crash stamps the same set.
  const finalLines = await stripe.invoices.listLineItems(inv.id, { limit: 100 });
  const consultDeals = new Set((finalLines.data || [])
    .map(l => (l.metadata && l.metadata.line_key) || '')
    .filter(k => k.startsWith('consult-'))
    .map(k => k.slice('consult-'.length)));
  for (const dealId of consultDeals) {
    try { await patchDeal(dealId, { qpo_billed_invoice_id: inv.id }); }
    catch (e) { console.error(`BILLING: could not stamp deal ${dealId} with ${inv.id}: ${e.message}`); }
  }

  if (lines.some(l => l.legacyCredit)) nextProps.architect_billing_credit = '0';
  await patchContact(contact.id, nextProps);

  console.log(`BILLING: closed ${email} ${fmtRange(periodStart, periodEnd)} → ${inv.id} ${inv.status} $${(inv.total / 100).toFixed(2)}`);
  return Object.assign(result, { invoiceId: inv.id, status: inv.status, total: inv.total, amountDue: inv.amount_due });
}

// ── Cycle start ───────────────────────────────────────────────
// The first consultation both parties attended, on or after the epoch.
// Returns the start in ms, or null when there is none yet.
function firstBillableHeld(held) {
  const epoch = billingEpoch();
  if (!epoch) return null;
  const first = held.find(h => h.closed && h.at >= epoch);
  return first ? first.at : null;
}

async function startCycleIfDue(contact) {
  const props = contact.props;
  if (toMs(props.scopify_billing_cycle_start)) return { started: false, reason: 'already' };
  const plan = planOf(props);
  if (plan === 'internal') return { started: false, reason: 'internal' };
  if (props.scopify_account_status === 'cancelled') return { started: false, reason: 'cancelled' };
  const deals = await dealsFor(props.email);
  const start = firstBillableHeld(classifyHeld(deals, plan, props));
  if (!start) return { started: false, reason: 'no-held' };
  await patchContact(contact.id, {
    scopify_billing_cycle_start: String(start),
    scopify_billing_next_close: String(start + CYCLE_MS),
  });
  console.log(`BILLING: cycle started for ${props.email} at ${new Date(start).toISOString()}`);
  return { started: true, start };
}

// ── Final close (account closed) ──────────────────────────────
async function closeAccount(contact, at) {
  const props = contact.props;
  const endAt = at || Date.now();
  const nextClose = toMs(props.scopify_billing_next_close);
  const cycleStarted = !!toMs(props.scopify_billing_cycle_start) && !!nextClose;
  const periodStart = cycleStarted ? nextClose - CYCLE_MS : endAt;
  // A close after the scheduled close (the daily run was late) bills the
  // full cycle that already ended first, then the partial one.
  if (cycleStarted && endAt >= nextClose) {
    await closePeriod({ contact, periodStart, periodEnd: nextClose, final: false, cycleStarted });
    const again = await readContact(contact.id);
    return closeAccount(again, endAt);
  }
  return closePeriod({ contact, periodStart, periodEnd: endAt, final: true, cycleStarted });
}

// ── Statements view ───────────────────────────────────────────
function statusOf(inv) {
  if (inv.status === 'paid') return 'paid';
  if (inv.status === 'void') return 'void';
  if (inv.status === 'uncollectible') return 'past-due';
  if (inv.status === 'open') {
    if (!inv.attempted) return 'due';
    return inv.next_payment_attempt ? 'retrying' : 'past-due';
  }
  return inv.status;
}

async function statementsFor(contact) {
  const props = contact.props;
  const plan = planOf(props);
  const customerId = props.scopify_stripe_customer_id || '';
  const out = {
    plan,
    status: props.scopify_billing_status || 'current',
    billingOn: !!billingEpoch(),
    cycle: null,
    current: null,
    creditBalance: 0,
    statements: [],
  };

  const start = toMs(props.scopify_billing_cycle_start);
  const nextClose = toMs(props.scopify_billing_next_close);
  if (start && nextClose && plan !== 'internal') {
    out.cycle = { start: nextClose - CYCLE_MS, end: nextClose, label: fmtRange(nextClose - CYCLE_MS, nextClose), closesOn: fmtDay(nextClose) };
  }

  if (!customerId) return out;

  let customer = null;
  try { customer = await stripe.customers.retrieve(customerId); } catch (e) { customer = null; }
  if (!customer || customer.deleted) return out;
  // Stripe balance: negative is money owed TO the architect.
  out.creditBalance = customer.balance < 0 ? -customer.balance : 0;

  const invoices = await stripe.invoices.list({ customer: customerId, limit: 24 });
  out.statements = (invoices.data || [])
    .filter(inv => inv.metadata && inv.metadata.purpose === 'architect-billing' && inv.status !== 'draft')
    .map(inv => {
      const ps = Number(inv.metadata.scopify_period_start) || null;
      const pe = Number(inv.metadata.scopify_period_end) || null;
      return {
        id: inv.id,
        number: inv.number || '',
        date: (inv.status_transitions && inv.status_transitions.finalized_at ? inv.status_transitions.finalized_at : inv.created) * 1000,
        period: ps && pe ? fmtRange(ps, pe, inv.metadata.final === 'true') : '',
        total: inv.total,
        amountDue: inv.amount_due,
        amountRemaining: inv.amount_remaining,
        status: statusOf(inv),
        hostedUrl: inv.hosted_invoice_url || '',
        pdfUrl: inv.invoice_pdf || '',
      };
    });

  // This cycle so far: what the next statement would carry if it closed now.
  if (plan !== 'internal') {
    const lines = [];
    if (out.cycle) lines.push({ description: `Scopify OS · ${out.cycle.label}`, amount: CENTS.os, kind: 'os' });
    if (out.cycle || feesApply(plan)) {
      const deals = await dealsFor(props.email);
      const held = classifyHeld(deals, plan, props);
      for (const h of held) {
        if (!h.chargeable || h.billedInvoiceId || !h.closed) continue;
        lines.push({ description: `Consultation · ${fmtDay(h.at)}`, amount: CENTS.consult, kind: 'consult' });
      }
    }
    const pending = await stripe.invoiceItems.list({ customer: customerId, pending: true, limit: 100 });
    for (const it of pending.data || []) {
      if (!it.metadata || it.metadata.purpose !== 'architect-billing') continue;
      lines.push({ description: it.description || '', amount: it.amount, kind: it.metadata.kind || 'item' });
    }
    const legacy = Number(props.architect_billing_credit) || 0;
    if (legacy > 0 && feesApply(plan)) lines.push({ description: 'Homeowner no-show credit (earlier)', amount: -Math.round(legacy * 100), kind: 'credit' });
    const subtotal = lines.reduce((s, l) => s + l.amount, 0);
    out.current = {
      lines,
      subtotal,
      estimatedTotal: Math.max(0, subtotal - out.creditBalance),
    };
  }
  return out;
}

// Open architect-billing invoices for a customer, oldest first.
async function openInvoices(customerId) {
  if (!customerId) return [];
  const list = await stripe.invoices.list({ customer: customerId, status: 'open', limit: 20 });
  return (list.data || [])
    .filter(inv => inv.metadata && inv.metadata.purpose === 'architect-billing')
    .sort((a, b) => a.created - b.created);
}

// The contact's billing status, recomputed from Stripe's facts rather than
// from whichever webhook arrived last.
async function recomputeStatus(customerId) {
  const open = await openInvoices(customerId);
  const tried = open.filter(inv => inv.attempted && inv.amount_remaining > 0);
  if (!tried.length) return 'current';
  // Retries exhausted on any of them → Accept pauses.
  return tried.some(inv => !inv.next_payment_attempt) ? 'on_hold' : 'past_due';
}

module.exports = {
  stripe, isLive, CENTS, CYCLE_MS, DAY, PLANS,
  billingEpoch, planOf, freeTermsOf, feesApply, toMs, fmtDay, fmtRange,
  readContact, findContact, patchContact, patchDeal, dealsFor, classifyHeld,
  recordArchitectNoShowFee, recordSecondReleaseFee, recordHomeownerNoShowCredit,
  closeLines, closePeriod, startCycleIfDue, firstBillableHeld, closeAccount, lightVerdict,
  statementsFor, openInvoices, recomputeStatus, statusOf,
  CONTACT_PROPS,
};
