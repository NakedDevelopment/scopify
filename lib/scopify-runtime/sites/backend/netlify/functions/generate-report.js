const hubspot = require('../../../../hubspot.cjs');
const {
  signDealAccessToken,
  signLoginTicket,
  homeownerOwnsDeal,
  hubspotGateSatisfied,
  homeownerOwnsDeal,
} = require('../../../../deal-access.cjs');
const { sendNotification } = require('./send-notification');
const QpoCost = require('./qpo-cost');
const ScopifyData = require('./scopify-data-additions');   // scopify-data + the Sept 2026 layer
// In-process, not over HTTP. The table lives in this repo, so the
// homeowner's index and the architect's editor read the same source —
// update-qpo.js reaches it by fetch only because OS is a separate site.
const { getZipMultiplier } = require('./get-multiplier');
// White Label (30 Oct 2026). The host is read from the request's Origin,
// never from the body; the service-area test is the one matching uses.
const { hostFromEvent, isWhiteLabelHost, resolveHost } = require('./white-label');
const { matchesServiceZips } = require('./match-architects');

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
    const parsed = JSON.parse(event.body);
    const formData = parsed.formData || parsed;
    const email = parsed.email || formData.email;
    const phoneLast4 = String(formData.cellPhone || '').replace(/\D/g, '').slice(-4);

    // ─── Validate required fields ──────────────────────────────────────
    if (!formData || !formData.fullName || !email || !formData.zipCode) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          success: false,
          error: 'Missing required fields: Full Name, Email, and ZIP Code are required'
        })
      };
    }

    // ═══════════════════════════════════════════════════════════════
    // SCHEMA v2 — scope in, dollars out
    // ═══════════════════════════════════════════════════════════════
    // index.html v2 posts spaces[] and upgrades[]; nothing else moves a
    // number. The v1 branch below is untouched and still serves the old
    // calculator, so a rollback is a redeploy of one HTML file.
    //
    // Priced through QpoCost.priceScope — the SAME call update-qpo.js
    // makes on every architect revision. That is what guarantees the
    // architect's first, unedited view of a QPO matches what the
    // homeowner was shown.
    const isV2 = Number(parsed.schemaVersion) === 2 ||
                 Number(formData.schemaVersion) === 2;

    let lineItems, directCostsTotal, adjustedTotal, premiumAddOnsTotal,
        qpoScope, formDataPayload;

    if (isV2) {
      // No actor hands a dollar figure to any endpoint. Refuse outright
      // rather than preferring scope and silently ignoring the rest —
      // a caller sending dollars has misunderstood something.
      if (formData.lineItems || formData.totalProjectCost ||
          formData.renovationCosts || formData.additionCosts || formData.upgradeCosts) {
        return {
          statusCode: 400, headers: corsHeaders,
          body: JSON.stringify({ success: false, error:
            'Dollar figures are not accepted. Post spaces and upgrades; costs are computed server-side.' }),
        };
      }

      const spaces   = Array.isArray(formData.spaces)   ? formData.spaces   : null;
      const upgrades = Array.isArray(formData.upgrades) ? formData.upgrades : [];
      if (!spaces) {
        return {
          statusCode: 400, headers: corsHeaders,
          body: JSON.stringify({ success: false, error: 'spaces array required' }),
        };
      }

      // ── cci ──────────────────────────────────────────────────
      // getZipMultiplier returns 1.0 for an unrecognised ZIP AND for a
      // real 1.0 market (Montclair NJ among them), so its answer cannot
      // be used to detect a bad ZIP. Validate the ZIP here; after this
      // gate a 1.0 is a real index, not a failure.
      const zipDigits = String(formData.zipCode || '').trim();
      if (!/^\d{5}$/.test(zipDigits)) {
        return {
          statusCode: 400, headers: corsHeaders,
          body: JSON.stringify({ success: false, error:
            'A valid 5-digit US ZIP code is required to price this project.' }),
        };
      }
      const cci = getZipMultiplier(zipDigits);
      if (!Number.isFinite(cci) || cci <= 0) {
        console.error('cci lookup returned a non-positive value for', zipDigits, cci);
        return {
          statusCode: 502, headers: corsHeaders,
          body: JSON.stringify({ success: false, error:
            'Could not resolve the neighborhood cost index. QPO not generated.' }),
        };
      }

      // ── Corner lot (14 Oct 2026) ─────────────────────────────
      // Booleans only, and a front-yard flag survives only on an ADDITION
      // on a corner lot — the same rule the calculator applies, re-applied
      // here because a hand-built body is not bound by the calculator.
      // priceScope copies each space whole (shallowCopy), so the cleaned
      // flag rides into scope.spaces and onto qpo_form_data with no
      // change to the shared engine.
      const cornerLot = formData.cornerLot === true;
      spaces.forEach(s => {
        if (!s || typeof s !== 'object') return;
        if (cornerLot && s.mode === 'addition' && s.frontYard === true) s.frontYard = true;
        else delete s.frontYard;
      });

      const scope = QpoCost.priceScope({ spaces, upgrades, cci, data: ScopifyData });
      if (scope.error) {
        // 400 "Scope has no priced items" is the v2 equivalent of the $0
        // guard below, so it carries the same NO_IMPROVEMENTS code the
        // calculator already knows how to display.
        const isEmpty = scope.error.status === 400;
        console.warn(`v2 scope refused (${scope.error.status}) from: ${email} — ${scope.error.message}`);
        return {
          statusCode: scope.error.status, headers: corsHeaders,
          body: JSON.stringify({
            success: false,
            error: isEmpty ? 'NO_IMPROVEMENTS' : scope.error.message,
            message: isEmpty
              ? 'No improvements were found in this submission. Please add at least one room or upgrade before generating your QPO.'
              : scope.error.message,
          }),
        };
      }

      lineItems          = scope.lineItems;
      directCostsTotal   = scope.totals.directCostsTotal;
      premiumAddOnsTotal = scope.totals.premiumAddOnsTotal;
      adjustedTotal      = scope.totals.grandTotal;

      qpoScope = scope.groups.renovations
        .concat(scope.groups.additions, scope.groups.upgrades)
        .map(i => i.label).join(' + ') || 'No scope items';

      // Key-for-key identical to what update-scope writes, so a record
      // generated here and a record revised there are the same shape and
      // revisions.html hydrates either without knowing which wrote it.
      formDataPayload = JSON.stringify({
        schemaVersion: 2,
        dataVersion: ScopifyData.version,
        generatedAt: new Date().toISOString(),
        context: { zipCode: zipDigits, cci },
        propertyInfo: {
          numStories: formData.numStories || '',
          homeType: formData.homeType || '',
          foundationType: formData.foundationType || '',
          bedrooms: formData.bedrooms || '',
          fullBathrooms: formData.fullBathrooms || '',
          halfBathrooms: formData.halfBathrooms || '',
          constructionType: formData.constructionType || '',
          projectGoals: formData.projectGoals || '',
          goalTags: Array.isArray(formData.goalTags) ? formData.goalTags : [],
        },
        // Top level, NOT in propertyInfo: send-qpo.js rebuilds propertyInfo
        // from an allowlist at send and would drop it. update-scope in
        // update-qpo.js carries it forward from the stored record.
        cornerLot,
        spaces: scope.spaces,
        upgrades: scope.upgrades,
      });

      if (formDataPayload.length > 60000) {
        return {
          statusCode: 413, headers: corsHeaders,
          body: JSON.stringify({ success: false, error:
            'This project is too large to store. Please remove some rooms.' }),
        };
      }
    } else {

    // ─── Backend safeguard: reject $0 QPOs ─────────────────────────────
    const totalProjectCost = parseFloat(formData.totalProjectCost) || 0;
    const totalRenovations = parseFloat(formData.totalRenovations) || 0;
    const totalAdditions   = parseFloat(formData.totalAdditions)   || 0;
    const totalUpgrades    = parseFloat(formData.totalUpgrades)    || 0;
    const hasLineItems     = (formData.renovationCosts?.length > 0) ||
                             (formData.additionCosts?.length > 0)   ||
                             (formData.upgradeCosts?.length > 0);

    if (totalProjectCost === 0 || (!hasLineItems && totalRenovations + totalAdditions + totalUpgrades === 0)) {
      console.warn(`Rejected $0 QPO submission from: ${email}`);
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          success: false,
          error: 'NO_IMPROVEMENTS',
          message: 'No improvements were found in this submission. Please add at least one renovation, addition, or upgrade before generating your QPO.'
        })
      };
    }

    // ─── Calculate adjusted costs (shared engine: qpo-cost.js) ─────────
    const neighborhoodFactor = formData.neighborhoodFactor || 1.0;

    console.log('SAMPLE RENOVATION ITEM:', JSON.stringify((formData.renovationCosts || [])[0]));

    const adjustedRenovations = (formData.renovationCosts || []).map(i => QpoCost.adjustRawItem(i, neighborhoodFactor));
    const adjustedAdditions   = (formData.additionCosts   || []).map(i => QpoCost.adjustRawItem(i, neighborhoodFactor));
    const adjustedUpgrades    = (formData.upgradeCosts    || []).map(i => QpoCost.adjustRawItem(i, neighborhoodFactor));

    const _groups = { renovations: adjustedRenovations, additions: adjustedAdditions, upgrades: adjustedUpgrades };
    const _totals = QpoCost.computeTotals(_groups);
    directCostsTotal   = _totals.directCostsTotal;
    premiumAddOnsTotal = _totals.premiumAddOnsTotal;
    adjustedTotal      = _totals.grandTotal;

   // ─── Contractor Premium Add-Ons (Option B: tiered services) ────────
    // Per 40-40-20 rule, directCostsTotal already includes 20% base GCs.
    // Bare materials + labor = 80% of that. Both base and premium
    // contractors charge the same 20% base GCs (permits, basic insurance,
    // basic supervision). Premium contractors ADD itemized services on
    // top of that — calculated as 17.5% of BARE cost, not of low-end total.
    //
    // Old (buggy) formula applied 17.5% to low end, double-counting by
    // marking up the base GCs portion. Corrected formula:
    //
    //   bare              = directCostsTotal × 0.80
    //   premium add-ons   = bare × 0.175    (was: directCostsTotal × 0.175)
    //   high end          = directCostsTotal + premium add-ons
    //
    //   Demolition, Dumpsters, Crew Restroom: 4.5% of bare
    //   Property Protection:                  4.5% of bare
    //   Dedicated Project Manager:            7.0% of bare
    //   Insurance / Fuel:                     1.5% of bare
    //   ─────────────────────────────────────────
    //   Total:                                17.5% of bare
    //
    // For a $377,500 low end: bare $302,000 → add-ons $52,850
    // → high end $430,350 (was $443,562 under original buggy formula).
    //
    // qpo.html breakdown stays at same % schema; needs its multiplier
    // base swapped from directCostsTotal to bareCost (separate patch).
   

    // ─── Build QPO data for Deal ───────────────────────────────────────
    lineItems = {
      renovations: adjustedRenovations,
      additions: adjustedAdditions,
      upgrades: adjustedUpgrades,
      premiumAddOnsTotal: premiumAddOnsTotal,
    };

    // Build scope summary (e.g. "Kitchen renovation + second-story addition")
    const scopeParts = [
      ...adjustedRenovations.map(i => i.label),
      ...adjustedAdditions.map(i => i.label),
      ...adjustedUpgrades.map(i => i.label)
    ];
    qpoScope = scopeParts.join(' + ') || 'No scope items';

    // v1 stored the raw form shape. Kept verbatim so an in-flight v1
    // record still round-trips through the old calculator.
    formDataPayload = JSON.stringify({
      propertyInfo: {
        numStories: formData.numStories || '',
        homeType: formData.homeType || '',
        foundationType: formData.foundationType || '',
        bedrooms: formData.bedrooms || '',
        fullBathrooms: formData.fullBathrooms || '',
        halfBathrooms: formData.halfBathrooms || '',
        constructionType: formData.constructionType || '',
        projectGoals: formData.projectGoals || ''
      },
      interiorRenovations: formData.interiorRenovations || {},
      additions: formData.additions || {},
      generalUpgrades: formData.generalUpgrades || {}
    });
    } // ── end v1 pricing branch ──

    // ─── HubSpot: create or update Deal (keyed by email + zip) ────────
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });

    // ─── White Label host (30 Oct 2026) ────────────────────────────────
    // An outline generated on an architect's own subdomain belongs to that
    // architect. FAIL CLOSED: a White Label hostname that resolves to no
    // architect refuses to generate rather than producing an unhosted
    // outline, because an unhosted outline is exactly the one that would
    // reach the open marketplace from the architect's own website.
    const originHostname = hostFromEvent(event);
    let host = null;
    if (isWhiteLabelHost(originHostname)) {
      host = await resolveHost(hubspotClient, originHostname);
      if (!host || host.cancelled) {
        console.error(`generate-report: White Label host ${originHostname} did not resolve — refusing`);
        return {
          statusCode: 503, headers: corsHeaders,
          body: JSON.stringify({ success: false, error: 'HOST_UNAVAILABLE',
            message: 'This page is not taking new outlines right now. Please try again shortly.' }),
        };
      }
      // The entry page already gates the ZIP; this is the same test for a
      // body that never saw the page.
      if (!host.area || !matchesServiceZips(String(formData.zipCode || '').trim(), host.area)) {
        return {
          statusCode: 400, headers: corsHeaders,
          body: JSON.stringify({ success: false, error: 'OUT_OF_AREA',
            message: `${host.firm} doesn’t serve ZIP ${formData.zipCode}. You can find an architect who does at app.scopifyapp.com.` }),
        };
      }
    }

    // Search for existing Deal by email + zip
    let existingDeal = null;
    try {
      const searchResponse = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            { propertyName: 'qpo_homeowner_email', operator: 'EQ', value: email },
            { propertyName: 'qpo_homeowner_zip',   operator: 'EQ', value: formData.zipCode }
          ]
        }],
        properties: ['qpo_homeowner_email', 'qpo_homeowner_zip', 'qpo_generation_count'],
        limit: 1
      });
      existingDeal = searchResponse.results?.[0] || null;
    } catch (searchErr) {
      console.warn('Deal search failed, creating new Deal:', searchErr.message);
    }

    // ─── Post-acceptance lock ──────────────────────────────────────────
    // The homeowner revises scope freely until an architect ACCEPTS.
    // Acceptance (offer-consultation) stamps qpo_purchased_at on that
    // architect's clone. The FIRST such stamp among any clone of this source
    // locks scope for everyone — the accepting architect holds the pen and
    // adapts on their clone; the homeowner can't move the source underneath.
    // Send + still-pending, or all-declined, stays revisable — so a QPO that
    // dies on decline never traps the homeowner and the source never dies.
    if (existingDeal) {
      try {
        const acceptedCheck = await hubspotClient.crm.deals.searchApi.doSearch({
          filterGroups: [{
            filters: [
              { propertyName: 'qpo_source_deal_id', operator: 'EQ', value: existingDeal.id },
              { propertyName: 'qpo_purchased_at', operator: 'HAS_PROPERTY' },
            ],
          }],
          properties: ['qpo_status', 'qpo_archived', 'qpo_scheduling_expired_at',
            'qpo_sched_not_now_at', 'qpo_trashed_by_architect'],
          limit: 10,
        });

        // An accepted clone only holds the lock while it is still ALIVE.
        // Five ways it dies (the last two added 15 Oct 2026: a homeowner who
        // closed with "Not right now" was left with scope locked by a
        // consultation that no longer existed), and none can be expressed as a HubSpot
        // filter: NEQ silently skips records where the property is
        // ABSENT, which is every clone that never archived. Evaluate in
        // JS against the fetched properties instead.
        const liveAccepted = (acceptedCheck.results || []).filter(c => {
          const cp = c.properties || {};
          if (cp.qpo_archived === 'true') return false;         // archived
          if (cp.qpo_status === 'declined') return false;       // architect walked
          if (cp.qpo_scheduling_expired_at) return false;       // wiped by stage-expiry-sweep
          if (cp.qpo_sched_not_now_at) return false;            // closed by the homeowner
          if (cp.qpo_trashed_by_architect === 'true') return false; // wiped or closed
          return true;
        });

        if (liveAccepted.length > 0) {
          return {
            statusCode: 409,
            headers: corsHeaders,
            body: JSON.stringify({
              success: false,
              error: 'QPO_LOCKED',
              message: 'An architect has accepted this QPO, so scope changes now happen with them during your consultation. It can no longer be revised here.'
            })
          };
        }
      } catch (lockErr) {
        // Fail open: a lookup hiccup shouldn't block a legitimate pre-acceptance revise.
        console.error('Post-acceptance lock check failed (allowing revise):', lockErr.message);
      }
    }

