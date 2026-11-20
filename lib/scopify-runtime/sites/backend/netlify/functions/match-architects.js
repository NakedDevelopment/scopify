const hubspot = require('../../../../hubspot.cjs');
// White Label (30 Oct 2026): host mode and the no-overlap rule. One
// decision function shared with send-qpo.js so what is shown and what is
// allowed can never disagree.
const { hostFromEvent, resolveHost, clonesForHomeowner, decideRouting, blockedMessage } = require('./white-label');
const { authorizeDealRead, readHomeownerCreds } = require('../../../../deal-access.cjs');
const {
  normalizeHomeownerInput,
  clientIpFromEvent,
  isBlocked,
  recordFailure,
  ensureMinAuthDelay,
  verifyHomeownerContact,
  GENERIC_AUTH_BODY,
} = require('../../../../homeowner-auth-limit.cjs');

exports.handler = async (event) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: corsHeaders, body: '' };
  }

  const zip = event.queryStringParameters?.zip;
  if (!zip || zip.length !== 5) {
    return {
      statusCode: 400,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: 'Missing or invalid zip parameter' })
    };
  }

// Optional: homeowner email for cross-QPO exclusion (declined / auto-expired).
    // When absent (e.g. first-time visitor before credentials), no exclusion applied.
    let homeownerEmail = (event.queryStringParameters?.email || '').toLowerCase().trim();
    
    // Optional: the deal being sent. send.html passes it; qpo.html does not.
    // With it, the refinish-only gate, goal-tag ranking, budget, and the
    // 3-card cap read from THIS QPO instead of "most recent deal for this
    // email+zip". Without it, behaviour is the pre-16 Sep 2026 pool.
    const dealId = (event.queryStringParameters?.dealId || '').trim();

  try {
    const hubspotClient = new hubspot.Client({ accessToken: process.env.HUBSPOT_ACCESS_TOKEN });
    const query = event.queryStringParameters || {};
    if (dealId) {
      const access = await authorizeDealRead(query, dealId, hubspotClient, event);
      if (!access.ok) {
        return {
          statusCode: access.statusCode,
          headers: corsHeaders,
          body: JSON.stringify({ success: false, error: access.error, code: access.code }),
        };
      }
      const dealRow = await hubspotClient.crm.deals.basicApi.getById(dealId, ['qpo_homeowner_email']);
      const dealOwnerEmail = String(dealRow.properties?.qpo_homeowner_email || '').toLowerCase().trim();
      if (!dealOwnerEmail) {
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify(GENERIC_AUTH_BODY),
        };
      }
      const creds = readHomeownerCreds(query);
      if (creds.email && creds.email !== dealOwnerEmail) {
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify(GENERIC_AUTH_BODY),
        };
      }
      homeownerEmail = dealOwnerEmail;
    } else if (homeownerEmail) {
      const startedAt = Date.now();
      const ip = clientIpFromEvent(event);
      const creds = readHomeownerCreds(query);
      const normalized = normalizeHomeownerInput(homeownerEmail, creds.phoneLast4);
      const deny = async () => {
        await recordFailure(normalized.email || homeownerEmail, ip);
        await ensureMinAuthDelay(startedAt);
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify(GENERIC_AUTH_BODY),
        };
      };
      if (!normalized.valid || (await isBlocked(normalized.email, ip))) {
        return deny();
      }
      let verified;
      try {
        verified = await verifyHomeownerContact(hubspotClient, normalized.email, normalized.phoneLast4);
      } catch (error) {
        console.error('match-architects contact check failed:', error.message);
        return {
          statusCode: 503,
          headers: corsHeaders,
          body: JSON.stringify({ success: false, error: 'Unable to verify access. Please try again.' }),
        };
      }
      if (!verified.ok) return deny();
    }

    // ── Build exclusion set: architects this homeowner has burned through ──
    //    Recent (30d) declines + auto-expires for same email+zip combo.
    //    Homeowner-initiated abandons are NOT excluded — their choice, not a system bar.
    const excludedArchitectEmails = new Set();
    let homeownerBudget = null;
    if (homeownerEmail) {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

      const exclusionRes = await hubspotClient.crm.deals.searchApi.doSearch({
        filterGroups: [{
          filters: [
            { propertyName: 'qpo_homeowner_email', operator: 'EQ', value: homeownerEmail },
            { propertyName: 'qpo_homeowner_zip', operator: 'EQ', value: zip },
            { propertyName: 'hs_lastmodifieddate', operator: 'GT', value: thirtyDaysAgo },
          ]
        }],
        properties: ['qpo_matched_architect', 'qpo_status', 'qpo_archive_reason', 'qpo_total_cost', 'qpo_source_deal_id',
          // Closed before scheduling (31 Oct 2026) — see closedBeforeScheduling().
          'qpo_archived', 'qpo_trashed_by_architect', 'qpo_close_reason',
          'qpo_scheduling_expired_at', 'qpo_sched_not_now_at'],
        sorts: [{ propertyName: 'hs_lastmodifieddate', direction: 'DESCENDING' }],
        limit: 100,
      });

      for (const d of (exclusionRes.results || [])) {
        const archEmail = (d.properties.qpo_matched_architect || '').toLowerCase();
        if (!archEmail) continue;
        const isDeclined = d.properties.qpo_status === 'declined';
        const isAutoExpired = (d.properties.qpo_archive_reason || '').startsWith('auto-expired-');
        if (isDeclined || isAutoExpired) excludedArchitectEmails.add(archEmail);
        // Already holding a live consultation on THIS deal. send.html hides
        // these client-side; excluding them here too keeps the 3-card cap
        // honest — otherwise the top three could all be architects the
        // homeowner has already sent to.
        //
        // A request that closed before any consultation (lapsed, or "Not right
        // now") is NOT live (31 Oct 2026): the homeowner may send this outline
        // to that architect again, as a new request they accept or decline.
        // Excluding it here hid the architect from send.html and made the
        // return impossible.
        if (dealId && String(d.properties.qpo_source_deal_id || '') === dealId && !isDeclined
            && !closedBeforeScheduling(d.properties)) {
          excludedArchitectEmails.add(archEmail);
        }
      }

      // Homeowner's current construction budget = qpo_total_cost on most recent QPO deal.
      // Results are sorted DESC by hs_lastmodifieddate, so first non-empty wins.
      // qpo_total_cost is the HIGH-END cost — architect's min compared against this.
      for (const d of (exclusionRes.results || [])) {
        const cost = parseFloat(d.properties.qpo_total_cost);
        if (!isNaN(cost) && cost > 0) {
          homeownerBudget = cost;
          break;
        }
      }
    }

    // ── The QPO itself (16 Sep 2026) ─────────────────────────────────
    // Goal tags rank; spaces decide refinish-only; total cost overrides
    // the most-recent-deal guess above. All three are pass-through when
    // the deal can't be read, so a bad id degrades to the plain pool.
    let goalTags = [];
    let refinishOnly = false;
    let dealHostId = '';
    if (dealId) {
      try {
        const deal = await hubspotClient.crm.deals.basicApi.getById(dealId,
          ['qpo_goal_tags', 'qpo_form_data', 'qpo_total_cost', 'qpo_host_architect_id']);
        const p = deal.properties || {};
        dealHostId = p.qpo_host_architect_id || '';
        goalTags = (p.qpo_goal_tags || '').split(';').map(s => s.trim()).filter(Boolean);
        const cost = parseFloat(p.qpo_total_cost);
        if (!isNaN(cost) && cost > 0) homeownerBudget = cost;
        let spaces = [];
        try { spaces = JSON.parse(p.qpo_form_data || '{}').spaces || []; } catch (_) { spaces = []; }
        refinishOnly = isRefinishOnly(spaces);
      } catch (e) {
        console.warn('match-architects: could not read deal', dealId, e.message);
      }
    }

    // ── White Label: host mode and the no-overlap rule ──────────────
    // Decided BEFORE the pool is read. In host mode the pool is never
    // fetched, so no other firm is named or even loaded for a homeowner
    // who came from an architect's own site.
    //
    // Host mode skips the budget floor and the refinish-only gate: those
    // shape what Scopify OFFERS from its pool. A homeowner on an
    // architect's own site was not offered anything — she walked in.
    // Service area and pause still apply; they are the architect's own
    // declaration of where and whether they work.
    const originHost = await resolveHost(hubspotClient, hostFromEvent(event));
    let routing = null;
    if (originHost || dealHostId || homeownerEmail) {
      const clones = homeownerEmail ? await clonesForHomeowner(hubspotClient, homeownerEmail) : [];
      routing = await decideRouting(hubspotClient, {
        originHost, deal: { qpo_host_architect_id: dealHostId }, dealId, clones,
      });
    }

    if (routing && routing.mode === 'host') {
      const h = routing.host;
      const funnel = { host: true, inArea: 0, takesRefinish: 0, available: 0, refinishOnly, goalCount: goalTags.length };
      if (routing.blocked) {
        return respond(corsHeaders, [], 'host', funnel, {
          host: { firm: h.firm }, blocked: true, blockedReason: routing.reason,
          blockedMessage: blockedMessage(routing.reason, h),
        });
      }
      const serves = !!h.area && matchesServiceZips(zip, h.area);
      const usable = serves && !h.paused && !h.cancelled;
      if (usable) { funnel.inArea = funnel.takesRefinish = funnel.available = 1; }
      const cards = usable ? [formatContact(h.raw, matchedGoals(h.raw, goalTags))] : [];
      return respond(corsHeaders, cards, 'host', funnel, { host: { firm: h.firm }, blocked: false });
    }

    if (routing && routing.blocked) {
      return respond(corsHeaders, [], 'pool', {
        inArea: 0, takesRefinish: 0, available: 0, refinishOnly, goalCount: goalTags.length,
      }, {
        host: routing.host ? { firm: routing.host.firm } : null, blocked: true,
        blockedReason: routing.reason, blockedMessage: blockedMessage(routing.reason, routing.host),
      });
    }

    // ── One pool. Exclusivity dropped 22 Aug 2026 ─────────────────
    //
    // There used to be two tiers. Tier 1 selected architects on
    // scopify_beta_tester = 'true' and, if ANY of them claimed the
    // homeowner's zip, early-returned — so no other architect was ever
    // shown for that zip. Tier 2 ran only when no beta claimed it.
    //
    // That was the right promise for a closed beta: ten firms were asked to
    // try an empty marketplace, and a protected market was what they got in
    // return. It stops being right the moment anyone pays. scopify_beta_tester
    // now means SIX MONTHS FREE — a billing exemption, nothing else — and a
    // billing exemption must not decide who receives work. Left as it was,
    // the twelve exempt architects would have held permanent monopolies over
    // their markets while every paying architect was locked out of them.
    //
    // The flag survives, and stays out of this file. Billing reads it;
    // matching does not.
    //
    // WHY THERE IS NO PRESENTABILITY FILTER HERE: there does not need to be.
    // Matching requires a declared service area, and only the thirteen
    // architects who have actually set one can satisfy it. The other ~510
    // directory records reached matching solely through Tier 2's last-resort
    // fallback — "if no service prefixes are set, match on the firm's own zip
    // prefix" — which is gone below. An architect who has never declared a
    // service area has not agreed to serve anywhere.
    //
    // scopify_profile_complete is deliberately NOT read. It reads false for
    // nine of the twelve betas, all of whom have three portfolio images and a
    // service area, because until 21 Aug completeness also required a terms
    // confirmation no UI could produce. It only recomputes when an architect
    // saves their profile, so those values are frozen pre-split and would
    // drop three quarters of the panel.
    // Two groups OR together. ~520 directory contacts hold a password;
    // only those who declared a service area can match, and a limit of
    // 100 with no paging was silently dropping everyone past the first
    // page.
    const poolResponse = await hubspotClient.crm.contacts.searchApi.doSearch({
      filterGroups: [
        // No images, no match; no aspirations, no match. The card needs
        // the portfolio to show anything, and the aspirations are what
        // rank it — an architect missing either has not finished
        // onboarding. Same bar the OS inbox gate enforces. The property
        // is still named scopify_specializations; only the label moved.
        { filters: [
          { propertyName: 'scopify_os_password',        operator: 'HAS_PROPERTY' },
          { propertyName: 'scopify_service_prefixes',   operator: 'HAS_PROPERTY' },
          { propertyName: 'scopify_portfolio_images',   operator: 'HAS_PROPERTY' },
          { propertyName: 'scopify_specializations',    operator: 'HAS_PROPERTY' }
        ] },
        { filters: [
          { propertyName: 'scopify_os_password',        operator: 'HAS_PROPERTY' },
          { propertyName: 'scopify_service_zips',       operator: 'HAS_PROPERTY' },
          { propertyName: 'scopify_portfolio_images',   operator: 'HAS_PROPERTY' },
          { propertyName: 'scopify_specializations',    operator: 'HAS_PROPERTY' }
        ] }
      ],
      properties: [
        'firstname', 'lastname', 'email', 'company', 'website',
        'city', 'state', 'zip', 'scopify_service_zips', 'scopify_service_prefixes',
        'scopify_portfolio_images', 'scopify_min_budget', 'scopify_paused',
        'scopify_specializations', 'scopify_takes_refinish_only'
      ],
      limit: 100
    });

    // ── Gates, in order. Each count is what survived so far. ─────────
    // inArea        serves the zip, not paused, not burned/engaged
    // takesRefinish inArea minus architects who skip refinish-only work
    //               (only bites when the QPO is refinish-only)
    // available     takesRefinish minus architects whose minimum the
    //               QPO doesn't meet
    // send.html reads the funnel to say which step went to zero.
    const inArea = (poolResponse.results || [])
      .filter(c => {
        // Profile UI writes scopify_service_prefixes; the legacy beta seed
        // lives in scopify_service_zips. Prefer prefixes, fall back to zips.
        // No third fallback to the firm's own zip — see above.
        const area = c.properties.scopify_service_prefixes || c.properties.scopify_service_zips;
        return area && matchesServiceZips(zip, area);
      })
      .filter(c => !excludedArchitectEmails.has((c.properties.email || '').toLowerCase()))
      .filter(c => !isPaused(c));

    const takesRefinish = inArea.filter(c => !refinishOnly || takesRefinishOnly(c));
    const available = takesRefinish.filter(c => meetsArchitectBudget(c, homeownerBudget));

    // ── Rank by goal ∩ specialization, then cap. ─────────────────────
    // Goals and specializations share one 14-id vocabulary, so fit is a
    // plain intersection count. Nothing is EXCLUDED on it — an architect
    // with no specializations saved simply scores 0 and sorts last. Sort
    // is stable, but ties do NOT keep HubSpot order (21 Sep 2026): the
    // homeowner now sees these numbered 1-2-3, so a fixed tie-break would
    // park the same architect at #3 every time. Ties break on a hash of
    // deal + architect — stable for this homeowner across reloads, shared
    // out fairly across homeowners. Scopify shows at most three
    // architects per QPO; a returning homeowner gets the next three
    // because the ones already sent to are excluded above.
    const tieSeed = dealId || homeownerEmail || zip;
    const tieKey = (id) => require('crypto').createHash('sha256')
      .update(tieSeed + ':' + id).digest('hex');
    const matches = available
      .map(c => ({ c, matched: matchedGoals(c, goalTags), tie: tieKey(c.id) }))
      .sort((a, b) => (b.matched.length - a.matched.length)
        || (a.tie < b.tie ? -1 : a.tie > b.tie ? 1 : 0))
      .slice(0, MAX_PRESENTED)
      .map(x => formatContact(x.c, x.matched));

    const funnel = {
      inArea: inArea.length,
      takesRefinish: takesRefinish.length,
      available: available.length,
      refinishOnly,
      goalCount: goalTags.length,
    };

    // matchType is vestigial — it distinguished 'beta' from 'regional', and
    // qpo.html, its only caller, reads architects[] and ignores it entirely.
    // Kept in the response shape rather than removed, so a client that does
    // start reading it gets a truthful value instead of undefined.
    return respond(corsHeaders, matches, matches.length > 0 ? 'regional' : 'none', funnel);

  } catch (error) {
    console.error('Error matching architects:', error);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ success: false, error: error.message })
    };
  }
};

