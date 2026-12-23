// ══════════════════════════════════════════════════════════════
// qpo-cost.js — shared QPO cost + fee engine (SINGLE SOURCE OF TRUTH)
// ══════════════════════════════════════════════════════════════
// MIRRORED FILE: physical copies in BOTH repos (Calculator Backend +
// Scopify OS). Edit both. Universal: Node (require) + browser (window.QpoCost).
//
// Used by:
//   • generate-report.js (Calculator Backend) — homeowner calculator
//   • update-qpo.js  update-scope action (Scopify OS) — clone-side edits
//   • app.jsx scope editor (Scopify OS) — instant fee preview
//
// ── COST INVARIANT (both sides MUST agree) ─────────────────────
//   directCostsTotal   = Σ item.value  over renovations+additions+upgrades
//   premiumAddOnsTotal = round(directCostsTotal × 0.80 × 0.175)
//   grandTotal         = directCostsTotal + premiumAddOnsTotal
//   qpo_low_end_cost = directCostsTotal ; qpo_total_cost = grandTotal
//
// ── FEE MATH (mirrors the HubSpot Deal calculations exactly) ───
//   architect_fee_total   = round_down(low_end × 0.075 / 10) × 10
//   retainer 1..3         = round_down(fee × [.50,.25,.15] / 10) × 10
//   retainer 4            = fee − r1 − r2 − r3   (absorbs the remainder)
//   Verified against live deals: 137855→10330, 625291→46890.
//   HubSpot's calc props remain authoritative; these drive instant preview
//   and match the stored values so the number never jumps on refresh.
//
// ── NEIGHBORHOOD ADJUSTMENT IS GENERATION-ONLY ────────────────
//   Stored qpo_line_items values are already neighborhood-adjusted. The
//   architect editor edits those values and MUST NOT re-apply the factor.
//   adjustRawItem() is the generation pre-step; computeTotals()/buildLineItems()
//   are the shared core both sides call.
// ══════════════════════════════════════════════════════════════

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.QpoCost = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {

  var BARE_COST_RATIO     = 0.80;
  var PREMIUM_ADDONS_RATE = 0.175;
  var RETAINER_SPLIT      = [0.50, 0.25, 0.15, 0.10];

  // ── FEE RATE IS AN ARGUMENT, NEVER A CONSTANT ─────────────────
  // 7.5% was hardcoded here when Sweebe Architecture was the only firm
  // drafting. It lives on the architect's Contact as architect_fee_rate
  // and is stamped onto the clone as qpo_fee_rate at send, which freezes
  // it: an architect editing their profile mid-review cannot move a
  // number already in front of a homeowner.
  //
  // Stored as PERCENTAGE POINTS — 7.5, never 0.075. A rate of 0.075
  // would issue a contract at 0.0075%, so the band is enforced here as
  // well as on the write path.
  var FEE_RATE_MIN = 3;
  var FEE_RATE_MAX = 20;

  // Returns null, never a default. There is no such thing as a house
  // fee rate: a missing one means the contract does not render, which is
  // the alternative to issuing a legal document with an invented fee.
  function normalizeFeeRate(feeRatePct) {
    var r = Number(feeRatePct);
    if (!isFinite(r) || r < FEE_RATE_MIN || r > FEE_RATE_MAX) return null;
    return r / 100;
  }

  function floorTo10(n) { return Math.floor(n / 10) * 10; }

  // Generation-only. Mirrors generate-report's adjustItem exactly.
  function adjustRawItem(item, neighborhoodFactor) {
    var factor = neighborhoodFactor || 1.0;
    var value = parseFloat(String(item.value).replace(/[$,]/g, ''));
    return {
      label: item.label,
      value: Math.round(value * factor),
      floorLevel: item.floorLevel || null,
      details: item.details || [],
    };
  }

  function sumItems(items) {
    return (items || []).reduce(function (s, i) {
      return s + (Number(i.value) || 0);
    }, 0);
  }

  // Shared core. groups = { renovations, additions, upgrades } of ADJUSTED items.
  function computeTotals(groups) {
    var directCostsTotal =
      sumItems(groups.renovations) +
      sumItems(groups.additions) +
      sumItems(groups.upgrades);

    var bareCost           = directCostsTotal * BARE_COST_RATIO;
    var premiumAddOnsTotal = Math.round(bareCost * PREMIUM_ADDONS_RATE);
    var grandTotal         = directCostsTotal + premiumAddOnsTotal;

    return {
      directCostsTotal: directCostsTotal,   // → qpo_low_end_cost
      premiumAddOnsTotal: premiumAddOnsTotal,
      grandTotal: grandTotal,               // → qpo_total_cost
    };
  }

  function buildLineItems(groups) {
    var totals = computeTotals(groups);
    return {
      renovations: groups.renovations || [],
      additions: groups.additions || [],
      upgrades: groups.upgrades || [],
      premiumAddOnsTotal: totals.premiumAddOnsTotal,
    };
  }

  // ── SCOPE → LINE ITEMS (shared by both writers) ───────────────
  // The one place scope becomes dollars. generate-report.js calls it at
  // generation; update-qpo.js update-scope calls it on every architect
  // revision. Two copies of this loop would drift on the parts that are
  // judgment rather than arithmetic — where Math.round lands, whether
  // 'Plumbing stack' is named, how a second Kitchen is labelled — and a
  // homeowner's QPO would stop matching the architect's view of it.
  //
  // ScopifyData is PASSED IN, never required. qpo-cost.js has no
  // dependencies, which is what lets the same file run in Node and in a
  // browser tag; adding a require here would break the browser copy.
  //
  // Returns { error:{status,message} } instead of throwing, so each
  // caller maps it to its own response helper.
  // 'Roof', 'Detached structure' and 'Multiple' resolve no foundation
  // multiplier, so none may ever be assigned to a space's floor.
  // 'Detached structure' covers a detached garage, pool house, barn or
  // shed: work on no floor of the house, which reads as attached when
  // filed under '1st' and groups beside the kitchen in the contract.
  // This list is the SERVER GATE — revisions.html and index.html each
  // carry their own copy for the dropdown, and a value present there
  // but absent here is rejected at save with the whole scope.
  var UPGRADE_FLOORS = ['Basement', '1st', '2nd', '3rd/attic', 'Roof', 'Detached structure', 'Multiple'];

  function scopeFail(status, message) {
    return { error: { status: status, message: message } };
  }

  // ── Line-item notes ───────────────────────────────────────────
  // An architect's one-line explanation of an oddity, attached to a single
  // improvement and printed under it on the contract. NOT the draft comment
  // thread (homeowner dialogue, never on the contract) and NOT
  // qpo_architect_comments (one document-level narrative).
  //
  // One cap for both. A SPACE carries a single note covering the whole room
  // — not one per feature — so it needs room for a sentence. An UPGRADE
  // carries one per line, where "for new garage door" is typical, and the
  // extra headroom costs nothing.
  //
  // Enforced HERE rather than only in the editor's maxlength, because this
  // engine is the shared writer — generate-report.js and update-scope both
  // come through it, and a UI cap is a courtesy.
  //
  // Whitespace collapses to single spaces: the note renders inline under
  // the improvement, so an embedded newline would only ever be an accident.
  // Trimmed to empty means ABSENT — callers drop the key rather than store
  // an empty string, so clearing a note removes it from the contract.
  var MAX_NOTE_CHARS = 200;

  function normalizeNote(v) {
    if (v === undefined || v === null) return '';
    return String(v).replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE_CHARS);
  }

  function shallowCopy(src, extra) {
    var out = {}, k;
    for (k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
    for (k in extra) if (Object.prototype.hasOwnProperty.call(extra, k)) out[k] = extra[k];
    return out;
  }

  function findById(list, id) {
    for (var i = 0; i < (list || []).length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  // opts = { spaces, upgrades, cci, data }  — data is the ScopifyData module.
  function priceScope(opts) {
    opts = opts || {};
    var data     = opts.data;
    var spaces   = Array.isArray(opts.spaces)   ? opts.spaces   : [];
    var upgrades = Array.isArray(opts.upgrades) ? opts.upgrades : [];
    var cci      = Number(opts.cci);

    if (!data || !data.activities) return scopeFail(500, 'Scope catalogue unavailable');

    // cci is ALWAYS the homeowner's ZIP. It is never defaulted and never
    // absent: 1.0 is a legitimate index for real ZIPs (Montclair NJ among
    // them), so a fallback of 1 would be indistinguishable from a real
    // answer and would misprice every project in a priced market.
    if (!isFinite(cci) || cci <= 0)
      return scopeFail(422, 'Cannot price this scope: no neighborhood cost index');

    var counters = {};
    var groups   = { renovations: [], additions: [], upgrades: [] };
    var priced   = [];

    for (var i = 0; i < spaces.length; i++) {
      var s = spaces[i];
      var act = data.activities[s.activity];
      if (!act) return scopeFail(422, 'Unknown activity: ' + s.activity);
      var room = findById(act.rooms, s.roomId);
      if (!room) return scopeFail(422, 'Unknown room ' + s.roomId + ' in ' + s.activity);

      var mode = s.mode === 'addition' ? 'addition' : 'renovation';
      var sel  = Array.isArray(s.selections) ? s.selections : [];

      // Every selection must resolve, or the room silently prices short.
      for (var j = 0; j < sel.length; j++) {
        if (!findById(act.features[sel[j].tier] || [], sel[j].id))
          return scopeFail(422, 'Unknown feature in ' + s.activity + '::' + s.roomId +
            ': [' + sel[j].tier + '] ' + sel[j].id);
      }

      // Instance numbering is per room type WITHIN mode: a kitchen being
      // gutted and a kitchen being added are both "Kitchen", disambiguated
      // by which table they land in.
      var key = mode + '::' + s.activity + '::' + s.roomId;
      counters[key] = (counters[key] || 0) + 1;
      var label = counters[key] > 1 ? room.room + ' ' + counters[key] : room.room;

      var spOpts = {
        activityName: s.activity, roomId: s.roomId, selections: sel, quantity: 1,
        finish: s.finish, intensity: s.intensity, floor: s.floor, cci: cci, mode: mode,
      };

      // spaceCost, never roomCost: the plumbing stack allowance lives
      // inside spaceCost and a caller reaching past it silently drops
      // $4,000 x cci from every full-gut wet room.
      var value = Math.round(data.spaceCost(spOpts));
      var stack = data.stackAllowanceFor(spOpts);

      var details = [];
      for (var k = 0; k < sel.length; k++) {
        var f = findById(act.features[sel[k].tier] || [], sel[k].id);
        var nm = f ? f.name : sel[k].id;
        details.push(sel[k].qty > 1 ? nm + ' (' + sel[k].qty + ')' : nm);
      }
      if (stack > 0) details.push('Plumbing stack');

      var uid = s.uid || ('s' + (i + 1));
      var note = normalizeNote(s.note);

      // The note rides on BOTH the line item and the stored space, written
      // here so they cannot disagree — update-scope persists both from this
      // one return. On the line item it saves contract-render.js a lookup;
      // on the stored space it is the source of truth that survives the
      // next revision.
      var row = {
        uid: uid, label: label, value: value,
        floorLevel: s.floor || null, details: details,
      };
      if (note) row.note = note;
      groups[mode === 'addition' ? 'additions' : 'renovations'].push(row);

      var pricedSpace = shallowCopy(s, { uid: uid, label: label, mode: mode });
      // shallowCopy carries s.note through verbatim, so a cleared note has
      // to be deleted rather than left as the old value or an empty string.
      if (note) pricedSpace.note = note; else delete pricedSpace.note;
      priced.push(pricedSpace);
    }

    // uid is ENTRY-scoped (u1, u2 …), not the upgrade id. The same upgrade
    // can legitimately appear twice at different floors — siding up two
    // stories, skylights on two levels — and two rows sharing a uid would
    // make the contract's uid join ambiguous.
    //
    // Floor is REQUIRED. An upgrade nobody can locate is not scoped.
    // Room-scoped upgrades (fireplaces, dormers, doors beyond the default
    // one) carry the uid of the space they belong to. Keep it only when it
    // names a space in THIS scope, so a stale uid cannot mislead the
    // contract into placing a wall in a room that no longer exists.
    var spaceUids = {};
    for (var p = 0; p < priced.length; p++) spaceUids[priced[p].uid] = 1;

    var uIdx = 0;
    var pricedUpgrades = [];
    for (var u = 0; u < upgrades.length; u++) {
      var up  = upgrades[u];
      var def = findById(data.upgrades, up.id);
      if (!def) return scopeFail(422, 'Unknown upgrade: ' + up.id);
      var qty = Math.max(0, parseInt(up.qty, 10) || 0);
      if (qty === 0) continue;
      if (UPGRADE_FLOORS.indexOf(up.floor) === -1)
        return scopeFail(422, 'Upgrade ' + up.id + ' needs a floor (' +
          UPGRADE_FLOORS.join(' | ') + ')');
      uIdx += 1;
      var uNote = normalizeNote(up.note);

      // This push REBUILDS the stored upgrade from three fields rather than
      // copying it, unlike the space path above. Anything not named here is
      // dropped on every save — which is exactly how a note would have gone
      // missing with no error: typed, saved, gone on reload.
      var uRow = {
        uid: 'u' + uIdx, label: def.name,
        value: Math.round(data.upgradeCost(up.id, qty, cci)),
        floorLevel: up.floor,
        details: qty > 1 ? ['Quantity ' + qty] : [],
      };
      if (uNote) uRow.note = uNote;
      var inSpace = up.spaceUid && spaceUids[up.spaceUid] ? String(up.spaceUid) : '';
      if (inSpace) uRow.spaceUid = inSpace;
      groups.upgrades.push(uRow);

      var pricedUp = { id: up.id, qty: qty, floor: up.floor };
      if (uNote) pricedUp.note = uNote;
      if (inSpace) pricedUp.spaceUid = inSpace;
      pricedUpgrades.push(pricedUp);
    }

    if (groups.renovations.length + groups.additions.length + groups.upgrades.length === 0)
      return scopeFail(400, 'Scope has no priced items');

    return {
      groups: groups,
      spaces: priced,
      upgrades: pricedUpgrades,
      totals: computeTotals(groups),
      lineItems: buildLineItems(groups),
    };
  }

  // low_end + rate → architect fee. Round-down to $10, mirroring the
  // HubSpot calculated property:
  //   floor(qpo_low_end_cost x qpo_fee_rate / 100 / 10) x 10
  // Verified against live deals at 7.5: 137855 -> 10330, 625291 -> 46890.
  // Null rate in, null fee out — callers render an em dash, not a zero.
  function computeFee(lowEndCost, feeRatePct) {
    var rate = normalizeFeeRate(feeRatePct);
    if (rate === null) return null;
    var low = Number(lowEndCost) || 0;
    return floorTo10(low * rate);
  }

  // fee → [r1,r2,r3,r4]. r1..r3 round-down to $10; r4 absorbs the remainder.
  // A null fee has no split to make.
  function computeRetainers(fee) {
    if (fee === null || fee === undefined) return null;
    var f = Number(fee) || 0;
    var r1 = floorTo10(f * RETAINER_SPLIT[0]);
    var r2 = floorTo10(f * RETAINER_SPLIT[1]);
    var r3 = floorTo10(f * RETAINER_SPLIT[2]);
    var r4 = f - r1 - r2 - r3;
    return [r1, r2, r3, r4];
  }

  // Convenience: low_end + rate → { fee, retainers, rate } for the editor
  // preview. `rate` is echoed back as percentage points so a caller can
  // label the figure ("Architect Fee (7.5%)") without re-deriving it.
  function computeFeeBundle(lowEndCost, feeRatePct) {
    var fee = computeFee(lowEndCost, feeRatePct);
    return {
      fee: fee,
      retainers: computeRetainers(fee),
      rate: fee === null ? null : Number(feeRatePct),
    };
  }

  // ══════════════════════════════════════════════════════════════
  // FEE BY STEPS (2 Dec 2026 — spec: claude/contract-fee-steps-spec-2026-12-02.md)
  // ══════════════════════════════════════════════════════════════
  // A contract's fee is four steps, not one rate:
  //   Step 1   — renamable; a FLAT dollar fee or a % of estimated
  //              construction cost. Fixed at signing, paid at signing.
  //   Steps 2–4 — each its own % of estimated construction cost. The
  //              dollar amount prints as an estimate at signing and is SET
  //              by a cost audit run before that step begins:
  //                fee = floor10(pct × min(audited cost, contract cost))
  //              An audit can lower a step, never raise it; added scope is
  //              a change order.
  // Each step rounds down to $10 on its own; the total is their sum.
  //
  // Shape (qpo_fee_steps on the deal, and what the OS edits):
  //   { s1: { name, scope, type: 'percent'|'flat', pct, flat },
  //     pct: [p2, p3, p4] }                    // percentage points
  // Set steps (qpo_step_fees_set on the deal):
  //   { "2": { fee, auditCost, contractCost, auditId, at }, "3": … }
  //
  // No total-rate band any more (Mike, 2 Dec 2026). Each % must be > 0 and
  // a flat Step 1 > $0. A percentage sum under 1 is allowed but flagged by
  // looksLikeDecimalSlip() so the editor can ask "7.5, not 0.075?".
  //
  // LEGACY: a deal with qpo_fee_rate and no qpo_fee_steps keeps the old
  // single-rate path (computeFeeBundle) so a signed contract never moves
  // by a rounding dollar. feeStepsFromRate() is only for seeding NEW
  // defaults from an architect's old architect_fee_rate.

  var STEP_PCT_MAX = 100;           // sanity ceiling, not a business band
  var STEP1_FLAT_MAX = 1000000;

  function posNum(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) && n > 0 ? n : null;
  }

  // "3.75;1.875;1.125;0.75" → [3.75,1.875,1.125,0.75] or null.
  function parseStepRates(str) {
    if (str === null || str === undefined || str === '') return null;
    var parts = String(str).split(/[;,\s]+/).filter(function (x) { return x !== ''; });
    if (parts.length !== 4) return null;
    var out = parts.map(Number);
    return out.every(function (n) { return isFinite(n) && n >= 0 && n <= STEP_PCT_MAX; }) ? out : null;
  }

  function formatStepRates(arr) {
    return arr.map(function (n) { return String(Math.round(Number(n) * 1e4) / 1e4); }).join(';');
  }

  // Old single rate → four steps on the old 50/25/15/10 split.
  function feeStepsFromRate(ratePct) {
    var r = posNum(ratePct);
    if (r === null) return null;
    var p = RETAINER_SPLIT.map(function (f) { return Math.round(r * f * 1e4) / 1e4; });
    return { s1: { name: '', scope: '', type: 'percent', pct: p[0], flat: null },
             pct: [p[1], p[2], p[3]] };
  }

  // Architect Contact → default steps. New properties first, then the old
  // architect_fee_rate split. Null when the architect has set neither.
  function feeStepsFromArchitect(a) {
    a = a || {};
    var rates = parseStepRates(a.architect_step_rates);
    if (rates) {
      var type = a.architect_step1_fee_type === 'flat' ? 'flat' : 'percent';
      return normalizeFeeSteps({
        s1: { name: a.architect_step1_name || '', scope: a.architect_step1_scope || '',
              type: type, pct: rates[0], flat: a.architect_step1_flat_fee },
        pct: [rates[1], rates[2], rates[3]],
        scopes: parsePhaseScopes(a.architect_phase_scopes),
      });
    }
    var legacy = feeStepsFromRate(a.architect_fee_rate);
    if (legacy) {
      legacy.s1.name = a.architect_step1_name || '';
      legacy.s1.scope = a.architect_step1_scope || '';
      legacy.scopes = parsePhaseScopes(a.architect_phase_scopes);
    }
    return legacy;
  }

  // Phases 2–4 descriptions (architect_phase_scopes, JSON array of three
  // strings). '' means "use the standard wording" (2 Dec 2026).
  function parsePhaseScopes(v) {
    var arr = v;
    if (typeof v === 'string') { try { arr = JSON.parse(v); } catch (e) { arr = null; } }
    if (!Array.isArray(arr)) arr = [];
    return [0, 1, 2].map(function (i) { return String(arr[i] || '').trim().slice(0, 400); });
  }

  // Validates and cleans a steps object. Returns null when it cannot price.
  function normalizeFeeSteps(x) {
    if (!x || typeof x !== 'object') return null;
    var s1 = x.s1 || {};
    var type = s1.type === 'flat' ? 'flat' : 'percent';
    var pct1 = posNum(s1.pct);
    var flat = posNum(s1.flat);
    if (type === 'percent' && (pct1 === null || pct1 > STEP_PCT_MAX)) return null;
    if (type === 'flat' && (flat === null || flat > STEP1_FLAT_MAX)) return null;
    var pct = Array.isArray(x.pct) ? x.pct.slice(0, 3).map(posNum) : [];
    if (pct.length !== 3 || pct.some(function (n) { return n === null || n > STEP_PCT_MAX; })) return null;
    return {
      s1: {
        name: String(s1.name || '').trim().slice(0, 60),
        scope: String(s1.scope || '').trim().slice(0, 400),
        type: type,
        pct: type === 'percent' ? pct1 : null,
        flat: type === 'flat' ? Math.round(flat) : null,
      },
      pct: pct,
      scopes: parsePhaseScopes(x.scopes),
    };
  }

  function parseFeeSteps(json) {
    if (!json) return null;
    try { return normalizeFeeSteps(typeof json === 'string' ? JSON.parse(json) : json); }
    catch (e) { return null; }
  }

  function parseStepFeesSet(json) {
    if (!json) return {};
    try {
      var o = typeof json === 'string' ? JSON.parse(json) : json;
      return o && typeof o === 'object' ? o : {};
    } catch (e) { return {}; }
  }

  // Sum of the percentage steps, for the decimal-slip prompt.
  function stepPctSum(steps) {
    if (!steps) return 0;
    var sum = steps.pct.reduce(function (a, b) { return a + (Number(b) || 0); }, 0);
    if (steps.s1.type === 'percent') sum += Number(steps.s1.pct) || 0;
    return sum;
  }
  function looksLikeDecimalSlip(steps) {
    var s = stepPctSum(steps);
    return s > 0 && s < 1;
  }

  // One step's dollars at a given construction cost.
  function stepAmount(steps, n, cost) {
    var c = Number(cost) || 0;
    if (n === 1) {
      return steps.s1.type === 'flat' ? steps.s1.flat : floorTo10(c * steps.s1.pct / 100);
    }
    return floorTo10(c * steps.pct[n - 2] / 100);
  }

  // The whole fee table for a contract.
  //   lowEndCost — the contract's estimated construction cost (frozen at issue)
  //   steps      — normalized steps
  //   setMap     — qpo_step_fees_set (optional): steps 2–4 already set by audit
  // → { steps: [{ n, name, scope, basis:'flat'|'percent', pct, amount,
  //               estimated, set }], total, estimated, retainers:[a1..a4], fee }
  // `fee`/`retainers` keep the old bundle's field names so callers that
  // read retainers[0] (the Step 1 invoice) or fee (snapshots) still work.
  function computeStepFees(lowEndCost, steps, setMap) { // pragma: allowlist secret
    steps = normalizeFeeSteps(steps);
    if (!steps) return null;
    setMap = setMap || {};
    var rows = [1, 2, 3, 4].map(function (n) {
      var set = n > 1 && setMap[String(n)] && isFinite(Number(setMap[String(n)].fee))
        ? setMap[String(n)] : null;
      var amount = set ? Number(set.fee) : stepAmount(steps, n, lowEndCost);
      return {
        n: n,
        name: n === 1 ? steps.s1.name : '',
        scope: n === 1 ? steps.s1.scope : (steps.scopes ? steps.scopes[n - 2] : ''),
        basis: n === 1 ? steps.s1.type : 'percent',
        pct: n === 1 ? steps.s1.pct : steps.pct[n - 2],
        flat: n === 1 ? steps.s1.flat : null,
        amount: amount,
        estimated: n > 1 && !set,
        set: set,
      };
    });
    var total = rows.reduce(function (a, r) { return a + r.amount; }, 0);
    return {
      steps: rows,
      total: total,
      fee: total,
      retainers: rows.map(function (r) { return r.amount; }),
      estimated: rows.some(function (r) { return r.estimated; }),
    };
  }

  // The step a cost audit may set next (2, 3, 4), or null when all are set.
  function nextStepToSet(setMap) {
    setMap = setMap || {};
    for (var n = 2; n <= 4; n++) if (!setMap[String(n)]) return n;
    return null;
  }

  // Fee for step n from an audit: pct × the LOWER of audit and contract cost.
  function stepFeeFromAudit(steps, n, auditCost, contractCost) {
    steps = normalizeFeeSteps(steps);
    if (!steps || n < 2 || n > 4) return null;
    var a = Number(auditCost), c = Number(contractCost);
    if (!isFinite(a) || a <= 0) return null;
    var base = isFinite(c) && c > 0 ? Math.min(a, c) : a;
    return { fee: stepAmount(steps, n, base), base: base, lowered: isFinite(c) && a < c };
  }

  return {
    BARE_COST_RATIO: BARE_COST_RATIO,
    PREMIUM_ADDONS_RATE: PREMIUM_ADDONS_RATE,
    FEE_RATE_MIN: FEE_RATE_MIN,
    FEE_RATE_MAX: FEE_RATE_MAX,
    normalizeFeeRate: normalizeFeeRate,
    RETAINER_SPLIT: RETAINER_SPLIT,
    adjustRawItem: adjustRawItem,
    sumItems: sumItems,
    computeTotals: computeTotals,
    buildLineItems: buildLineItems,
    UPGRADE_FLOORS: UPGRADE_FLOORS,
    // Exported so revisions.html sets maxlength from the same constant the
    // engine truncates on, instead of hardcoding 50 in a second place.
    MAX_NOTE_CHARS: MAX_NOTE_CHARS,
    normalizeNote: normalizeNote,
    priceScope: priceScope,
    computeFee: computeFee,
    computeRetainers: computeRetainers,
    computeFeeBundle: computeFeeBundle,
    // Fee by steps (2 Dec 2026)
    STEP_PCT_MAX: STEP_PCT_MAX,
    STEP1_FLAT_MAX: STEP1_FLAT_MAX,
    parseStepRates: parseStepRates,
    parsePhaseScopes: parsePhaseScopes,
    formatStepRates: formatStepRates,
    feeStepsFromRate: feeStepsFromRate,
    feeStepsFromArchitect: feeStepsFromArchitect,
    normalizeFeeSteps: normalizeFeeSteps,
    parseFeeSteps: parseFeeSteps,
    parseStepFeesSet: parseStepFeesSet,
    stepPctSum: stepPctSum,
    looksLikeDecimalSlip: looksLikeDecimalSlip,
    computeStepFees: computeStepFees, // pragma: allowlist secret
    nextStepToSet: nextStepToSet,
    stepFeeFromAudit: stepFeeFromAudit,
  };
});