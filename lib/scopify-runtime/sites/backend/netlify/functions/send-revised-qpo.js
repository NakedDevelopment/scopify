const hubspot = require('../../../../hubspot.cjs');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  try {
    const { sourceDealId } = JSON.parse(event.body || '{}');

    if (!sourceDealId) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Missing required field: sourceDealId' })
      };
    }

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // ── 1. Fetch source Deal's current QPO data ─────────────
    const sourceDeal = await hubspotClient.crm.deals.basicApi.getById(sourceDealId, [
      'qpo_generation_count',
      'qpo_version_sent',
      'qpo_scope_summary',
      'qpo_line_items',
      'qpo_total_cost',
      'qpo_low_end_cost',
      'qpo_project_goals',
      'qpo_property_info',
      'qpo_id_requested',
      'qpo_form_data'
    ]);

    const sp = sourceDeal.properties;
    const currentGenCount = parseInt(sp.qpo_generation_count) || 1;
    const currentVersionSent = sp.qpo_version_sent ? parseInt(sp.qpo_version_sent) : null;

    // Guard: nothing to update if already current
    if (currentVersionSent !== null && currentVersionSent >= currentGenCount) {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          success: true,
          message: 'All architects already have the latest version.',
          updated: 0
        })
      };
    }

    // ── 2. Find all architect Deals linked to this source ────
    const searchRes = await hubspotClient.crm.deals.searchApi.doSearch({
      filterGroups: [{
        filters: [{
          propertyName: 'qpo_source_deal_id',
          operator: 'EQ',
          value: sourceDealId
        }]
      }],
      properties: ['qpo_status', 'qpo_matched_architect', 'dealname'],
      limit: 50
    });

    const architectDeals = searchRes.results || [];

    if (architectDeals.length === 0) {
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          success: true,
          message: 'No architect deals found to update.',
          updated: 0
        })
      };
    }

    // ── 3. Update each architect Deal with latest QPO data ───
    const updateProperties = {
      qpo_scope_summary: sp.qpo_scope_summary || '',
      qpo_line_items: sp.qpo_line_items || '{}',
      qpo_total_cost: sp.qpo_total_cost || '0',
      qpo_low_end_cost: sp.qpo_low_end_cost || '0',
      qpo_project_goals: sp.qpo_project_goals || '',
      qpo_property_info: sp.qpo_property_info || '',
      qpo_form_data: sp.qpo_form_data || '{}',
      qpo_id_requested: sp.qpo_id_requested !== 'false' ? 'true' : 'false',
      qpo_generation_count: String(currentGenCount)
    };

    let updatedCount = 0;
    const errors = [];

    for (const archDeal of architectDeals) {
      // Skip declined architects
      if (archDeal.properties.qpo_status === 'declined') {
        continue;
      }

      try {
        await hubspotClient.crm.deals.basicApi.update(archDeal.id, {
          properties: updateProperties
        });
        updatedCount++;
        console.log(`Updated architect Deal ${archDeal.id} (${archDeal.properties.qpo_matched_architect}) to version ${currentGenCount}`);
      } catch (updateErr) {
        console.error(`Failed to update architect Deal ${archDeal.id}:`, updateErr.message);
        errors.push({ dealId: archDeal.id, error: updateErr.message });
      }
    }

    // ── 4. Stamp version_sent on source Deal ─────────────────
    await hubspotClient.crm.deals.basicApi.update(sourceDealId, {
      properties: {
        qpo_version_sent: String(currentGenCount)
      }
    });

    console.log(`Source Deal ${sourceDealId} stamped version_sent: ${currentGenCount} | ${updatedCount} architect Deals updated`);

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        updated: updatedCount,
        skipped: architectDeals.length - updatedCount,
        version: currentGenCount,
        errors: errors.length > 0 ? errors : undefined
      })
    };

  } catch (error) {
    console.error('Error sending revised QPO:', error);
    const status = error.statusCode === 404 ? 404 : 500;
    return {
      statusCode: status,
      headers: corsHeaders,
      body: JSON.stringify({
        success: false,
        error: status === 404 ? 'Source QPO not found' : error.message
      })
    };
  }
};