const MAX_PRESENTED = 3;

// ── Closed before scheduling (31 Oct 2026) ────────────────────
// Same rule as send-qpo.js, get-consultation-status.js and get-qpos.js
// (OS) — keep all four identical. A clone that ended before any
// consultation: lapsed, "Not right now", or (pre-wipe) auto-archived for
// not scheduling.
const CLOSED_UNSCHEDULED_REASONS = new Set(['scheduling-window-expired', 'homeowner-not-now']);
function closedBeforeScheduling(p) {
  if (!p) return false;
  if (p.qpo_status === 'converted' || p.qpo_status === 'declined') return false;
  if (p.qpo_trashed_by_architect === 'true' && (
        CLOSED_UNSCHEDULED_REASONS.has(p.qpo_close_reason) ||
        !!p.qpo_scheduling_expired_at ||
        !!p.qpo_sched_not_now_at)) return true;
  return p.qpo_archived === 'true'
    && /^Homeowner didn't schedule/i.test(String(p.qpo_archive_reason || ''));
}

/**
 * Refinish-only QPO: every space is at Replace / Refinish and nothing is
 * an addition. Spaces-only by ruling (16 Sep 2026) — house-level upgrades
 * (roof, windows) do not lift a job out of refinish-only; a new roof plus a
 * bathroom refinish is still not a design project. No spaces = not
 * refinish-only (nothing to be only).
 */
