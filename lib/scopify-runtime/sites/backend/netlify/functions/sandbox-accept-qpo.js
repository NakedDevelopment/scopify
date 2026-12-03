// Simulate an architect accepting a sandbox QPO.
// Sets the clone to the status the homeowner UI treats as accepted
// (scheduling, with qpo_purchased_at and qpo_accepted_at).
// Refuses to run unless the CRM target is the sandbox token or the
// in-process fake. The live portal is never updated.

const hubspot = require('../../../../hubspot.cjs');
const { crmMode } = require('../../../../crm-target.cjs');

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ success: false, error: 'POST only.' }) };
  }

  const mode = crmMode();
  if (mode !== 'sandbox' && mode !== 'sandbox-fake') {
    return {
      statusCode: 403,
      headers,
      body: JSON.stringify({
        success: false,
        error: 'Architect acceptance can only be simulated when HUBSPOT_SANDBOX_TOKEN or SCOPIFY_CRM_MODE=sandbox-fake is set.',
      }),
    };
  }

  let body = {};
  try { body = JSON.parse(event.body || '{}'); } catch { body = {}; }
  const requestedId = String(body.sourceDealId || body.dealId || '').trim();
  if (!requestedId) {
    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ success: false, error: 'sourceDealId or dealId is required.' }),
    };
  }

  const client = new hubspot.Client({});
  let targets = [];
  try {
    const one = await client.crm.deals.basicApi.getById(requestedId, ['qpo_source_deal_id', 'qpo_status', 'qpo_matched_architect']);
    if (one.properties && one.properties.qpo_source_deal_id) targets = [one];
  } catch (error) {
    const status = error.statusCode || error.code;
    if (status && Number(status) !== 404) {
      console.error('sandbox-accept-qpo read failed:', error.message);
      return { statusCode: 502, headers, body: JSON.stringify({ success: false, error: 'Could not read that deal from the sandbox.' }) };
    }
  }

  if (!targets.length) {
    const search = await client.crm.deals.searchApi.doSearch({
      filterGroups: [{ filters: [{ propertyName: 'qpo_source_deal_id', operator: 'EQ', value: requestedId }] }],
      properties: ['qpo_status', 'qpo_matched_architect', 'qpo_source_deal_id'],
      limit: 10,
    });
    targets = search.results || [];
  }

  if (!targets.length) {
    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ success: false, error: 'No architect consultation was found for that outline. Send it first.' }),
    };
  }

  const now = new Date().toISOString();
  const updated = [];
  for (const deal of targets) {
    await client.crm.deals.basicApi.update(deal.id, {
      properties: {
        qpo_status: 'scheduling',
        qpo_purchased_at: now,
        qpo_accepted_at: now,
      },
    });
    updated.push({
      dealId: String(deal.id),
      architect: (deal.properties && deal.properties.qpo_matched_architect) || '',
    });
  }

  return {
    statusCode: 200,
    headers,
    body: JSON.stringify({
      success: true,
      status: 'scheduling',
      sandbox: mode,
      dealIds: updated.map(row => row.dealId),
      accepted: updated,
    }),
  };
};
