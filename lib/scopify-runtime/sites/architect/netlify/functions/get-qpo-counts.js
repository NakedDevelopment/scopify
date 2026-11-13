// ══════════════════════════════════════════════════════════════
// GET-QPO-COUNTS.JS — "Homeowners who sent me a QPO" (per-architect)
// ══════════════════════════════════════════════════════════════
// Returns how many QPOs reached THIS architect's inbox in each of
// month-to-date, quarter-to-date, year-to-date, and all-time.
//
// This is the architect's own top-of-funnel number — the "40" in a
// 40 → 16 → 6 (received → consulted → converted) story. It is NOT a
// platform-wide count; each architect sees only their own leads.
//
// The unit is the PERSON, not the QPO. One homeowner who sends this
// architect 17 QPOs counts as 1 — this is "how many people reached out,"
// the "40" in a 40 -> 16 -> 6 story, where 40 is people.
//
// What counts as "sent to me":
//   Distinct homeowner EMAILS across clone deals matched to this architect.
//   Clones carry qpo_matched_architect + qpo_source_deal_id; the ownerless
//   SOURCE deal is never counted (no architect yet).
//
//   One homeowner sending to three architects makes three clones, one per
//   architect — each architect's count includes only their own, so the
//   same person is never shared across inboxes.
//
//   Resends do NOT count again. Declined, regenerated, re-sent to this
//   architect — same person, same funnel entry. Dedup by email collapses
//   it. (This is the opposite of a per-QPO count, which is the point.)
//
// Bucket anchor:
//   qpo_purchased_at — when the architect accepted, i.e. when the lead
//   landed in their inbox. Falls back to the clone's createdate if the
//   accept isn't stamped (clones are made at match time, so it's close).
//   A person is counted in a period if ANY of their clones arrived in
//   that window — "people who sent me a QPO this month." This nests
//   correctly: MTD people are a subset of QTD, which is a subset of YTD.
//
// Scopify OS repo. Raw fetch + HUBSPOT_TOKEN (no SDK in this repo).
// ══════════════════════════════════════════════════════════════

const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;
const HS = 'https://api.hubapi.com/crm/v3/objects/deals';

function periodStarts(now) {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const q = Math.floor(m / 3) * 3;
  return {
    mtd: Date.UTC(y, m, 1),
    qtd: Date.UTC(y, q, 1),
    ytd: Date.UTC(y, 0, 1),
    all: 0,
  };
}

// When this lead landed in the architect's inbox: the accept stamp if
// present, else the clone's own createdate (clones are made at match time).
function arrivalMs(props) {
  const purchased = props.qpo_purchased_at;
  if (purchased) {
    const t = /^\d+$/.test(String(purchased)) ? Number(purchased) : Date.parse(purchased);
    if (Number.isFinite(t)) return t;
  }
  const c = Date.parse(props.createdate);
  return Number.isFinite(c) ? c : null;
}

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

  const emailRaw = event.queryStringParameters?.email;
  const email = emailRaw && emailRaw.trim().toLowerCase();
  if (!email) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'email required' }) };
  }

  try {
    // Every clone matched to this architect. Clones carry qpo_source_deal_id;
    // requiring it present excludes the ownerless source deal defensively
    // (a source deal would never carry qpo_matched_architect anyway).
    const collected = [];
    let after = undefined;
    let guard = 0;

    do {
      const res = await fetch(`${HS}/search`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${HUBSPOT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          filterGroups: [{
            filters: [
              { propertyName: 'qpo_matched_architect', operator: 'EQ', value: email },
              { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' },
            ],
          }],
          properties: ['qpo_purchased_at', 'createdate', 'qpo_matched_architect', 'qpo_source_deal_id', 'qpo_homeowner_email'],
          sorts: [{ propertyName: 'createdate', direction: 'DESCENDING' }],
          limit: 100,
          after,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        console.error('get-qpo-counts search failed:', res.status, errText);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to load counts' }) };
      }

      const data = await res.json();
      for (const d of data.results || []) collected.push(d.properties);
      after = data.paging?.next?.after;
    } while (after && ++guard < 50);

    const now = new Date();
    const starts = periodStarts(now);

    // Distinct PEOPLE per period. A person is added to a period's set if any
    // clone of theirs arrived within that window. Identity is the homeowner
    // email; if a clone somehow lacks one, fall back to its source-deal id
    // (the project) and finally the deal id, so a missing email can never
    // silently merge two different people into one.
    const sets = { mtd: new Set(), qtd: new Set(), ytd: new Set(), all: new Set() };

    for (const props of collected) {
      const t = arrivalMs(props);
      if (t === null) continue;

      const identity =
        (props.qpo_homeowner_email && props.qpo_homeowner_email.trim().toLowerCase())
        || (props.qpo_source_deal_id && `src:${props.qpo_source_deal_id}`)
        || `deal:${props.hs_object_id || Math.random()}`;

      sets.all.add(identity);
      if (t >= starts.ytd) sets.ytd.add(identity);
      if (t >= starts.qtd) sets.qtd.add(identity);
      if (t >= starts.mtd) sets.mtd.add(identity);
    }

    const counts = {
      mtd: sets.mtd.size,
      qtd: sets.qtd.size,
      ytd: sets.ytd.size,
      all: sets.all.size,
    };

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ counts, asOf: now.toISOString() }),
    };
  } catch (err) {
    console.error('get-qpo-counts error:', err.message);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Failed to load QPO counts' }) };
  }
};