function isRefinishOnly(spaces) {
  if (!Array.isArray(spaces) || spaces.length === 0) return false;
  return spaces.every(s =>
    s.mode !== 'addition' && /^replace/i.test(String(s.intensity || '')));
}

/**
 * Refinish gate: 'true' means the architect takes refinish-only projects.
 * Absent (never saved My Practice) reads as does-not-take, same as false —
 * an architect who hasn't said yes to refinish work hasn't agreed to it.
 */
function takesRefinishOnly(contact) {
  return contact.properties.scopify_takes_refinish_only === 'true';
}

/**
 * The goal tags this architect has declared as specializations, returned
 * in the homeowner's own goal order so a renderer can print them as the
 * homeowner wrote them. The count is .length — the sort reads that, a
 * card can print either. Nothing is excluded on it: an architect with no
 * specializations saved returns [], scores 0, and sorts last.
 */
function matchedGoals(contact, goalTags) {
  if (!goalTags.length) return [];
  const specs = new Set((contact.properties.scopify_specializations || '')
    .split(';').map(s => s.trim()).filter(Boolean));
  return goalTags.filter(t => specs.has(t));
}

/**
 * Pause gate: an architect who has paused is out of MATCHING entirely.
 *
 * Evaluated in JS rather than as a HubSpot filter on purpose. A search
 * filter of NEQ 'true' silently drops every architect who has never
 * touched the toggle, because HubSpot excludes records where the
 * property is absent — which is all ten beta architects today. Pull
 * the property, test it here.
 *
 * Pause does NOT touch clones already in an architect's Inbox. Those
 * are resolved by declining them ("Too many active projects"), which
 * triggers a fresh matching round the paused architect is excluded from.
 */
