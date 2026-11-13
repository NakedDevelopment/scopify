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
    const { email, phoneLast4 } = JSON.parse(event.body || '{}');

    if (!email || !phoneLast4) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Email and last 4 digits of phone are required.' })
      };
    }

    if (!/^\d{4}$/.test(phoneLast4)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Please enter exactly 4 digits.' })
      };
    }

    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // ── 1. Look up contact by email ──────────────────────
    let contact;
    try {
      const searchRes = await hubspotClient.crm.contacts.searchApi.doSearch({
        filterGroups: [{
          filters: [{
            propertyName: 'email',
            operator: 'EQ',
            value: email.toLowerCase().trim()
          }]
        }],
        properties: ['email', 'phone', 'firstname', 'lastname'],
        limit: 1
      });

      if (!searchRes.results || searchRes.results.length === 0) {
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify({ success: false, error: 'No account found with that email. Please use the email you entered when generating your Project Outline.' })
        };
      }

      contact = searchRes.results[0];
    } catch (err) {
      console.error('Contact search error:', err);
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Unable to look up your account. Please try again.' })
      };
    }

    // ── 2. Verify last 4 of phone ────────────────────────
    const storedPhone = (contact.properties.phone || '').replace(/\D/g, '');
    if (storedPhone.length < 4) {
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'No phone number on file. Please contact support@scopifyapp.com for assistance.' })
      };
    }

    const storedLast4 = storedPhone.slice(-4);
    if (phoneLast4 !== storedLast4) {
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'The last 4 digits don\'t match the phone number on file. Please try again.' })
      };
    }

    // ── 3. Search for source Deals (status = "generated") ─
    //    These are the homeowner's QPO records, not architect clones
    let deals = [];
    try {
      const dealSearch = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            {
              propertyName: 'qpo_homeowner_email',
              operator: 'EQ',
              value: email.toLowerCase().trim()
            },
            {
              propertyName: 'qpo_status',
              operator: 'EQ',
              value: 'generated'
            }
          ]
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
          'createdate'
        ],
        sorts: [{ propertyName: 'createdate', direction: 'DESCENDING' }],
        limit: 10
      });

      deals = (dealSearch.results || []).map(d => ({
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
        createdAt: d.properties.createdate || ''
      }));

    } catch (err) {
      console.error('Deal search error:', err);
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ success: false, error: 'Unable to load your projects. Please try again.' })
      };
    }

    // No early return on an empty deals list. Source deals hold qpo_status
    // 'generated' permanently, so in practice a contract implies a source
    // deal — but returning here would have made that assumption load-bearing
    // and silently hidden a homeowner's contracts if it ever stopped holding.
    // `message` is preserved below; qpo.html reads deals.length itself.

    // ── 4. Contracts ──────────────────────────────────────────
    // Architect CLONES, which is where every contract lives. Matched on the
    // same homeowner email, then filtered in JS rather than by query: a
    // HubSpot filter on a sparse property skips records where it is absent
    // entirely, and qpo_archived is absent on most clones.
    let contracts = [];
    try {
      const cloneSearch = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            {
              propertyName: 'qpo_homeowner_email',
              operator: 'EQ',
              value: email.toLowerCase().trim()
            },
            { propertyName: 'qpo_source_deal_id', operator: 'HAS_PROPERTY' }
          ]
        }],
        properties: [
          'qpo_source_deal_id', 'qpo_workflow_stage', 'qpo_status',
          'qpo_matched_architect', 'qpo_homeowner_address',
          'qpo_archived', 'qpo_archive_reason',
          'qpo_low_end_cost_snapshot', 'architect_fee_total_snapshot',
          'qpo_final_issued_at', 'qpo_homeowner_signed_at',
          'qpo_draft_comments', 'createdate'
        ],
        sorts: [{ propertyName: 'createdate', direction: 'DESCENDING' }],
        limit: 20
      });

      // Stages at which a contract document exists. Matches
      // HOMEOWNER_VIEWABLE_STAGES in get-contract.js — anything earlier has
      // no document to show.
      const HAS_DOCUMENT = [
        'draft-under-review', 'issuing-final-contract',
        'awaiting-signature', 'client-converted'
      ];

      contracts = (cloneSearch.results || [])
        .map(d => {
          const p = d.properties || {};
          let commentCount = 0;
          try {
            const parsed = JSON.parse(p.qpo_draft_comments || '[]');
            if (Array.isArray(parsed)) commentCount = parsed.length;
          } catch (e) { /* an unreadable thread is not a reason to hide a contract */ }
          return {
            dealId: d.id,
            sourceDealId: p.qpo_source_deal_id || null,
            stage: p.qpo_workflow_stage || '',
            architectEmail: p.qpo_matched_architect || '',
            address: p.qpo_homeowner_address || '',
            // Snapshot, not live — what the issued contract actually carries.
            lowEndCost: p.qpo_low_end_cost_snapshot || '',
            architectFee: p.architect_fee_total_snapshot || '',
            issuedAt: p.qpo_final_issued_at || null,
            signedAt: p.qpo_homeowner_signed_at || null,
            signed: p.qpo_status === 'converted',
            // Archived clones are KEPT. The homeowner chose one architect;
            // the conversations they had with the others are their own, and
            // deleting them on selection would be a poor way to say so.
            archived: p.qpo_archived === 'true',
            archiveReason: p.qpo_archive_reason || '',
            commentCount: commentCount
          };
        })
        .filter(c => HAS_DOCUMENT.indexOf(c.stage) > -1);

      // Firm names. The clone stores the architect only as an email, so
      // without this the dashboard labels a contract "Mike" instead of
      // "Sweebe Architecture" — poor anywhere, and useless on a page listing
      // three architects side by side.
      //
      // One search for all of them rather than one per contract, and a
      // failure leaves the email-derived label rather than losing the tab.
      const emails = Array.from(new Set(
        contracts.map(c => (c.architectEmail || '').toLowerCase().trim()).filter(Boolean)
      ));
      if (emails.length) {
        try {
          const firmSearch = await hubspotClient.crm.contacts.searchApi.doSearch({
            filterGroups: emails.map(e => ({
              filters: [{ propertyName: 'email', operator: 'EQ', value: e }]
            })),
            // `phone` added 1 Sep 2026. Contact details came off the
            // contract document that day — a signed agreement is a file
            // that gets forwarded to lenders and contractors, and neither
            // party's cell number should travel inside one. The exchange
            // moved HERE instead, behind the homeowner's sign-in, where it
            // cannot be forwarded by accident.
            properties: ['email', 'firstname', 'lastname', 'company', 'phone'],
            limit: 20
          });
          const byEmail = {};
          (firmSearch.results || []).forEach(r => {
            const p = r.properties || {};
            const key = (p.email || '').toLowerCase().trim();
            if (key) {
              byEmail[key] = {
                firm: p.company || '',
                name: [p.firstname, p.lastname].filter(Boolean).join(' '),
                phone: p.phone || ''
              };
            }
          });
          contracts.forEach(c => {
            const m = byEmail[(c.architectEmail || '').toLowerCase().trim()];
            if (m) {
              c.architectFirm = m.firm || '';
              c.architectName = m.name || '';
              // Held, not yet emitted. The release gate is below, after the
              // whole list is built, so there is exactly ONE place that
              // decides who may see a contact detail.
              c.architectPhone = m.phone || '';
            }
          });
        } catch (err) {
          console.error('Architect firm lookup error:', err);
        }
      }

    } catch (err) {
      // A dashboard that loses its Projects tab because the contract query
      // failed is worse than one missing a tab it may not need yet.
      console.error('Contract search error:', err);
    }

    // ── CONTACT RELEASE GATE ──────────────────────────────────
    // The architect's email and phone are released to the homeowner ONLY
    // once the homeowner has signed, and only on the clone they signed.
    //
    // Before signature this is the whole product: a homeowner comparing
    // three architects must not be reachable off-platform, and the reverse
    // has to hold too or the rule is decorative. Note that qpo_matched_architect
    // WAS being returned as `architectEmail` on every contract regardless of
    // stage, which handed all three addresses to a homeowner at
    // draft-under-review — precisely when the competition is live.
    //
    // Keyed on qpo_homeowner_signed_at rather than qpo_status: a clone can
    // read 'converted' from an older path, and the signature is the fact
    // that actually matters. Same key contract-render.js used before the
    // details came off the document.
    //
    // myscopify.html's firmOf() falls back through firm → name → email →
    // 'Architect', so stripping the email costs nothing on a row where the
    // lookup succeeded, which is every row it can succeed on.
    contracts.forEach(c => {
      if (c.signedAt) return;
      delete c.architectEmail;
      delete c.architectPhone;
    });

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        firstName: contact.properties.firstname || '',
        deals: deals,
        contracts: contracts,
        ...(deals.length === 0 ? {
          message: 'No Project Outlines found for this account. Generate one at app.scopifyapp.com.'
        } : {})
      })
    };

  } catch (error) {
    console.error('Homeowner login error:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: 'Something went wrong. Please try again.' })
    };
  }
};