// ─── Homeowner state from ZIP ──────────────────────────────────────
    // Computed BEFORE dealProperties so it can be written to the deal as
    // well as the contact. Previously this lived down in the contact block
    // and ran after the deal was already created, which is why
    // homeowner_state was blank on every deal.
    //
    // 3-digit SCF prefix, not 2-digit: the 20x band splits DC / MD / VA and
    // a 2-digit map can't separate them. Full national coverage including
    // DC, PR, VI, GU and the AA/AE/AP military codes. Unassigned prefixes
    // return '' rather than guessing.
    const stateFromZip = (zip) => {
      const n = parseInt(zip, 10);
      if (!Number.isFinite(n) || n < 0 || n > 99999) return '';
      const p = Math.floor(n / 100);
      const ranges = [
        ['NY',   5,   5], ['PR',   6,   7], ['VI',   8,   8], ['PR',   9,   9],
        ['MA',  10,  27], ['RI',  28,  29], ['NH',  30,  38], ['ME',  39,  49],
        ['VT',  50,  54], ['MA',  55,  55], ['VT',  56,  59], ['CT',  60,  69],
        ['NJ',  70,  89], ['AE',  90,  98],
        ['NY', 100, 149], ['PA', 150, 196], ['DE', 197, 199],
        ['DC', 200, 200], ['VA', 201, 201], ['DC', 202, 205], ['MD', 206, 219],
        ['VA', 220, 246], ['WV', 247, 268],
        ['NC', 270, 289], ['SC', 290, 299], ['GA', 300, 319], ['FL', 320, 339],
        ['AA', 340, 340], ['FL', 341, 349], ['AL', 350, 369], ['TN', 370, 385],
        ['MS', 386, 397], ['GA', 398, 399],
        ['KY', 400, 427], ['OH', 430, 459], ['IN', 460, 479], ['MI', 480, 499],
        ['IA', 500, 528], ['WI', 530, 549], ['MN', 550, 567], ['DC', 569, 569],
        ['SD', 570, 577], ['ND', 580, 588], ['MT', 590, 599],
        ['IL', 600, 629], ['MO', 630, 658], ['KS', 660, 679], ['NE', 680, 693],
        ['LA', 700, 714], ['AR', 716, 729], ['OK', 730, 749], ['TX', 750, 799],
        ['CO', 800, 816], ['WY', 820, 831], ['ID', 832, 838], ['UT', 840, 847],
        ['AZ', 850, 865], ['NM', 870, 884], ['TX', 885, 885], ['NV', 889, 898],
        ['CA', 900, 961], ['AP', 962, 966], ['HI', 967, 968], ['GU', 969, 969],
        ['OR', 970, 979], ['WA', 980, 994], ['AK', 995, 999],
      ];
      for (const [st, lo, hi] of ranges) if (p >= lo && p <= hi) return st;
      return '';
    };
    const homeownerState = stateFromZip(formData.zipCode);

    const dealProperties = {
      dealname: `${formData.fullName} — ${formData.zipCode} QPO`,
      pipeline: 'default',
      dealstage: 'appointmentscheduled',
      qpo_homeowner_name: formData.fullName,
      qpo_homeowner_email: email,
      qpo_homeowner_phone: formData.cellPhone || '',
      qpo_homeowner_zip: formData.zipCode,
      homeowner_state: homeownerState,
      qpo_scope_summary: qpoScope,
      // Chips replaced the textarea (Sep 2026). qpo_project_goals keeps a
      // readable label list so contract Part 1 and older readers don't go
      // blank; qpo_goal_tags carries the enum for matching and the fit
      // sentence. Semicolon-delimited, per HubSpot multi-checkbox.
      qpo_goal_tags: (Array.isArray(formData.goalTags) ? formData.goalTags : []).join(';'),
      qpo_project_goals: formData.projectGoals || (Array.isArray(formData.goalTags) ? formData.goalTags.join(', ') : ''),
      qpo_line_items: JSON.stringify(lineItems),
      qpo_total_cost: String(adjustedTotal),
      qpo_low_end_cost: String(directCostsTotal),
      qpo_status: 'generated',
      qpo_generation_count: String(
        existingDeal
          ? (parseInt(existingDeal.properties.qpo_generation_count) || 0) + 1
          : 1
    ),
      qpo_form_data: formDataPayload
    };

