// ══════════════════════════════════════════════════════════════
// UPDATE-PROFILE.JS — Save architect profile to HubSpot
// ══════════════════════════════════════════════════════════════
// CHANGES (Aug 3, 2026) — full replacement, structural:
//
//  1. SCOPIFY DAY + SLOT TIMES replace the scheduling URL as the
//     availability requirement. Days and slots CROSS-PRODUCT: an
//     architect on Wed+Thu offering 12:30 and 4:30 has four slots.
//     Floor is 3, computed as standingDays × slots.
//
//  2. TUESDAY IS OVERFLOW, NOT CAPACITY. It is a valid stored value
//     but does NOT count toward the 3-slot floor, and is only ever
//     surfaced to a homeowner when the standing days (Wed/Thu/Fri)
//     have nothing bookable inside their window. The tier is a
//     property of the VALUE, not a separate property — one place
//     to look, nothing to drift.
//
//  3. PRESENCE-AWARE WRITES. Previously portfolioImages and
//     projectTypes were written unconditionally, so any caller
//     sending a subset blanked them. The Inbox pause toggle is
//     exactly such a caller — it sends contactId + paused and
//     nothing else. Every property now writes only when its key
//     was actually present in the request body.
//
//  4. scopify_scheduling_url IS NO LONGER WRITTEN unless explicitly
//     provided. The field is coming out of the profile UI, but the
//     external link is still the live booking mechanism until the
//     in-platform surface ships. Writing '' on every save would
//     blank ten architects' URLs in one afternoon.
//
//  5. ENUM VALUES ARE VALIDATED, NOT COERCED. HubSpot rejects the
//     WHOLE patch when an enumeration receives a value outside its
//     option list, and does so quietly. Invalid days or slots now
//     400 loudly rather than silently dropping a save.
//
//  6. PAUSE STAMPS ON TRANSITION ONLY. scopify_paused_at is set
//     when false→true and cleared on true→false. Re-stamping on
//     every save while paused would reset the still-paused nudge
//     cadence forever. Requires reading current state first.
// ══════════════════════════════════════════════════════════════



const HUBSPOT_TOKEN = process.env.HUBSPOT_TOKEN;

// ── Enumeration option lists ─────────────────────────────────
// These MUST match the HubSpot property options byte for byte.
// Verified against portal 242039746 on Aug 3, 2026:
//   scopify_day        → Wednesday, Thursday, Friday, Tuesday
//   scopify_slot_times → 12:30-1:30, 2:30-3:30, 4:30-5:30
// Multi-value enumerations serialise SEMICOLON-delimited.
const STANDING_DAYS = ['Wednesday', 'Thursday', 'Friday'];
const OVERFLOW_DAYS = ['Tuesday'];
const VALID_DAYS = [...STANDING_DAYS, ...OVERFLOW_DAYS];
const VALID_SLOTS = ['12:30-1:30', '2:30-3:30', '4:30-5:30'];

// ── On-site availability ─────────────────────────────────────
// A SECOND, SEPARATE calendar:
//   scopify_onsite_day        → same weekdays as the virtual grid
//   scopify_onsite_slot_times → 9:30-10:30, 4:30-5:30
//
// STANDING DAYS ONLY — Wed/Thu/Fri. Overflow is a throttle on virtual
// capacity, withholding Tuesday until the standing days come back empty;
// a site-visit grid has nothing to throttle, so Tuesday is not on offer
// rather than being promoted to a peer. The scopify_onsite_day enum in
// HubSpot still lists Tuesday and that is harmless — this list is the gate.
//
// The TIMES are not shared with the virtual list either, and must
// not be aliased to VALID_SLOTS: on-site sits at the ends of the day
// because most homeowners can't host a walkthrough mid-workday. 9:30 is
// the only AM time in the system.
//
// These strings must stay byte-identical to the HubSpot enum options and
// to ONSITE_SLOT_START in get-slots.js — that is a lookup table, not a
// parser, and an unrecognised key is dropped silently rather than raising.
//
// No MIN_SLOTS floor. Site visits are not every architect's practice, and
// an empty on-site calendar is a real answer meaning "I don't do them",
// not an incomplete profile.
const VALID_ONSITE_DAYS = STANDING_DAYS;
const VALID_ONSITE_SLOTS = ['9:30-10:30', '4:30-5:30'];