function isPaused(contact) {
  return contact.properties.scopify_paused === 'true';
}

/**
 * Budget gate: homeowner's high-end QPO cost must meet or exceed architect's minimum.
 *   - homeownerBudget null/0  → no QPO context (anonymous browse, missing data) → pass-through
 *   - architect min null/0    → architect hasn't set a floor → pass-through
 *   - otherwise               → qpo_total_cost >= scopify_min_budget
 */
function meetsArchitectBudget(contact, homeownerBudget) {
  if (!homeownerBudget || homeownerBudget <= 0) return true;
  const min = parseFloat(contact.properties.scopify_min_budget);
  if (isNaN(min) || min <= 0) return true;
  return homeownerBudget >= min;
}

// Exported for send-qpo.js, which re-runs the same test at send time.
// Duplicating this would create a seventh mirror file to keep in step, on
// the one function that decides whether an architect serves an address.
exports.matchesServiceZips = matchesServiceZips;

/**
 * Check if a homeowner's zip matches an architect's service zip patterns.
 * Supports:
 *   "07*"         → wildcard prefix, matches any zip starting with "07"
 *   "29302"       → exact match
 *   "07*, 08*"    → comma-separated, mix of wildcards and exact
 */
function matchesServiceZips(homeownerZip, serviceZipsStr) {
  const patterns = serviceZipsStr.split(',').map(s => s.trim()).filter(Boolean);
  for (const pattern of patterns) {
    if (pattern.endsWith('*')) {
      const prefix = pattern.slice(0, -1);
      if (homeownerZip.startsWith(prefix)) return true;
    } else if (pattern.length === 3) {
      // Bare 3-digit code = prefix match (e.g. "070" matches "07043")
      if (homeownerZip.startsWith(pattern)) return true;
    } else {
      if (homeownerZip === pattern) return true;
    }
  }
  return false;
}