// ─── White Label stamp ────────────────────────────────────────────
// Written only when generated on a host's site; a later Generate on
// app.scopifyapp.com leaves an existing stamp alone (the property is simply
// not in the update). REQUIRES the deal property qpo_host_architect_id to
// exist in HubSpot — a missing property rejects the WHOLE update.
if (host) {
  dealProperties.qpo_host_architect_id = host.id;
}

// ─── First-generation-only seeds ──────────────────────────────────
// Preserve homeowner's prior choice on QPO regenerate; only seed the
// "checked by default" state when the source deal is first created.
// Interior design is a goal chip now ("Help with finishes and interiors"),
// so the flag is derived from qpo_goal_tags on every generate — a Change
// Scope that adds or drops the chip carries through. No checkbox anywhere.
dealProperties.qpo_id_requested =
  (Array.isArray(formData.goalTags) && formData.goalTags.indexOf('interior-design') !== -1) ? 'true' : 'false';

if (!existingDeal) {

  // Funnel counter anchor. Stamped ONCE per unique email+zip, never on a
  // regenerate — this branch only runs when no deal already exists. The
  // "QPOs received this period" number on the inbox counts this property,
  // NOT createdate, so the count survives once expired pre-consultation
  // deals start getting wiped. A received QPO stays counted after deletion
  // because the sweep carries this timestamp forward; createdate wouldn't.
  dealProperties.qpo_counted_at = new Date().toISOString();
}

    let dealId;
    let isFirstGenerate = false;

    if (existingDeal) {
      const reviseProof = {
        email,
        phoneLast4,
        dealId: parsed.dealId || existingDeal.id,
        dealSig: parsed.dealSig,
        dealExp: parsed.dealExp,
        loginSig: parsed.loginSig,
        loginExp: parsed.loginExp,
      };
      const gate = hubspotGateSatisfied({}, reviseProof, event);
      let allowed = gate.ok;
      if (!allowed && /^\d{4}$/.test(phoneLast4)) {
        try {
          allowed = await homeownerOwnsDeal(hubspotClient, existingDeal.id, email, phoneLast4);
        } catch (ownershipErr) {
          console.error('generate-report ownership check failed:', ownershipErr.message);
          return {
            statusCode: 503,
            headers: corsHeaders,
            body: JSON.stringify({ success: false, error: 'Unable to verify access. Please try again.' }),
          };
        }
      }
      if (!allowed) {
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify({
            success: false,
            error: 'We could not verify access to revise this outline.',
            code: 'SIGN_IN_FAILED',
          }),
        };
      }
      if (!/^\d{4}$/.test(phoneLast4)) {
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify({
            success: false,
            error: 'We could not verify access to revise this outline.',
            code: 'SIGN_IN_FAILED',
          }),
        };
      }
      const ownsDeal = await homeownerOwnsDeal(
        hubspotClient,
        existingDeal.id,
        email,
        phoneLast4,
      );
      if (!ownsDeal) {
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify({
            success: false,
            error: 'We could not verify access to revise this outline.',
            code: 'SIGN_IN_FAILED',
          }),
        };
      }
      // Update existing Deal
      await hubspotClient.crm.deals.basicApi.update(existingDeal.id, {
        properties: dealProperties
      });
      dealId = existingDeal.id;
      console.log(`QPO Deal updated (${dealId}) for: ${email}`);
    } else {
      // Create new Deal
      const createResponse = await hubspotClient.crm.deals.basicApi.create({
        properties: dealProperties
      });
      dealId = createResponse.id;
      isFirstGenerate = true;
      console.log(`QPO Deal created (${dealId}) for: ${email}`);
    }