// Minimum bookable slots an architect must offer, counting standing
// days only. Three is a FLOOR, not a ceiling — the ceiling is 9.
const MIN_SLOTS = 3;

// Was this key actually sent? Distinguishes "clear this field" from
// "this caller doesn't manage this field." undefined = not managed.
// Mirrors the values on contact.scopify_specializations (and deal
// qpo_goal_tags) byte for byte. Edit HubSpot and this list together.
const SPECIALIZATION_IDS = [
  'old-charm-character', 'historic-preservation', 'open-concept-living',
  'ample-natural-light', 'built-ins-millwork', 'interior-design',
  'energy-efficiency', 'mobility-access', 'growing-family', 'office-study',
  'indoor-outdoor', 'gathering-spaces', 'working-kitchen', 'multigenerational',
];
const SPEC_MAX = 6;
// Floor raised from 1 to 3 on 18 Sep 2026 with the aspirations reframe.
// Three is the point where a declaration means something: an architect
// who claims six has claimed nothing. Mirrors SPEC_MIN in app.jsx.
const SPEC_MIN = 3;
// The day hasSpecialization joins the completeness gate. One week after
// the field shipped (14 Sep 2026).
const SPEC_GATE_AT = Date.parse('2026-09-21T00:00:00-04:00');

function sent(body, key) {
  return Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
}

// HubSpot serialises checkbox properties as the STRINGS "true"/"false".
function isTrue(v) {
  return v === true || v === 'true';
}

