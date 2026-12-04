// Read-only HubSpot lookups. Login uses these so the homeowner sign-in
// path never issues POST, PATCH, PUT, or DELETE. Search is a POST in
// HubSpot's API, so this module lists and filters with GET instead.
// Calls go through hubspotFetch, the same gate the SDK uses, so a process
// that has not installed the legacy fetch bridge still cannot reach the
// live portal.

const { hubspotFetch } = require('./connectors.cjs');

const DEAL_PROPERTIES = [
  'dealname',
  'qpo_homeowner_name',
  'qpo_homeowner_email',
  'qpo_homeowner_phone',
  'qpo_homeowner_zip',
  'qpo_homeowner_address',
  'homeowner_city',
  'homeowner_state',
  'qpo_low_end_cost',
  'qpo_total_cost',
  'qpo_generation_count',
  'qpo_status',
  'qpo_locked_at',
  'qpo_source_deal_id',
  'qpo_workflow_stage',
  'qpo_matched_architect',
  'qpo_archived',
  'qpo_archive_reason',
  'qpo_low_end_cost_snapshot',
  'architect_fee_total_snapshot',
  'qpo_final_issued_at',
  'qpo_homeowner_signed_at',
  'qpo_draft_comments',
  'createdate',
  'qpo_scope_summary',
];

const CONTACT_PROPERTIES = ['email', 'phone', 'firstname', 'lastname', 'company'];

async function crmGet(pathname) {
  const response = await hubspotFetch(`https://api.hubapi.com${pathname}`, { method: 'GET' });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = null; }
  return { ok: response.ok, status: response.status, body };
}

async function contactByEmail(email) {
  const id = encodeURIComponent(String(email || '').toLowerCase().trim());
  const props = CONTACT_PROPERTIES.join(',');
  const response = await crmGet(`/crm/v3/objects/contacts/${id}?idProperty=email&properties=${props}`);
  if (response.status === 404) return null;
  if (!response.ok || !response.body?.id) {
    const error = new Error('HubSpot contact read failed');
    error.statusCode = response.status;
    throw error;
  }
  return response.body;
}

async function listDeals() {
  const props = encodeURIComponent(DEAL_PROPERTIES.join(','));
  const rows = [];
  let after = '';
  for (let page = 0; page < 20; page += 1) {
    const paging = after ? `&after=${encodeURIComponent(after)}` : '';
    const response = await crmGet(`/crm/v3/objects/deals?limit=100&properties=${props}${paging}`);
    if (!response.ok || !response.body) {
      const error = new Error('HubSpot deal read failed');
      error.statusCode = response.status;
      throw error;
    }
    rows.push(...(response.body.results || []));
    after = response.body.paging?.next?.after || '';
    if (!after) break;
  }
  return rows;
}

module.exports = { contactByEmail, listDeals, DEAL_PROPERTIES, CONTACT_PROPERTIES };
