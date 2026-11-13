// ══════════════════════════════════════════════════════════════
// COST-AUDIT.JS — design-phase cost audits (16 Oct 2026)
// ══════════════════════════════════════════════════════════════
// After a homeowner signs, the architect keeps designing, and the scope
// moves. A cost audit is a numbered, dated, FROZEN snapshot of that
// scope priced by the same engine as the QPO, built in audit-editor.html.
//
// ARCHITECT-ONLY (decided 16 Oct 2026). Cost audits are a service the
// architect provides under their own contract, so Scopify never sends
// them to the homeowner and the homeowner side of the app never shows
// them. Finalizing freezes the audit and gives the architect a printable
// copy (audit-print.html) to send however they choose. Several can be
// built side by side — one per plan option — each started from the
// contract or from any earlier audit.
//
// WHAT IT IS NOT: an amendment. The signed contract, its scope and its
// fee are never written by anything in this file. The only HubSpot write
// is none at all — audits live in Netlify Blobs, because a full priced
// snapshot per audit outgrows a deal property within a handful of them.
//
// ── Storage (store "cost-audits", strong consistency) ─────────
//   <dealId>/draft        the architect's working copy, autosaved
//   <dealId>/index        [{ n, label, issuedAt, lowEnd, total }] oldest first
//   <dealId>/audit-<n>    one issued audit, never rewritten
//
// ── Rules (decided 16 Oct 2026) ──────────────────────────────
//   • Number is automatic (1, 2, 3 …); the label is the architect's own
//     free text ("SK5") and shows beside it.
//   • Catalogue scope only — no allowances, no typed dollar figures.
//     priceScope refuses a dollars payload like update-scope does.
//   • The audit stands alone: the printable copy carries no comparison.
//     The editor shows the architect the change privately.
//   • Fee: shown ONLY when the audit's construction cost (low end) is
//     below the contract's. Then the fee at the audit's cost is shown
//     beside the contract fee. Never shown when equal or higher.
//
// ── Auth ─────────────────────────────────────────────────────
// Architect calls carry `email`, which must equal qpo_matched_architect —
// the same gate as get-qpo-detail and update-scope. There is no
// unauthenticated view.
// ══════════════════════════════════════════════════════════════

const { getStore, connectLambda } = require('@netlify/blobs');
const QpoCost = require('./qpo-cost');
const ScopifyData = require('./scopify-data-additions');

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN || process.env.HUBSPOT_ACCESS_TOKEN;
const HS_BASE = 'https://api.hubapi.com/crm/v3/objects/deals';
const MAX_LABEL = 40;
const MAX_NOTE = 600;

const DEAL_PROPS = [
  'qpo_status', 'qpo_archived', 'qpo_matched_architect',
  'qpo_homeowner_name', 'qpo_cosigner_name', 'qpo_homeowner_email',
  'qpo_homeowner_address', 'homeowner_city', 'homeowner_state', 'qpo_homeowner_zip',
  'qpo_form_data', 'qpo_fee_rate',
  'qpo_low_end_cost_snapshot', 'qpo_low_end_cost',
  'architect_fee_total_snapshot', 'architect_fee_total',
  'qpo_signed_at',
];

function hsHeaders() {
  return { Authorization: `Bearer ${HUBSPOT_TOKEN}`, 'Content-Type': 'application/json' };
}