// Normalise an incoming array-or-string enum selection to a clean
// array of trimmed, de-duplicated, non-empty values.
function toOptionList(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : String(raw || '').split(';');
  return [...new Set(arr.map(s => String(s || '').trim()).filter(Boolean))];
}

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ error: "POST only" }) };
  }

  const bad = (code, error, extra) => ({
    statusCode: code,
    headers,
    body: JSON.stringify(Object.assign({ error }, extra || {})),
  });

  try {
    const body = JSON.parse(event.body || '{}');
    const {
      contactId, schedulingUrl, portfolioImages, projectTypes,
      specializations, takesRefinishOnly,
      firm, serviceZips, minBudget, scopifyDay, slotTimes, paused,
      onsiteDay, onsiteSlotTimes,
      feeRate, heroImage, renewalMonths,
      contractIncluded, contractKeyTerms, contractSeparate,
      contractConditions, contractAdditional, contractExcluded,
      confirmTerms, captions,
    } = body;

    if (!contactId) return bad(400, "contactId required");

    // ── Read current state ──────────────────────────────────
    // Needed for two reasons: the pause transition stamp, and
    // evaluating completeness against fields THIS caller didn't
    // send. A partial save must not report the profile incomplete
    // just because it wasn't carrying the other half.
    let current = {};
    try {
      const curRes = await fetch(
        `https://api.hubapi.com/crm/v3/objects/contacts/${contactId}` +
        `?properties=scopify_day,scopify_slot_times,scopify_paused,scopify_hero_image,` +
        `scopify_onsite_day,scopify_onsite_slot_times,` +
        `scopify_portfolio_images,scopify_project_types,scopify_profile_complete,` +
        `scopify_specializations,scopify_takes_refinish_only,` +
        `architect_fee_rate,architect_renewal_months,` +
        `architect_terms_confirmed_at,architect_terms_version,` +
        `architect_services_included,architect_services_key_terms,` +
        `architect_services_separate,architect_general_conditions,` +
        `architect_additional_terms,architect_services_excluded`,
        { headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}` } }
      );
      if (curRes.ok) {
        const curData = await curRes.json();
        current = curData.properties || {};
      } else {
        console.error("Current-state read failed:", curRes.status, await curRes.text());
        return bad(500, "Couldn't load your current profile. Please try again.");
      }
    } catch (e) {
      console.error("Current-state read threw:", e.message);
      return bad(500, "Couldn't load your current profile. Please try again.");
    }

    const properties = {};

    // ── Scopify Day ─────────────────────────────────────────
    let days = toOptionList(current.scopify_day);
    if (sent(body, 'scopifyDay')) {
      days = toOptionList(scopifyDay);
      const invalid = days.filter(d => !VALID_DAYS.includes(d));
      if (invalid.length) {
        return bad(400, `Unrecognised consultation day: ${invalid.join(', ')}`);
      }
      properties.scopify_day = days.join(';');
    }

    // ── Slot times ──────────────────────────────────────────
    let slots = toOptionList(current.scopify_slot_times);
    if (sent(body, 'slotTimes')) {
      slots = toOptionList(slotTimes);
      const invalid = slots.filter(s => !VALID_SLOTS.includes(s));
      if (invalid.length) {
        return bad(400, `Unrecognised consultation time: ${invalid.join(', ')}`);
      }
      properties.scopify_slot_times = slots.join(';');
    }

    // ── On-site availability ────────────────────────────────
    // Its own calendar, validated the same way. Absent is a real answer.
    let onsiteDays = toOptionList(current.scopify_onsite_day);
    if (sent(body, 'onsiteDay')) {
      onsiteDays = toOptionList(onsiteDay);
      const invalid = onsiteDays.filter(d => !VALID_ONSITE_DAYS.includes(d));
      if (invalid.length) {
        return bad(400, `Unrecognised on-site day: ${invalid.join(', ')}`);
      }
      properties.scopify_onsite_day = onsiteDays.join(';');
    }

    let onsiteSlots = toOptionList(current.scopify_onsite_slot_times);
    if (sent(body, 'onsiteSlotTimes')) {
      onsiteSlots = toOptionList(onsiteSlotTimes);
      const invalid = onsiteSlots.filter(t => !VALID_ONSITE_SLOTS.includes(t));
      if (invalid.length) {
        return bad(400, `Unrecognised on-site time: ${invalid.join(', ')}`);
      }
      properties.scopify_onsite_slot_times = onsiteSlots.join(';');
    }

    // ── THE DISJOINTNESS CONSTRAINT ─────────────────────────
    // Availability is a CROSS-PRODUCT, not a list of appointments:
    // get-slots.js generates day × time on every call. So a cell is shared
    // exactly when the two calendars overlap on BOTH axes.
    //
    //   virtual  Wed,Thu × 12:30,4:30
    //   on-site  Thu,Fri × 4:30,9:30      → Thu 4:30 is in both
    //
    // Overlapping on ONE axis is fine and is the normal case. Since the
    // on-site times diverged, 4:30-5:30 is the only value on both lists, so
    // this can only fire on a shared day where both take 4:30. Rare, still
    // real — an architect cannot be on a video call and at a house at once.
    //
    // Enforced HERE and not only in the picker. The picker disables
    // colliding cells, but a stale tab or a direct POST would write a grid
    // the scheduler then hands to two homeowners, and the collision surfaces
    // as a double-booking days later rather than as an error now.
    //
    // Evaluated against the MERGED state, so a partial save that sends only
    // one of the four lists is still checked against what the others hold.
    const dayClash = days.filter(d => onsiteDays.includes(d));
    const slotClash = slots.filter(t => onsiteSlots.includes(t));
    if (dayClash.length && slotClash.length) {
      const cells = [];
      for (const d of dayClash) for (const t of slotClash) cells.push(`${d} ${t}`);
      return bad(400,
        'Your on-site and video calendars overlap. ' +
        `These times are on both: ${cells.join(', ')}. ` +
        'Change the day or the time on one of them so no slot appears twice.',
        { conflictingCells: cells });
    }

    // ── Pause ───────────────────────────────────────────────
    // Roster-level. Removes the architect from MATCHING only —
    // clones already in flight are untouched and get resolved by
    // declining them ("Too many active projects").
    if (sent(body, 'paused')) {
      const wasPaused = isTrue(current.scopify_paused);
      const nowPaused = isTrue(paused);
      properties.scopify_paused = nowPaused ? 'true' : 'false';
      if (nowPaused && !wasPaused) {
        properties.scopify_paused_at = Date.now();
      } else if (!nowPaused && wasPaused) {
        // Clear both, or the next pause inherits a stale nudge clock.
        properties.scopify_paused_at = '';
        properties.scopify_pause_nudged_at = '';
      }
    }

    // ── Portfolio images ────────────────────────────────────
    let images = (current.scopify_portfolio_images || '')
      .split(',').map(s => s.trim()).filter(Boolean);
    if (sent(body, 'portfolioImages')) {
      images = (portfolioImages || []).map(u => (u || '').trim()).filter(Boolean);
      properties.scopify_portfolio_images = images.join(',');
    }

    // ── Hero image ──────────────────────────────────────────
    // Landscape marketing image for the public landing-page carousel.
    // Presence-aware like everything else here: an omitted key leaves
    // HubSpot alone, so a partial save from another tab cannot wipe it.
    //
    // GATED since 14 Sep 2026 (Mike placing the ten onboarded architects'
    // heroes by hand the same day). Evaluated against the value being
    // written OR the one already on the record, like the portfolio images.
    let hero = (current.scopify_hero_image || '').trim();
    if (sent(body, 'heroImage')) {
      hero = (heroImage || '').trim();
      properties.scopify_hero_image = hero;
    }

    // ── Photo captions (23 Sep 2026) ────────────────────────
    // One per slot; the photo's alt text wherever it appears. Seeded by
    // upload-image.mjs, overridden by the architect in My Practice.
    // Presence-aware per slot: only keys actually sent are written, and a
    // sent blank clears. 125 characters, about what a screen reader handles.
    if (sent(body, 'captions') && captions && typeof captions === 'object') {
      for (const slot of ['hero', 'p1', 'p2', 'p3']) {
        if (Object.prototype.hasOwnProperty.call(captions, slot)) {
          properties[`scopify_caption_${slot}`] =
            String(captions[slot] == null ? '' : captions[slot]).trim().slice(0, 125);
        }
      }
    }

    // ── Project types ───────────────────────────────────────
    let types = (current.scopify_project_types || '')
      .split(',').map(s => s.trim()).filter(Boolean);
    if (sent(body, 'projectTypes')) {
      types = (projectTypes || []).filter(Boolean);
      properties.scopify_project_types = types.join(',');
    }

    // ── Aspirations (14 Sep 2026; reframed 18 Sep) ──────────
    // Same 14-value vocabulary as the homeowner's qpo_goal_tags, so the
    // fit sentence and match ranking are a plain set intersection.
    // HubSpot multi-checkbox → SEMICOLON-delimited. Unknown ids are
    // dropped rather than rejected, so a stale client can't lock a save.
    let specs = (current.scopify_specializations || '')
      .split(';').map(s => s.trim()).filter(Boolean);
    if (sent(body, 'specializations')) {
      specs = (specializations || []).filter(v => SPECIALIZATION_IDS.includes(v)).slice(0, SPEC_MAX);
      properties.scopify_specializations = specs.join(';');
    }
    let refinishOnly = isTrue(current.scopify_takes_refinish_only);
    if (sent(body, 'takesRefinishOnly')) {
      refinishOnly = !!takesRefinishOnly;
      properties.scopify_takes_refinish_only = refinishOnly ? 'true' : 'false';
    }

    // ── Scheduling URL (legacy, retired from the UI) ────────
    // Only written when explicitly provided. See header note 4.
    if (sent(body, 'schedulingUrl')) {
      properties.scopify_scheduling_url = (schedulingUrl || '').trim();
    }

    // ── Firm / service area / min budget ────────────────────
    const cleanFirm = (firm || '').trim();
    const cleanZips = (serviceZips || '').trim();
    if (cleanFirm) properties.company = cleanFirm;
    if (cleanZips) properties.scopify_service_prefixes = cleanZips;
    // Explicit number writes through (including 0); null/undefined
    // leaves the HubSpot value alone.
    if (typeof minBudget === 'number' && Number.isFinite(minBudget)) {
      properties.scopify_min_budget = minBudget;
    }

    // ── Architect fee rate ──────────────────────────────────
    // PERCENTAGE POINTS: 7.5, never 0.075. The band is the whole guard —
    // 0.075 stored here would issue a contract at 0.0075%, and the error
    // has no other tell, since both values look plausible in a text box.
    // Rejected outright rather than coerced: silently reading 0.075 as
    // 7.5% would be guessing at a number that ends up in a contract.
    //
    // Omitted key leaves HubSpot alone, matching minBudget's behaviour,
    // so a partial save from another tab cannot wipe the rate.
    const FEE_RATE_MIN = 3;
    const FEE_RATE_MAX = 20;
    if (feeRate !== undefined && feeRate !== null && feeRate !== '') {
      const r = Number(feeRate);
      if (!Number.isFinite(r) || r < FEE_RATE_MIN || r > FEE_RATE_MAX) {
        return bad(400,
          `Fee rate must be a percentage between ${FEE_RATE_MIN} and ${FEE_RATE_MAX} ` +
          `— enter 7.5 for 7.5%, not 0.075.`);
      }
      properties.architect_fee_rate = r;
    }

    // ── Renewal months ──────────────────────────────────────
    // Part 6 "Renewal" is rendered by contract-render.js from this value,
    // not typed into the architect's prose — so it is a real number with
    // real bounds, not free text that can say anything.
    const RENEWAL_MIN = 6;
    const RENEWAL_MAX = 36;
    if (renewalMonths !== undefined && renewalMonths !== null && renewalMonths !== '') {
      const m = Number(renewalMonths);
      if (!Number.isInteger(m) || m < RENEWAL_MIN || m > RENEWAL_MAX) {
        return bad(400,
          `Renewal period must be a whole number of months between ${RENEWAL_MIN} ` +
          `and ${RENEWAL_MAX}.`);
      }
      properties.architect_renewal_months = m;
    }

    // ── Completeness ────────────────────────────────────────
    // Availability is standing days × slots. Tuesday is overflow
    // and does not count toward the floor.
    const standingDays = days.filter(d => STANDING_DAYS.includes(d));
    const bookableSlots = standingDays.length * slots.length;

    const hasAvailability = bookableSlots >= MIN_SLOTS;
    const hasThreeImages = images.length >= 3;
    const hasHeroImage = hero.length > 0;
    const hasProjectType = types.length > 0;
    // Gated by date, not deploy: on the flip day every architect without
    // a specialization goes incomplete at their NEXT save, and the profile
    // page has been showing the missing dot since ship. Nobody is locked
    // out overnight by a deploy.
    const hasSpecialization = specs.length >= SPEC_MIN;
    const specGateOn = Date.now() >= SPEC_GATE_AT;

    // Evaluated against the value being written OR the one already on
    // the record, so a partial save from another tab cannot flip an
    // otherwise-complete profile to incomplete. No fallback rate exists
    // anywhere downstream: without this, an architect reaches drafting
    // and the contract refuses to render, with a homeowner waiting.
    const effectiveRate = properties.architect_fee_rate !== undefined
      ? properties.architect_fee_rate
      : Number(current.architect_fee_rate);
    const hasFeeRate = Number.isFinite(effectiveRate)
      && effectiveRate >= FEE_RATE_MIN && effectiveRate <= FEE_RATE_MAX;

    // Contract terms. UNLIKE feeRate, these are written even when blank —
    // clearing a section has to be possible, so presence of the key is the
    // instruction and '' is a legitimate value.
    const CONTRACT_FIELDS = [
      ['architect_services_included',   contractIncluded],
      ['architect_services_key_terms',  contractKeyTerms],
      ['architect_services_separate',   contractSeparate],
      ['architect_general_conditions',  contractConditions],
      ['architect_additional_terms',    contractAdditional],
      ['architect_services_excluded',    contractExcluded],
    ];
    for (const [prop, val] of CONTRACT_FIELDS) {
      if (typeof val === 'string') properties[prop] = val.slice(0, 20000);
    }

    // At least ONE section carries the contract — not Additional Terms
    // specifically, because an architect who writes full General Conditions
    // should not be forced to write Part 7 as well. Evaluated against the
    // value being written OR the one already on the record, so a save from
    // another tab cannot flip a complete profile to incomplete.
    const hasContractTerms = CONTRACT_FIELDS.some(([prop, val]) => {
      const effective = properties[prop] !== undefined ? properties[prop] : current[prop];
      return String(effective || '').trim().length > 0;
    });

    // ── Renewal months present? ─────────────────────────────
    const effectiveRenewal = properties.architect_renewal_months !== undefined
      ? properties.architect_renewal_months
      : Number(current.architect_renewal_months);
    const hasRenewal = Number.isInteger(effectiveRenewal)
      && effectiveRenewal >= RENEWAL_MIN && effectiveRenewal <= RENEWAL_MAX;

    // ── Terms confirmation ──────────────────────────────────
    // THE GATE. Every architect is seeded with default terms and a 7.5%
    // fee rate so a routed QPO never dies at drafting. That means
    // hasFeeRate and hasContractTerms are true for everyone the moment
    // the seed lands — including architects who have never read a word of
    // it. Without this flag a seeded default is indistinguishable from a
    // considered decision, and the whole point of seeding defaults is
    // lost.
    //
    // Only an explicit confirmTerms from the UI stamps it. A save from
    // any other part of the profile (availability, images) must NOT
    // confirm terms the architect never opened.
    //
    // The version stamp exists so revising the master boilerplate can
    // stale every confirmation at once: compare architect_terms_version
    // against TERMS_VERSION and re-prompt on mismatch.
    if (confirmTerms === true) {
      properties.architect_terms_confirmed_at = new Date().toISOString();
    }

    const confirmedAt = properties.architect_terms_confirmed_at
      || current.architect_terms_confirmed_at;
    const hasConfirmedTerms = !!confirmedAt;

    // A contract cannot be issued without terms the architect has actually
    // looked at. Surfaces on their own profile page instead of at draft
    // time with a homeowner waiting.
    // ── Completeness means PRESENTABLE, not contract-ready ──
    //
    // Split 22 Aug. PRESENTABLE — can a homeowner be shown this architect,
    // match with them, and book a paid consultation? Availability, images,
    // project types. This is where the $399 lives.
    //
    // CONTRACT-READY — fee rate, renewal, confirmed terms — is enforced in
    // update-qpo.js at send-draft and issue-final-contract, the moment it
    // actually matters.
    //
    // Bundled, an architect who had never opened their Contract tab was
    // invisible to matching: no QPO, no consultation, nothing to bill —
    // over a contract nobody had asked them for yet.
    const isComplete = hasAvailability && hasThreeImages && hasHeroImage && hasProjectType &&
      (!specGateOn || hasSpecialization);

    properties.scopify_profile_complete = isComplete ? "true" : "false";

    // ── Update HubSpot contact ──────────────────────────────
    const res = await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${contactId}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${HUBSPOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ properties }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error("HubSpot update error:", res.status, errText);
      return bad(500, "Failed to save profile. Please try again.");
    }

    console.log(
      `Profile updated: contact ${contactId} | complete: ${isComplete} | ` +
      `days: [${days.join(',')}] slots: [${slots.join(',')}] bookable: ${bookableSlots}`
    );

    // ── Return validation status ────────────────────────────
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        profileComplete: isComplete,
        bookableSlots,
        paused: isTrue(properties.scopify_paused !== undefined
          ? properties.scopify_paused
          : current.scopify_paused),
        missing: {
          availability: !hasAvailability,
          portfolioImages: !hasThreeImages,
          heroImage: !hasHeroImage,
          projectTypes: !hasProjectType,
          specializations: !hasSpecialization,
          feeRate: !hasFeeRate,
          contractTerms: !hasContractTerms,
          renewalMonths: !hasRenewal,
          termsConfirmation: !hasConfirmedTerms,
        },
      }),
    };
  } catch (err) {
    console.error("update-profile error:", err);
    return bad(500, err.message);
  }
};