function formatContact(c, matched) {
  return {
    // The HubSpot contact id, and NOT the email address. Changed 1 Sep 2026.
    //
    // This endpoint fires when a homeowner opens their QPO page, before they
    // have chosen anybody — so `email` put the address of EVERY architect
    // matched to that ZIP into the browser. Not one architect they were
    // working with: the whole local panel, on a page that is entirely
    // pre-signature.
    //
    // qpo.html never rendered any of it. It used the address purely as an
    // identity key, to tell an architect card apart from an existing
    // consultation. An id does that job exactly as well and is worthless off
    // the platform.
    //
    // send-qpo.js resolves this id back to an architect server-side. That is
    // the other half of the change and the more important one — see the note
    // there about what a browser-supplied email address used to be able to do.
    id: c.id,
    name: [c.properties.firstname, c.properties.lastname].filter(Boolean).join(' '),
    company: c.properties.company || '',
    city: c.properties.city || '',
    state: c.properties.state || '',
    website: c.properties.website || '',
    portfolioImages: c.properties.scopify_portfolio_images || '',
    // Fit, carried but not yet rendered. matchedGoals holds goal ids from
    // the shared 14-id vocabulary; the label map lives in index.html.
    // matchScore is its length — over funnel.goalCount if a percentage is
    // ever wanted, which is the only denominator that isn't a guess.
    matchedGoals: matched || [],
    matchScore: (matched || []).length
  };
}

// `extra` (White Label, 30 Oct 2026): { host, blocked, blockedReason,
// blockedMessage }. Absent on an ordinary pool response, so existing
// callers see exactly the shape they always did.
function respond(headers, architects, matchType, funnel, extra) {
  return {
    statusCode: 200,
    headers,
    body: JSON.stringify(Object.assign(
      { success: true, architects, matchType, funnel: funnel || null },
      extra || {}
    ))
  };
}