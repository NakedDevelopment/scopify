const hubspot = require('../../../../hubspot.cjs');
const { authorizeDealRead } = require('../../../../deal-access.cjs');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  try {
    const dealId = event.queryStringParameters?.dealId;

    if (!dealId) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Missing dealId parameter' })
      };
    }

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });
    const access = await authorizeDealRead(event.queryStringParameters || {}, dealId, hubspotClient, event);
    if (!access.ok) {
      return {
        statusCode: access.statusCode,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: access.error, code: access.code }),
      };
    }

    const deal = await hubspotClient.crm.deals.basicApi.getById(dealId, [
      'qpo_homeowner_name',
      'qpo_homeowner_email',
      'qpo_homeowner_phone',
      'qpo_homeowner_zip',
      'qpo_homeowner_address',
      'homeowner_city',
      'qpo_scope_summary',
      'qpo_project_goals',
      'qpo_goal_tags',
      'qpo_line_items',
      'qpo_total_cost',
      'qpo_status',
      'qpo_matched_architect',
      'qpo_generation_count',
      'qpo_version_sent',
      'qpo_sent_count',
      'qpo_purchased_at',
      'qpo_form_data',
      'qpo_scope_updated',
      'qpo_id_requested',
      ]);

    // Acceptance lock: has any architect accepted a clone of this QPO?
    // qpo_purchased_at is stamped on the clone at offer-consultation. First
    // acceptance freezes homeowner scope revision (mirrors the generate-report
    // guard). Fail open — the page flag is UX; generate-report is enforcement.
    //
    // Same "still alive" test as generate-report (15 Oct 2026). Counting
    // every accepted clone kept Change Scope locked after the consultation
    // was declined, wiped by the scheduling sweep, or closed by the
    // homeowner — while generate-report would have allowed the revise.
    let locked = false;
    try {
      const acceptedCheck = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            { propertyName: 'qpo_source_deal_id', operator: 'EQ', value: dealId },
            { propertyName: 'qpo_purchased_at', operator: 'HAS_PROPERTY' },
          ],
        }],
        properties: ['qpo_status', 'qpo_archived', 'qpo_scheduling_expired_at',
          'qpo_sched_not_now_at', 'qpo_trashed_by_architect'],
        limit: 10,
      });
      locked = (acceptedCheck.results || []).some(c => {
        const cp = c.properties || {};
        if (cp.qpo_archived === 'true') return false;
        if (cp.qpo_status === 'declined') return false;
        if (cp.qpo_scheduling_expired_at) return false;
        if (cp.qpo_sched_not_now_at) return false;
        if (cp.qpo_trashed_by_architect === 'true') return false;
        return true;
      });
    } catch (lockErr) {
      console.error('Lock check failed (defaulting unlocked):', lockErr.message);
    }

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ success: true, properties: deal.properties, locked })
    };

  } catch (error) {
    console.error('Error fetching QPO:', error);
    const status = error.statusCode === 404 ? 404 : 500;
    return {
      statusCode: status,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: status === 404 ? 'QPO not found' : error.message })
    };
  }
};