async function fetchDeal(dealId) {
  const qs = encodeURIComponent(DEAL_PROPS.join(','));
  const res = await fetch(`${HS_BASE}/${dealId}?properties=${qs}`, { headers: hsHeaders() });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Deal fetch failed (${res.status})`);
  const data = await res.json();
  return data.properties || {};
}

async function lookupArchitect(email) {
  const out = { name: email || '', firm: '' };
  if (!email) return out;
  try {
    const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts/search', {
      method: 'POST',
      headers: hsHeaders(),
      body: JSON.stringify({
        filterGroups: [{ filters: [
          { propertyName: 'email', operator: 'EQ', value: String(email).trim().toLowerCase() },
        ] }],
        properties: ['firstname', 'lastname', 'company'],
        limit: 1,
      }),
    });
    const data = await res.json();
    const c = data.results && data.results[0] && data.results[0].properties;
    if (c) {
      out.name = [c.firstname, c.lastname].filter(Boolean).join(' ') || email;
      out.firm = c.company || '';
    }
  } catch (e) {
    console.error('cost-audit lookupArchitect failed:', e.message);
  }
  return out;
}

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function cleanText(v, max) {
  return String(v == null ? '' : v).replace(/\r\n/g, '\n').replace(/[ \t]+/g, ' ').trim().slice(0, max);
}

function parseFormData(p) {
  try { return JSON.parse(p.qpo_form_data || '{}') || {}; } catch (e) { return {}; }
}

// The contract's numbers, frozen at issue. Snapshot first; the live
// fields cover deals that converted before snapshots existed.
function contractNumbers(p) {
  const lowEnd = num(p.qpo_low_end_cost_snapshot) ?? num(p.qpo_low_end_cost);
  const rate = num(p.qpo_fee_rate);
  let fee = num(p.architect_fee_total_snapshot) ?? num(p.architect_fee_total);
  if (fee === null && lowEnd !== null && rate !== null) fee = QpoCost.computeFee(lowEnd, rate);
  return { lowEnd, fee, rate };
}

// Fee shown only when the audit comes in BELOW the contract.
function feeBlock(auditLowEnd, contract) {
  if (contract.lowEnd === null || contract.fee === null || contract.rate === null) return null;
  if (!(auditLowEnd < contract.lowEnd)) return null;
  const adjusted = QpoCost.computeFee(auditLowEnd, contract.rate);
  if (adjusted === null) return null;
  return {
    contractLowEnd: contract.lowEnd,
    contractFee: contract.fee,
    rate: contract.rate,
    adjustedFee: adjusted,
  };
}

function identity(p) {
  return {
    name: p.qpo_homeowner_name || '',
    cosigner: p.qpo_cosigner_name || '',
    address: p.qpo_homeowner_address || '',
    city: p.homeowner_city || '',
    state: p.homeowner_state || '',
    zip: p.qpo_homeowner_zip || '',
  };
}

// ── Take-offs (16 Oct 2026) ──────────────────────────────────
// At audit time there are real floor plans, so the architect can enter
// each room's area as drawn ("take-off", sf). A room's priced area is
// otherwise EMERGENT — its features plus the 12 sf doorway allowance —
// so the two will differ:
//
//   take-off ≥ feature area  → the difference becomes "Add more breathing
//     space to this room; 3×7 feet" (21 sf each), rounded UP to the
//     nearest half increment. Any breathing space added by hand is
//     replaced: the drawing is the authority once it exists.
//   take-off < feature area  → the room is priced at the take-off — the
//     LESSER of the two. Built-ins come in 24-inch increments, so a drawn
//     5-foot wet bar in a 3-foot-deep alcove can legitimately be smaller
//     than its features add up to (a 12-inch increment was discussed and
//     deferred). Done by scaling the room's area-priced cost by
//     take-off ÷ feature area; the plumbing stack allowance is flat and
//     is not scaled.
//
// Mirrored exactly in audit-editor.html (applyTakeoff / priceSpace) so the
// number on screen is the number issued. Shared engine files untouched:
// this lives only in the audit path, never in QPOs or contracts.
const BREATH_ID = 'space-finished-for-future-assignment-3x7-feet';
const BREATH_SF = 21;

function breathTier(activity) {
  const act = ScopifyData.activities[activity];
  if (!act) return null;
  for (const t of ['main', 'support', 'overlap']) {
    if ((act.features[t] || []).some(f => f.id === BREATH_ID)) return t;
  }
  return null;
}

// Mutates the space. Returns { takeoff, area } when the room must be
// capped at the take-off, otherwise null.
function applyTakeoff(s) {
  const t = Math.round(Number(s.takeoffSf));
  if (!(t > 0)) { delete s.takeoffSf; return null; }
  s.takeoffSf = t;
  const tier = breathTier(s.activity);
  if (!tier) return null;
  const sel = (Array.isArray(s.selections) ? s.selections : []).filter(x => x && x.id !== BREATH_ID);
  const area = ScopifyData.roomArea(s.activity, s.roomId, sel, 1);
  if (t >= area) {
    const q = Math.ceil(((t - area) / BREATH_SF) * 2) / 2;
    if (q > 0) sel.push({ tier, id: BREATH_ID, qty: q });
    s.selections = sel;
    return null;
  }
  s.selections = sel;
  return { takeoff: t, area };
}

// Prices scope exactly as update-scope does, then applies take-off caps.
// Returns { error } or a priced record ready to store.
function price(spaces, upgrades, cci, cornerLot) {
  // Front-yard flags survive only on an addition on a corner lot — the
  // rule generate-report and update-scope apply.
  const caps = {};
  spaces.forEach((s, i) => {
    if (!s || typeof s !== 'object') return;
    if (cornerLot && s.mode === 'addition' && s.frontYard === true) s.frontYard = true;
    else delete s.frontYard;
    const cap = applyTakeoff(s);
    if (cap) caps[i] = cap;
  });
  const scope = QpoCost.priceScope({ spaces, upgrades, cci, data: ScopifyData });
  if (scope.error) return { error: scope.error };

  let groups = scope.groups;
  let totals = scope.totals;
  let lineItems = scope.lineItems;
  if (Object.keys(caps).length) {
    const byUid = {};
    Object.keys(caps).forEach(i => {
      const s = scope.spaces[i];
      if (!s) return;
      const opts = {
        activityName: s.activity, roomId: s.roomId, selections: s.selections || [], quantity: 1,
        finish: s.finish, intensity: s.intensity, floor: s.floor, cci, mode: s.mode,
      };
      const c = caps[i];
      byUid[s.uid] = Math.round(ScopifyData.roomCost(opts) * (c.takeoff / c.area) +
        ScopifyData.stackAllowanceFor(opts));
    });
    ['renovations', 'additions'].forEach(k => {
      groups[k] = groups[k].map(r => (byUid[r.uid] != null ? Object.assign({}, r, { value: byUid[r.uid] }) : r));
    });
    totals = QpoCost.computeTotals(groups);
    lineItems = QpoCost.buildLineItems(groups);
  }

  return {
    spaces: scope.spaces,
    upgrades: scope.upgrades,
    lineItems,
    totals: {
      lowEnd: totals.directCostsTotal,
      premium: totals.premiumAddOnsTotal,
      total: totals.grandTotal,
    },
  };
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  const send = (code, body) => ({ statusCode: code, headers, body: JSON.stringify(body) });
  const bad = (code, error, extra) => send(code, Object.assign({ success: false, error }, extra || {}));

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  try {
    connectLambda(event);
  } catch (e) {
    console.error('cost-audit: blobs unavailable', e.message);
    return bad(500, 'Cost audits are unavailable right now.');
  }
  // Strong consistency where the runtime supports it, so a page reload
  // right after a save or finalize reads what was just written. Some
  // Lambda-compatible runtimes cannot do strong reads and throw on the
  // first one; reads then fall back to the default (eventual) store, and
  // finalize merges the editor's own copy of the index (below) so a
  // read that lags a few seconds can never reuse or drop an audit number.
  const strongStore = getStore({ name: 'cost-audits', consistency: 'strong' });
  const plainStore = getStore('cost-audits');
  let strongOk = true;
  const store = {
    async get(key, opts) {
      if (strongOk) {
        try { return await strongStore.get(key, opts); }
        catch (e) {
          strongOk = false;
          console.warn('cost-audit: strong reads unavailable, using eventual —', e.message);
        }
      }
      return plainStore.get(key, opts);
    },
    setJSON: (key, v) => plainStore.setJSON(key, v),
    delete: (key) => plainStore.delete(key),
  };

  try {
    const q = event.queryStringParameters || {};
    let body = {};
    if (event.httpMethod === 'POST') {
      try { body = JSON.parse(event.body || '{}'); } catch (e) { return bad(400, 'Bad request'); }
    }
    const dealId = String(body.deal || q.deal || '').trim();
    if (!/^\d+$/.test(dealId)) return bad(400, 'deal required');

    const p = await fetchDeal(dealId);
    if (!p) return bad(404, 'Not found');

    const readIndex = async () => (await store.get(`${dealId}/index`, { type: 'json' })) || [];

    // ── Everything else is the architect ──────────────────────
    const email = String(body.email || q.email || '').trim().toLowerCase();
    const owner = String(p.qpo_matched_architect || '').trim().toLowerCase();
    if (!email || !owner || email !== owner) return bad(403, 'You do not have access to this client.');
    if (p.qpo_archived === 'true' || p.qpo_status !== 'converted') {
      return bad(409, 'Cost audits are available once the homeowner has signed your contract.');
    }

    const fd = parseFormData(p);
    const cci = fd.context && Number(fd.context.cci);
    if (!Number.isFinite(cci) || cci <= 0) {
      return bad(422, 'This client has no stored cost index, so audits cannot be priced.');
    }
    if (Number(fd.schemaVersion) !== 2 || !Array.isArray(fd.spaces)) {
      return bad(422, 'This client’s scope predates the current format and cannot be audited here.');
    }
    const cornerLot = fd.cornerLot === true;
    const contract = contractNumbers(p);

    // ── LOAD (editor) ─────────────────────────────────────────
    if (event.httpMethod === 'GET') {
      const index = await readIndex();

      // One finalized audit in full — the printable copy.
      if (q.n) {
        const a = await store.get(`${dealId}/audit-${parseInt(q.n, 10)}`, { type: 'json' });
        if (!a) return bad(404, 'That cost audit was not found.');
        return send(200, { success: true, homeowner: identity(p), audit: a,
          audits: index.slice().reverse() });
      }

      const draft = await store.get(`${dealId}/draft`, { type: 'json' });
      // Starting point when there is no draft: ?from=contract or
      // ?from=audit-N (one plan option built from another), else the
      // latest audit, else the contract.
      let base = null;
      const want = String(q.from || '');
      const m = /^audit-(\d+)$/.exec(want);
      const pick = want === 'contract' ? null
        : m ? parseInt(m[1], 10)
        : (index.length ? index[index.length - 1].n : null);
      if (pick) {
        const a = await store.get(`${dealId}/audit-${pick}`, { type: 'json' });
        if (a) base = { spaces: a.spaces, upgrades: a.upgrades, from: `audit-${a.n}` };
      }
      if (!base) base = { spaces: fd.spaces, upgrades: fd.upgrades || [], from: 'contract' };
      return send(200, {
        success: true,
        homeowner: identity(p),
        cci,
        cornerLot,
        contract,
        base,
        draft: draft || null,
        audits: index.slice().reverse(),
        nextNumber: (index.length ? index[index.length - 1].n : 0) + 1,
      });
    }

    if (event.httpMethod !== 'POST') return bad(405, 'Method not allowed');
    const action = body.action;

    // ── SAVE DRAFT ────────────────────────────────────────────
    if (action === 'save-draft') {
      if (body.lineItems || body.totals) return bad(400, 'Dollar figures are not accepted. Post spaces and upgrades.');
      const spaces = Array.isArray(body.spaces) ? body.spaces : null;
      const upgrades = Array.isArray(body.upgrades) ? body.upgrades : [];
      if (!spaces) return bad(400, 'spaces array required');
      if (spaces.length + upgrades.length === 0) return bad(400, 'Add a space or upgrade to save.');
      const priced = price(spaces, upgrades, cci, cornerLot);
      if (priced.error) return bad(priced.error.status, priced.error.message);
      const draft = {
        label: cleanText(body.label, MAX_LABEL),
        note: cleanText(body.note, MAX_NOTE),
        spaces: priced.spaces,
        upgrades: priced.upgrades,
        totals: priced.totals,
        savedAt: new Date().toISOString(),
      };
      await store.setJSON(`${dealId}/draft`, draft);
      return send(200, {
        success: true,
        totals: priced.totals,
        fee: feeBlock(priced.totals.lowEnd, contract),
        spaces: priced.spaces,
      });
    }

    // ── DISCARD DRAFT ─────────────────────────────────────────
    if (action === 'discard-draft') {
      await store.delete(`${dealId}/draft`);
      return send(200, { success: true });
    }

    // ── FINALIZE ──────────────────────────────────────────────
    // Freezes the draft as the next numbered audit. Nothing is sent to
    // anyone; the architect prints it from audit-print.html.
    if (action === 'finalize' || action === 'issue') {
      const draft = await store.get(`${dealId}/draft`, { type: 'json' });
      if (!draft) return bad(409, 'Nothing to finalize yet. Make a change first.');
      // Re-priced here, not trusted from the draft: a finalized audit
      // carries the numbers the engine gives at the moment it is frozen.
      const priced = price(draft.spaces || [], draft.upgrades || [], cci, cornerLot);
      if (priced.error) return bad(priced.error.status, priced.error.message);

      // Merge the stored index with the editor's copy (`known`), keyed by
      // number. A lagging read can then neither reuse a number nor drop an
      // entry when the index is rewritten.
      const byN = {};
      (await readIndex()).forEach(e => { if (e && e.n) byN[e.n] = e; });
      (Array.isArray(body.known) ? body.known : []).forEach(e => {
        const k = parseInt(e && e.n, 10);
        if (k > 0 && !byN[k]) byN[k] = {
          n: k, label: cleanText(e.label, MAX_LABEL), issuedAt: String(e.issuedAt || ''),
          lowEnd: num(e.lowEnd) || 0, total: num(e.total) || 0,
        };
      });
      const index = Object.keys(byN).map(Number).sort((a, b) => a - b).map(k => byN[k]);
      const n = (index.length ? index[index.length - 1].n : 0) + 1;
      const arch = await lookupArchitect(p.qpo_matched_architect);
      const issuedAt = new Date().toISOString();
      const label = cleanText(body.label != null ? body.label : draft.label, MAX_LABEL);
      const note = cleanText(body.note != null ? body.note : draft.note, MAX_NOTE);

      const audit = {
        n, label, note, issuedAt,
        cornerLot,
        spaces: priced.spaces,
        upgrades: priced.upgrades,
        lineItems: priced.lineItems,
        totals: priced.totals,
        fee: feeBlock(priced.totals.lowEnd, contract),
        architect: arch,
      };
      await store.setJSON(`${dealId}/audit-${n}`, audit);
      index.push({ n, label, issuedAt, lowEnd: priced.totals.lowEnd, total: priced.totals.total });
      await store.setJSON(`${dealId}/index`, index);
      await store.delete(`${dealId}/draft`);

      console.log(`cost-audit: deal ${dealId} finalized audit ${n}${label ? ` (${label})` : ''} — low ${priced.totals.lowEnd}`);
      return send(200, {
        success: true,
        number: n,
        printUrl: `/audit-print.html?dealId=${dealId}&n=${n}`,
        audits: index.slice().reverse(),
      });
    }

    return bad(400, 'Unknown action');
  } catch (err) {
    console.error('cost-audit error:', err && err.message, err && err.stack);
    // Architect-only endpoint: the real reason is more useful than a
    // generic line when something in the platform is misconfigured.
    return bad(500, 'Something went wrong (' + ((err && err.message) || 'unknown error') + '). Please try again.');
  }
};
