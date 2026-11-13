// ══════════════════════════════════════════════════════════════
// SET-GOALS.JS — persist a homeowner's goal chips without re-pricing
// ══════════════════════════════════════════════════════════════
// Goal chips (qpo_goal_tags) rank architects in match-architects.js but
// do not change the price, so nothing regenerated when one was toggled
// — and nothing saved either. A homeowner who edited goals and left the
// outline without "Show me the number" lost the edit on reload, and
// the send page ranked on stale goals. index.html now calls this on
// every toggle (debounced).
//
// AUTH: same as set-address.js — email + last 4 of the phone on the
// CONTACT, and the deal must carry qpo_homeowner_email = that email.
//
// Writes qpo_goal_tags (';'-joined enum) and qpo_id_requested, which
// generate-report.js derives from the interior-design chip; the two
// must never disagree.
//
// Calculator Backend repo.
// ══════════════════════════════════════════════════════════════
const hubspot = require('../../../../hubspot.cjs');

// Mirror of GOAL_TAGS in index.html. Anything else is dropped, not
// stored — the property is an enum the matcher compares by value.
const KNOWN = new Set([
  'ample-natural-light',
  'built-ins-millwork',
  'energy-efficiency',
  'gathering-spaces',
  'growing-family',
  'historic-preservation',
  'indoor-outdoor',
  'interior-design',
  'mobility-access',
  'multigenerational',
  'office-study',
  'old-charm-character',
  'open-concept-living',
  // Added 19 Sep 2026 to HubSpot, index.html and app.jsx; missed here until
  // 31 Oct, so the chip was dropped on every save.
  'sense-of-place',
  'working-kitchen',
]);
const MAX = 6;

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: corsHeaders, body: '' };
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'POST only' }) };
  }

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (_) { body = {}; }
  const email  = String(body.email || '').toLowerCase().trim();
  const last4  = String(body.phoneLast4 || '').trim();
  const dealId = String(body.dealId || '').trim();
  const tags   = (Array.isArray(body.goalTags) ? body.goalTags : [])
    .map(t => String(t || '').trim())
    .filter((t, i, arr) => KNOWN.has(t) && arr.indexOf(t) === i)
    .slice(0, MAX);

  if (!email || !/^\d{4}$/.test(last4) || !dealId) {
    return { statusCode: 400, headers: corsHeaders,
      body: JSON.stringify({ success: false, error: 'Missing required fields: email, phoneLast4, dealId' }) };
  }

  try {
    const client = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    const cs = await client.crm.contacts.searchApi.doSearch({
      filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
      properties: ['email', 'phone'],
      limit: 1,
    });
    const contact = (cs.results || [])[0];
    const storedPhone = ((contact && contact.properties.phone) || '').replace(/\D/g, '');
    if (!contact || storedPhone.length < 4 || storedPhone.slice(-4) !== last4) {
      return { statusCode: 401, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'Sign-in did not match.' }) };
    }

    const deal = await client.crm.deals.basicApi.getById(dealId, ['qpo_homeowner_email']);
    if (String(deal.properties.qpo_homeowner_email || '').toLowerCase().trim() !== email) {
      return { statusCode: 403, headers: corsHeaders, body: JSON.stringify({ success: false, error: 'Not your outline.' }) };
    }

    // Same lock as scope (get-qpo.js / generate-report.js): first
    // acceptance freezes the outline. The page hides the chips once
    // locked; this is the enforcement, so a stale tab can't write.
    //
    // Same "still alive" test as those two (31 Oct 2026). Counting every
    // accepted clone kept goals frozen after the consultation was declined,
    // lapsed, or closed with "Not right now" — while generate-report would
    // have let the same homeowner change the scope.
    const acceptedCheck = await client.crm.deals.searchApi.doSearch({
      filterGroups: [{ filters: [
        { propertyName: 'qpo_source_deal_id', operator: 'EQ', value: dealId },
        { propertyName: 'qpo_purchased_at',   operator: 'HAS_PROPERTY' },
      ] }],
      properties: ['qpo_status', 'qpo_archived', 'qpo_scheduling_expired_at',
        'qpo_sched_not_now_at', 'qpo_trashed_by_architect'],
      limit: 10,
    });
    const liveAccepted = (acceptedCheck.results || []).some(c => {
      const cp = c.properties || {};
      if (cp.qpo_archived === 'true') return false;
      if (cp.qpo_status === 'declined') return false;
      if (cp.qpo_scheduling_expired_at) return false;
      if (cp.qpo_sched_not_now_at) return false;
      if (cp.qpo_trashed_by_architect === 'true') return false;
      return true;
    });
    if (liveAccepted) {
      return { statusCode: 409, headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'QPO_LOCKED', message: 'An architect has accepted; goals are locked with the scope.' }) };
    }

    await client.crm.deals.basicApi.update(dealId, {
      properties: {
        qpo_goal_tags: tags.join(';'),
        qpo_id_requested: tags.indexOf('interior-design') !== -1 ? 'true' : 'false',
      }
    });

    return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, goalTags: tags }) };
  } catch (error) {
    console.error('set-goals:', error);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ success: false, error: error.message }) };
  }
};