// ─── HubSpot Forms API: attribution-bearing submission ─────────────
    // MUST run before the CRM create below. Original Source is stamped once,
    // at contact creation, and is never rewritten — so a contact born via the
    // CRM API is permanently "Offline sources / INTEGRATION". Submitting the
    // form first, carrying the hubspotutk cookie, lets HubSpot resolve the
    // real session and set source, drill-downs, referrer and first page seen.
    // Portal is in the NA2 region (js-na2.hs-scripts.com), so the endpoint is
    // api-na2.hsforms.com — the plain api.hsforms.com host returns a 404 that
    // reads like a bad form GUID.
    const attribution = parsed.attribution || {};
    if (attribution.hutk) {
      const formFields = [
        { objectTypeId: '0-1', name: 'email',     value: email },
        { objectTypeId: '0-1', name: 'firstname', value: formData.fullName.split(' ')[0] || '' },
        { objectTypeId: '0-1', name: 'lastname',  value: formData.fullName.split(' ').slice(1).join(' ') || '' },
        { objectTypeId: '0-1', name: 'phone',     value: formData.cellPhone || '' },
        { objectTypeId: '0-1', name: 'zip',       value: formData.zipCode || '' }
      ].filter(f => f.value !== '');

      try {
        const formRes = await fetch(
          'https://api-na2.hsforms.com/submissions/v3/integration/submit/242039746/f9a565f6-297b-4388-9c6b-7ccdb36082aa',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              submittedAt: Date.now(),
              fields: formFields,
              context: {
                hutk: attribution.hutk,
                pageUri: attribution.pageUri || attribution.landingPage || '',
                pageName: attribution.pageName || 'Scopify QPO Calculator'
              }
            })
          }
        );
        if (formRes.ok) {
          console.log('HubSpot form submitted (attribution):', email);
        } else {
          console.error('HubSpot form submit failed:', formRes.status, await formRes.text());
        }
      } catch (formErr) {
        console.error('HubSpot form submit error:', formErr);
      }
    } else {
      console.log('No hubspotutk on request — contact gets no session attribution:', email);
    }


    // ─── HubSpot: create or update Contact ─────────────────────────────
    // homeownerState computed above, alongside dealProperties.
    const contactProperties = {
      email: email,
      firstname: formData.fullName.split(' ')[0] || '',
      lastname: formData.fullName.split(' ').slice(1).join(' ') || '',
      phone: formData.cellPhone || '',
      zip: formData.zipCode || '',
      state: homeownerState,
      hs_lead_status: 'NEW',
      lifecyclestage: 'lead',
      scopify_contact_type: 'homeowner'
    };

    try {
      await hubspotClient.crm.contacts.basicApi.create({
        properties: contactProperties
      });
      console.log('HubSpot contact created:', email);
    } catch (hubspotError) {
      if (hubspotError.statusCode === 409) {
        try {
          // The form submission above now creates the contact for every
          // first-time homeowner, so this 409 path is the normal path, not
          // the exception. HubSpot's search index is eventually consistent
          // and can miss a record created seconds ago, which would silently
          // drop scopify_contact_type — so retry once before giving up.
          let contactSearch = { results: [] };
          for (let attempt = 0; attempt < 2; attempt++) {
            contactSearch = await hubspotClient.crm.contacts.searchApi.doSearch({
              filterGroups: [{
                filters: [{ propertyName: 'email', operator: 'EQ', value: email }]
              }],
              properties: ['email'],
              limit: 1
            });
            if (contactSearch.results?.length > 0) break;
            if (attempt === 0) await new Promise(r => setTimeout(r, 1500));
          }
          if (contactSearch.results?.length > 0) {
            await hubspotClient.crm.contacts.basicApi.update(
              contactSearch.results[0].id,
              { properties: contactProperties }
            );
            console.log('HubSpot contact updated:', email);
          } else {
            console.error('Contact not found after form submit — Scopify properties NOT set:', email);
          }
        } catch (updateError) {
          console.error('Error updating HubSpot contact:', updateError);
        }
      } else {
        console.error('Error creating HubSpot contact:', hubspotError);
      }
    }

    // ─── Associate Contact with Deal ───────────────────────────────────
    try {
      const contactSearch = await hubspotClient.crm.contacts.searchApi.doSearch({
        filterGroups: [{
          filters: [{ propertyName: 'email', operator: 'EQ', value: email }]
        }],
        properties: ['email'],
        limit: 1
      });
      if (contactSearch.results?.length > 0) {
        await hubspotClient.crm.deals.associationsApi.create(
          dealId,
          'contacts',
          contactSearch.results[0].id,
          [{ associationCategory: 'HUBSPOT_DEFINED', associationTypeId: 3 }]
        );
        console.log('Deal associated with contact:', email);
      }
    } catch (assocError) {
      console.error('Error associating deal with contact:', assocError);
    }

    // ─── Welcome email — first Generate only ──────────────────────────
    if (isFirstGenerate) {
      const firstName = formData.fullName.split(' ')[0] || 'there';
      const cellDigits = (formData.cellPhone || '').replace(/\D/g, '');
      const last4 = cellDigits.slice(-4);
      // Must await — Lambda kills the function on return, which would
      // truncate any in-flight SMTP connection. sendNotification has its
      // own internal try/catch, so awaiting won't propagate failures.
      await sendNotification('homeowner-welcome', email, {
        firstName,
        qpoDealId: dealId,
        last4,
        // White Label: links in the welcome email go back to the host's own
        // subdomain. Passed here because HubSpot search would not yet see
        // the stamp this function wrote a moment ago.
        hostDomain: host ? host.domain : undefined,
      });
    }

    // ─── Return dealId so frontend can redirect to qpo.html ───────────
    const linkToken = signDealAccessToken(dealId, { email });
    const loginToken = signLoginTicket(email, phoneLast4);
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        dealId: dealId,
        total: adjustedTotal,
        ...(linkToken || {}),
        ...(loginToken || {}),
      })
    };

  } catch (error) {
    console.error('Error generating QPO:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: error.message })
    };
  }
};