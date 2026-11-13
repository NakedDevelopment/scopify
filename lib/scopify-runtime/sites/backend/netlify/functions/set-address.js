// set-address.js — 16 Sep 2026
//
// Homeowner sets the street address on their own outline(s) from the
// myProperties card, before (or instead of) ever sending to an architect.
// Until now the send.html modal was the only place an address was asked
// for, so a refinish-only project — which never sends — stayed "ZIP 07043"
// on myProperties forever.
//
// Writes qpo_homeowner_address + homeowner_city on each deal, the same two
// properties send-qpo.js writes from the modal. send.html pre-fills from
// them via get-qpo, so an address entered here appears in the modal, and
// one entered in the modal appears on the card. One value, two doors.
//
// AUTH: same as homeowner-login.js — email + last 4 of the phone on the
// CONTACT. Then every dealId must carry qpo_homeowner_email = that email
// before it is written. A dealId that doesn't is skipped, not errored, so a
// stale list on the page can't block the ones that are theirs.
const hubspot = require('../../../../hubspot.cjs');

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
  const email = String(body.email || '').toLowerCase().trim();
  const last4 = String(body.phoneLast4 || '').trim();
  const address = String(body.address || '').trim();
  const city = String(body.city || '').split(',')[0].trim();
  const dealIds = Array.isArray(body.dealIds) ? body.dealIds.map(String).filter(Boolean) : [];

  if (!email || !/^\d{4}$/.test(last4) || !address || !city || dealIds.length === 0) {
    return {
      statusCode: 400, headers: corsHeaders,
      body: JSON.stringify({ success: false, error: 'Missing required fields: email, phoneLast4, address, city, dealIds' })
    };
  }

  try {
    const client = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // ── 1. Contact by email, verify last 4 ─────────────────────────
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

    // ── 2. Write to each deal that is theirs ──────────────────────
    const updated = [];
    const skipped = [];
    for (const id of dealIds) {
      try {
        const deal = await client.crm.deals.basicApi.getById(id, ['qpo_homeowner_email']);
        if (String(deal.properties.qpo_homeowner_email || '').toLowerCase().trim() !== email) {
          skipped.push(id); continue;
        }
        await client.crm.deals.basicApi.update(id, {
          properties: { qpo_homeowner_address: address, homeowner_city: city }
        });
        updated.push(id);
      } catch (e) {
        console.warn('set-address: deal', id, e.message);
        skipped.push(id);
      }
    }

    return {
      statusCode: 200, headers: corsHeaders,
      body: JSON.stringify({ success: updated.length > 0, address, city, updated, skipped })
    };
  } catch (error) {
    console.error('set-address:', error);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ success: false, error: error.message }) };
  }
};
