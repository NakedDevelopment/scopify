const hubspot = require('../../../../hubspot.cjs');
const {
  hubspotGateSatisfied,
  signHomeownerAuthCookie,
} = require('../../../../deal-access.cjs');
const {
  normalizeHomeownerInput,
  clientIpFromEvent,
  isBlocked,
  recordFailure,
  clearFailures,
  genericAuthResponse,
  ensureMinAuthDelay,
  verifyHomeownerContact,
} = require('../../../../homeowner-auth-limit.cjs');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
  const startedAt = Date.now();

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  const deny = async (email, ip) => {
    await recordFailure(email, ip);
    await ensureMinAuthDelay(startedAt);
    return genericAuthResponse(corsHeaders);
  };

  try {
    const body = JSON.parse(event.body || '{}');
    const ip = clientIpFromEvent(event);
    const { email, phoneLast4, valid } = normalizeHomeownerInput(body.email, body.phoneLast4);

    if (!valid) {
      return deny(email, ip);
    }

    if (await isBlocked(email, ip)) {
      await ensureMinAuthDelay(startedAt);
      return genericAuthResponse(corsHeaders);
    }

    const gate = hubspotGateSatisfied({}, body, event);
    if (!gate.ok) {
      return deny(email, ip);
    }

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    let verified;
    try {
      verified = await verifyHomeownerContact(hubspotClient, email, phoneLast4);
    } catch (err) {
      console.error('Contact search error:', err);
      await ensureMinAuthDelay(startedAt);
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Something went wrong. Please try again.' }),
      };
    }

    if (!verified.ok) {
      return deny(email, ip);
    }

    const contact = verified.contact;
    await clearFailures(email, ip);
    const setCookie = signHomeownerAuthCookie(email, phoneLast4);

    // ── 3. Search for source Deals (status = "generated") ─
    let deals = [];
    try {
      const dealSearch = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            {
              propertyName: 'qpo_homeowner_email',
              operator: 'EQ',
              value: email,
            },
            {
              propertyName: 'qpo_status',
              operator: 'EQ',
              value: 'generated',
            },
          ],
        }],
        properties: [
          'dealname',
          'qpo_homeowner_name',
          'qpo_homeowner_zip',
          'qpo_homeowner_address',
          'homeowner_city',
          'homeowner_state',
          'qpo_low_end_cost',
          'qpo_total_cost',
          'qpo_generation_count',
          'qpo_status',
          'qpo_locked_at',
          'createdate',
        ],
        sorts: [{ propertyName: 'createdate', direction: 'DESCENDING' }],
        limit: 10,
      });

      deals = (dealSearch.results || []).map((d) => ({
        dealId: d.id,
        name: d.properties.dealname || '',
        homeownerName: d.properties.qpo_homeowner_name || '',
        zip: d.properties.qpo_homeowner_zip || '',
        address: d.properties.qpo_homeowner_address || '',
        city: d.properties.homeowner_city || '',
        state: d.properties.homeowner_state || '',
        lowEndCost: d.properties.qpo_low_end_cost || '',
        totalCost: d.properties.qpo_total_cost || '0',
        generationCount: d.properties.qpo_generation_count || '1',
        lockedAt: d.properties.qpo_locked_at || null,
        createdAt: d.properties.createdate || '',
      }));
    } catch (err) {
      console.error('Deal search error:', err);
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Unable to load your projects. Please try again.' }),
      };
    }

    let contracts = [];
    try {
      const cloneSearch = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            {
              propertyName: 'qpo_homeowner_email',
              operator: 'EQ',
              value: email,
            },
            { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' },
          ],
        }],
        properties: [
          'qpo_source_deal_id', 'qpo_workflow_stage', 'qpo_status',
          'qpo_matched_architect', 'qpo_homeowner_address',
          'qpo_archived', 'qpo_archive_reason',
          'qpo_low_end_cost_snapshot', 'architect_fee_total_snapshot',
          'qpo_final_issued_at', 'qpo_homeowner_signed_at',
          'qpo_draft_comments', 'createdate',
        ],
        sorts: [{ propertyName: 'createdate', direction: 'DESCENDING' }],
        limit: 20,
      });

      const HAS_DOCUMENT = [
        'draft-under-review', 'issuing-final-contract',
        'awaiting-signature', 'client-converted',
      ];

      contracts = (cloneSearch.results || [])
        .map((d) => {
          const p = d.properties || {};
          let commentCount = 0;
          try {
            const parsed = JSON.parse(p.qpo_draft_comments || '[]');
            if (Array.isArray(parsed)) commentCount = parsed.length;
          } catch (e) { /* unreadable thread is not a reason to hide a contract */ }
          return {
            dealId: d.id,
            sourceDealId: p.qpo_source_deal_id || null,
            stage: p.qpo_workflow_stage || '',
            architectEmail: p.qpo_matched_architect || '',
            address: p.qpo_homeowner_address || '',
            lowEndCost: p.qpo_low_end_cost_snapshot || '',
            architectFee: p.architect_fee_total_snapshot || '',
            issuedAt: p.qpo_final_issued_at || null,
            signedAt: p.qpo_homeowner_signed_at || null,
            signed: p.qpo_status === 'converted',
            archived: p.qpo_archived === 'true',
            archiveReason: p.qpo_archive_reason || '',
            commentCount,
          };
        })
        .filter((c) => HAS_DOCUMENT.indexOf(c.stage) > -1);

      const emails = Array.from(new Set(
        contracts.map((c) => (c.architectEmail || '').toLowerCase().trim()).filter(Boolean),
      ));
      if (emails.length) {
        try {
          const firmSearch = await hubspotClient.crm.contacts.searchApi.doSearch({
            filterGroups: emails.map((e) => ({
              filters: [{ propertyName: 'email', operator: 'EQ', value: e }],
            })),
            properties: ['email', 'firstname', 'lastname', 'company', 'phone'],
            limit: 20,
          });
          const byEmail = {};
          (firmSearch.results || []).forEach((r) => {
            const p = r.properties || {};
            const key = (p.email || '').toLowerCase().trim();
            if (key) {
              byEmail[key] = {
                firm: p.company || '',
                name: [p.firstname, p.lastname].filter(Boolean).join(' '),
                phone: p.phone || '',
              };
            }
          });
          contracts.forEach((c) => {
            const m = byEmail[(c.architectEmail || '').toLowerCase().trim()];
            if (m) {
              c.architectFirm = m.firm || '';
              c.architectName = m.name || '';
              c.architectPhone = m.phone || '';
            }
          });
        } catch (err) {
          console.error('Architect firm lookup error:', err);
        }
      }
    } catch (err) {
      console.error('Contract search error:', err);
    }

    contracts.forEach((c) => {
      if (c.signedAt) return;
      delete c.architectEmail;
      delete c.architectPhone;
    });

    const headers = { ...corsHeaders };
    if (setCookie) headers['Set-Cookie'] = setCookie;
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        firstName: contact.properties.firstname || '',
        deals,
        contracts,
        ...(deals.length === 0 ? {
          message: 'No Project Outlines found for this account. Generate one at app.scopifyapp.com.',
        } : {}),
      }),
    };
  } catch (error) {
    console.error('Homeowner login error:', error);
    await ensureMinAuthDelay(startedAt);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: 'Something went wrong. Please try again.' }),
    };
  }
};