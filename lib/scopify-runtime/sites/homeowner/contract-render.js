// ══════════════════════════════════════════════════════════════
// contract-render.js — Architectural Services Agreement renderer
//
// MIRROR FILE. Physical copies live in BOTH repos:
//   • Calculator Backend  (beta.scopifyapp.com — homeowner view/sign)
//   • Scopify OS site     (os.scopifyapp.com  — architect edit view)
// Any edit must be applied to both copies or the two sides drift.
// Same discipline as send-notification.js / stage-config.js / qpo-cost.js.
//
// Returns an HTML STRING. React injects via dangerouslySetInnerHTML;
// beta injects via innerHTML. No framework dependency in this layer.
//
// USAGE
//   const html = ContractRender.build(cloneProps, architectContact, {
//     role: 'architect' | 'homeowner',
//     frozen: false,          // true once qpo_final_issued_at is stamped
//   });
//
// DATA CONTRACT
//   cloneProps       — HubSpot deal properties off the CLONE (never source)
//   architectContact — HubSpot contact properties, looked up by
//                      qpo_matched_architect
// ══════════════════════════════════════════════════════════════

(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ContractRender = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Display maps (mirrored from the beta calculator) ──────────
  const ROOM_DISPLAY_NAMES = {
    bedroom: 'Bedroom',
    livingRoom: 'Living Room / Den',
    familyRoom: 'Family Room',
    diningArea: 'Dining Area',
    studyOffice: 'Study / Office',
    dormerLarge: 'Dormer, Roof, Large',
    dormerSmall: 'Dormer, Roof, Small',
    futureAssignedLiving: 'Space, Future Assigned Living',
    kitchenGalley: 'Kitchen, Galley (1-cook)',
    kitchenFamily: 'Kitchen, Family (2-cook with island/peninsula)',
    kitchenOpen: 'Kitchen, Open (multi-zone, multiple work/hang-out stations)',
    bathroomFull: 'Bathroom, Full',
    bathroomHalf: 'Bathroom, Half',
    wetBar: 'Bar, Wet',
    laundryRoom: 'Laundry Room',
    closetReachIn: 'Closet, Reach-in',
    closetWalkIn: 'Closet, Walk-in',
    pantryReachIn: 'Pantry, Reach-in',
    pantryWalkIn: 'Pantry, Walk-in',
    pantryButlers: 'Pantry, Butlers',
    mudroom: 'Mudroom',
    garage: 'Garage, 1-Car',
    coveredPorch: 'Porch, Covered',
  };

  // Reverse lookup: display name → room key
  const ROOM_KEYS = {};
  Object.keys(ROOM_DISPLAY_NAMES).forEach(k => { ROOM_KEYS[ROOM_DISPLAY_NAMES[k]] = k; });

  // Two schemas' worth of keys, deliberately in one map. v1 wrote
  // lowercase words; v2 writes the multiplier keys verbatim ('1st'),
  // because those index floorImpliesFoundation in scopify-data.js and
  // must not be translated in storage. 'Roof', 'Detached structure' and
  // 'Multiple' are the UPGRADE-only enum — a space can never carry them,
  // since none resolves a foundation multiplier.
  //
  // NOT imported from scopify-data.js: that module is 205 KB, and the
  // homeowner's contract page would load all of it for five strings.
  const FLOOR_LABELS = {
    basement: 'Basement',
    first: '1st Floor',
    second: '2nd Floor',
    attic: '3rd Floor / Attic',
    'Basement': 'Basement',
    '1st': '1st Floor',
    '2nd': '2nd Floor',
    '3rd/attic': '3rd Floor / Attic',
    'Roof': 'Roof',
    'Detached structure': 'Detached Structure',
    'Multiple': 'Multiple Floors',
  };

  // Render order for v2 floor sections. Ground up, the way work is
  // sequenced and permitted, then the upgrade-only keys. Listing all of
  // them makes section order deterministic; anything omitted falls
  // through to the trailing loop and renders in object key order.
  const FLOOR_ORDER_V2 = ['Basement', '1st', '2nd', '3rd/attic', 'Roof', 'Detached structure', 'Multiple'];

  const MAGNITUDE_LABELS = {
    '1.0': 'Full Gut / from Scratch',
    '0.85': 'Good Update / Reconfigure',
    '0.7': 'Replace / Refinish Only',
  };

  // ── Primitives ────────────────────────────────────────────────
  // Capitalizes the first character of each word and lowercases the rest.
  // Homeowners type addresses in every case ("216 WATCHUNG AVE"); this
  // normalizes without corrupting directionals or ordinals.
  function capWords(v) {
    if (!v) return '';
    return String(v).trim().toLowerCase().split(/\s+/).map(function (w) {
      if (!w) return w;
      if (/^\d/.test(w)) return w;                       // 216, 1st, 3rd
      if (/^[nsew]{1,2}$/i.test(w)) return w.toUpperCase(); // N, SW
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function toNum(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(String(v).replace(/[$,]/g, ''));
    return isNaN(n) ? null : n;
  }

  function money(v) {
    const n = toNum(v);
    return n === null ? '—' : '$' + Math.round(n).toLocaleString('en-US');
  }

  function safeParse(v, fallback) {
    if (v && typeof v === 'object') return v;
    try { return JSON.parse(v); } catch (e) { return fallback; }
  }

  function fmtShort(v) {
    if (!v) return '';
    const d = v instanceof Date ? v : new Date(isNaN(v) ? v : Number(v));
    if (isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + '/' + d.getDate() + '/' + d.getFullYear();
  }

  function fmtDate(v) {
    if (!v) return '';
    const d = v instanceof Date ? v : new Date(isNaN(v) ? v : Number(v));
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }

  // ── Part 2 join ───────────────────────────────────────────────
  // qpo_line_items rows are PER INSTANCE, labelled `Room` or `Room #N`
  // (N is 1-based and equals the form_data instance index + 1). That
  // makes the join to qpo_form_data exact and index-safe, even when a
  // zero-cost instance was skipped during line-item construction.
  function parseLabel(label) {
    const m = String(label || '').match(/^(.*?)\s*#(\d+)\s*$/);
    if (m) return { name: m[1].trim(), idx: parseInt(m[2], 10) - 1 };
    return { name: String(label || '').trim(), idx: 0 };
  }

  // Resolve the full selection set behind one line item.
  // Falls back to the line item's own `details` array when form_data
  // is absent — older clones created before qpo_form_data propagated.
  function selectionsFor(item, formData, group) {
    const { name, idx } = parseLabel(item.label);
    const roomKey = ROOM_KEYS[name];
    const bucket = group === 'renovations' ? 'interiorRenovations' : 'additions';
    const instances = (formData && formData[bucket] && formData[bucket][roomKey]) || [];
    const inst = instances[idx];

    if (!inst) {
      return {
        degraded: true,
        floor: item.floorLevel ? (FLOOR_LABELS[item.floorLevel] || item.floorLevel) : '',
        notes: Array.isArray(item.details) ? item.details.slice() : [],
      };
    }

    const notes = [];
    if (inst.onFoundation === 'yes') notes.push('On foundation');
    if (inst.includeBuiltins === 'yes') notes.push('built-ins included');
    if (inst.includeBuiltins === 'no') notes.push('built-ins excluded');

    return {
      degraded: false,
      floor: FLOOR_LABELS[inst.floorLevel] || inst.floorLevel || '',
      size: inst.size || '',
      finish: inst.finishGrade || 'Good',
      extent: group === 'renovations'
        ? (MAGNITUDE_LABELS[String(inst.renovationMagnitude)] || '')
        : '',
      notes: notes,
    };
  }

  // ══════════════════════════════════════════════════════════════
  // v2 PART 2 — floor-grouped, feature-listed
  // ══════════════════════════════════════════════════════════════
  // The join is a uid lookup. v1 reverse-engineered it by regexing
  // `Room #N` out of a label and mapping the name back through a room
  // key table; v2 carries the uid on both the space and its line item,
  // so the join cannot drift when a zero-cost instance is skipped.
  //
  // The Size column is GONE. Under v2 there is no size selection, and
  // area may never be shown to anyone. Its replacement is the room's
  // feature list nested under the improvement name — which reads as
  // function rather than dimension, and gives an architect's revision
  // somewhere to be visible: remove a feature, a line disappears.
  //
  // Feature names come from item.details, which update-scope resolved
  // against the catalogue at save time. No dependency on scopify-data
  // here, and no chance of a name drifting between save and render.
  function spaceForItem(item, formData) {
    const uid = item && item.uid;
    if (!uid || !formData || !Array.isArray(formData.spaces)) return null;
    for (let i = 0; i < formData.spaces.length; i++) {
      if (formData.spaces[i].uid === uid) return formData.spaces[i];
    }
    return null;
  }

  function featureList(item) {
    const d = Array.isArray(item.details) ? item.details.filter(Boolean) : [];
    if (!d.length) return '';
    return '<div class="sc-feat">' + esc(d.join(' · ')) + '</div>';
  }

  // The architect's one-line explanation of an oddity on THIS improvement,
  // written in revisions.html and stored on the line item by qpo-cost.js.
  //
  // Contract only — draft and final. It does not appear on qpo.html: the
  // outline predates any architect touching the scope, so there is nothing
  // to explain yet.
  //
  // Absent and empty are the same thing. qpo-cost.js drops the key when a
  // note trims to nothing, and this guards anyway so a hand-edited record
  // cannot print an empty box on an agreement.
  function itemNote(item) {
    const n = item && item.note ? String(item.note).trim() : '';
    if (!n) return '';
    return '<div class="sc-note-item"><span>Note:</span> ' + esc(n) + '</div>';
  }

  // One floor's worth of rows. `group` picks the fifth column: an
  // extent for renovations, notes for additions.
  function scopeTableV2(items, formData, group) {
    const isReno = group === 'renovations';
    const head = isReno
      ? '<tr><th>Improvement</th><th>Finish</th><th>Extent</th><th class="sc-r">Cost</th></tr>'
      : '<tr><th>Improvement</th><th>Finish</th><th>Notes</th><th class="sc-r">Cost</th></tr>';

    const rows = items.map(function (it) {
      const sp = spaceForItem(it, formData);
      const finish = (sp && sp.finish) || '';
      // Relocation is stored on RENOVATION spaces, but renovations have
      // no Notes column — so it rides with Extent rather than vanishing.
      // 'into-addition' never reaches here: that line contributes nothing
      // and drops out of qpo_line_items entirely at save.
      const reloc = sp && sp.relocation === 'partly-into-addition'
        ? 'partly expanding into an addition'
        : (sp && sp.relocation === 'into-addition' ? 'moving into an addition' : '');
      let fifth = '';
      if (isReno) {
        fifth = [(sp && sp.intensity) || '', reloc].filter(Boolean).join(' · ');
      } else {
        // Corner lot (14 Oct 2026): the homeowner marked this addition as
        // reaching into a front yard. Only meaningful on a corner lot.
        const fy = sp && sp.frontYard === true && formData && formData.cornerLot === true;
        fifth = [reloc ? 'Expands an existing space' : '', fy ? 'Extends into a front yard' : '']
          .filter(Boolean).join(' · ');
      }
      return '<tr>' +
        '<td>' + esc(it.label) + featureList(it) + itemNote(it) + '</td>' +
        '<td>' + esc(finish) + '</td>' +
        '<td>' + esc(fifth) + '</td>' +
        '<td class="sc-r">' + money(it.value) + '</td>' +
        '</tr>';
    }).join('');

    return '<table class="sc-tbl"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>';
  }

  // Floor is the SECTION HEADER, not a column: a homeowner reviewing a
  // contract wants everything happening on one floor in one glance, and
  // a builder schedules and permits by location. Empty floors do not
  // render. Anything carrying an unrecognised floor falls to the end
  // under its own heading rather than being silently dropped.
  function floorSectionsV2(items, formData, group) {
    if (!items || !items.length) return '<p class="sc-none">None.</p>';

    const byFloor = {};
    items.forEach(function (it) {
      const key = it.floorLevel || 'Unspecified';
      (byFloor[key] = byFloor[key] || []).push(it);
    });

    let out = '';
    FLOOR_ORDER_V2.forEach(function (f) {
      if (!byFloor[f]) return;
      out += '<h4 class="sc-floor">' + esc(FLOOR_LABELS[f] || f) + '</h4>' +
        scopeTableV2(byFloor[f], formData, group);
      delete byFloor[f];
    });
    Object.keys(byFloor).forEach(function (f) {
      out += '<h4 class="sc-floor">' + esc(FLOOR_LABELS[f] || f) + '</h4>' +
        scopeTableV2(byFloor[f], formData, group);
    });
    return out;
  }

  function scopeTable(items, formData, group) {
    if (!items || !items.length) {
      return '<p class="sc-none">None.</p>';
    }
    const isReno = group === 'renovations';
    const head = isReno
      ? '<tr><th>Improvement</th><th>Floor</th><th>Size</th><th>Finish</th><th>Extent</th><th class="sc-r">Cost</th></tr>'
      : '<tr><th>Improvement</th><th>Floor</th><th>Size</th><th>Finish</th><th>Notes</th><th class="sc-r">Cost</th></tr>';

    const rows = items.map(function (it) {
      const s = selectionsFor(it, formData, group);
      if (s.degraded) {
        return '<tr><td>' + esc(it.label) + '</td><td colspan="4" class="sc-degraded">' +
          (s.notes.length ? esc(s.notes.join(' · ')) : 'Selection detail unavailable') +
          '</td><td class="sc-r">' + money(it.value) + '</td></tr>';
      }
      const fifth = isReno ? s.extent : s.notes.join(' · ');
      const extra = isReno && s.notes.length ? ' · ' + s.notes.join(' · ') : '';
      return '<tr>' +
        '<td>' + esc(it.label) + itemNote(it) + '</td>' +
        '<td>' + esc(s.floor) + '</td>' +
        '<td>' + esc(s.size) + '</td>' +
        '<td>' + esc(s.finish) + '</td>' +
        '<td>' + esc(fifth + extra) + '</td>' +
        '<td class="sc-r">' + money(it.value) + '</td>' +
        '</tr>';
    }).join('');

    return '<table class="sc-tbl"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>';
  }

  // Upgrades stay FLAT — many are object-oriented rather than
  // space-oriented, and a boiler does not belong under a floor heading
  // beside a bathroom. Floor is a column instead, present only when the
  // rows carry one: v1 upgrades stored null, v2 requires a value, so
  // this covers both schemas without branching on schemaVersion.
  //
  // A room-scoped upgrade carries spaceUid; when it resolves to a space
  // in form_data the row says which room, so a wall reads "Basement,
  // in Utility / Mechanical Room" rather than just "Basement".
  function upgradeTable(items, formData) {
    if (!items || !items.length) return '<p class="sc-none">None.</p>';
    const anyFloor = items.some(function (it) { return !!it.floorLevel; });
    const rows = items.map(function (it) {
      let floor = it.floorLevel ? (FLOOR_LABELS[it.floorLevel] || it.floorLevel) : '';
      const sp = it.spaceUid ? spaceForItem({ uid: it.spaceUid }, formData) : null;
      if (sp && sp.label) floor = (floor ? floor + ', ' : '') + 'in ' + sp.label;
      return '<tr><td>' + esc(it.label) + itemNote(it) + '</td>' +
        (anyFloor ? '<td>' + esc(floor) + '</td>' : '') +
        '<td class="sc-r">' + money(it.value) + '</td></tr>';
    }).join('');
    return '<table class="sc-tbl"><thead><tr><th>Improvement</th>' +
      (anyFloor ? '<th>Floor</th>' : '') +
      '<th class="sc-r">Cost</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  // ── Part 5 timeline ───────────────────────────────────────────
  // Milestones are framed individually; the total is their sum.
  //
  //   M1  banded by construction cost C
  //         < $100k   4 wks | $100k-$500k  5 wks
  //         $500k-$1M 6 wks | > $1M        8 wks
  //   M2  signal-driven, sequential after M1
  //         additions present -> exterior design -> 4 wks
  //         no additions      -> ID coordination only -> 2 wks
  //   M3  4 wks (fixed)
  //   M4  2 wks (fixed)
  const M3_WEEKS = 4;
  const M4_WEEKS = 2;
  const BIDDING_WEEKS = 4;      // contractor — external
  const PERMITTING_WEEKS = 4;   // municipality — external
  const MOBILIZATION_WEEKS = 1; // permit issued -> boots on site
  // Today is not a signing date. A draft goes to the homeowner to read,
  // and the timeline it projects should start when they could realistically
  // sign it, not the moment the architect hit preview. 5 days.
  const SIGNING_LEAD_DAYS = 5; // preview date -> projected signature
  const KICKOFF_WEEKS = 1;      // signature -> M1 start

  function m1Weeks(C) {
    const c = toNum(C) || 0;
    if (c < 100000) return 4;
    if (c < 500000) return 5;
    if (c <= 1000000) return 6;
    return 8;
  }

  // Exterior design happens only when the project includes additions.
  // The signal is already in the QPO — no architect input, no new property.
  function m2Weeks(hasAdditions) { return hasAdditions ? 4 : 2; }

  function milestoneSplit(C, hasAdditions) {
    const m1 = m1Weeks(C), m2 = m2Weeks(hasAdditions);
    return { m1: m1, m2: m2, m3: M3_WEEKS, m4: M4_WEEKS,
             total: m1 + m2 + M3_WEEKS + M4_WEEKS };
  }

  function durationWeeks(C, hasAdditions) {
    return milestoneSplit(C, hasAdditions).total;
  }

  function addWeeks(d, w) {
    const n = new Date(d.getTime());
    n.setDate(n.getDate() + Math.round(w * 7));
    return n;
  }

  function addDays(d, n) {
    const x = new Date(d.getTime());
    x.setDate(x.getDate() + n);
    return x;
  }

  function addMonths(d, m) {
    const n = new Date(d.getTime());
    n.setMonth(n.getMonth() + m);
    return n;
  }

  // Construction duration: industry rule of thumb, 1 month per $100k,
  // minimum 3 months. Contractor-owned — shown as estimate only.
  function constructionMonths(C) {
    return Math.max(3, Math.round((toNum(C) || 0) / 100000));
  }

  function buildTimeline(C, signDate, hasAdditions) {
    const sp = milestoneSplit(C, hasAdditions);
    const d0 = signDate instanceof Date ? signDate : new Date(signDate || Date.now());

    const m1Start = addWeeks(d0, KICKOFF_WEEKS);
    const m2Start = addWeeks(m1Start, sp.m1);
    const m3Start = addWeeks(m2Start, sp.m2);
    const bidStart = addWeeks(m3Start, sp.m3);
    const m4Start = addWeeks(bidStart, BIDDING_WEEKS);
    const m4End = addWeeks(m4Start, sp.m4);
    const permitIssued = addWeeks(m4End, PERMITTING_WEEKS);
    const consStart = addWeeks(permitIssued, MOBILIZATION_WEEKS);
    const months = constructionMonths(C);

    return {
      totalWeeks: sp.total,
      split: sp,
      hasAdditions: !!hasAdditions,
      constructionMonths: months,
      constructionStart: consStart,
      constructionEnd: addMonths(consStart, months),
      rows: [
        { label: 'Contract', date: d0, dur: '\u2014',
          what: 'You sign this agreement', ext: false },
        { label: 'Milestone 1', date: m1Start, dur: sp.m1 + ' weeks',
          what: 'Existing conditions documented; floor plan concepts', ext: false },
        { label: 'Milestone 2', date: m2Start, dur: sp.m2 + ' weeks',
          what: hasAdditions
            ? 'Exterior design; finishes, built-ins and refinements'
            : 'Finishes, built-ins and refinements', ext: false },
        { label: 'Milestone 3', date: m3Start, dur: sp.m3 + ' weeks',
          what: 'Construction drawings for contractor bids', ext: false },
        { label: 'Bidding', date: bidStart, dur: '(' + BIDDING_WEEKS + ' weeks)',
          what: 'Contractors prepare bids and estimates', ext: true },
        { label: 'Milestone 4', date: m4Start, dur: sp.m4 + ' weeks',
          what: 'Permit application drawings', ext: false },
        { label: 'Town approvals', date: m4End, dur: '(' + PERMITTING_WEEKS + ' weeks)',
          what: 'Municipal review and permit issuance', ext: true },
      ],
    };
  }

  // ── Identity blocks ───────────────────────────────────────────
  // The owner line. One name, or two when a co-signer was added at signing.
  // Architect-authored contract prose — Parts 3, 6 and 7.
  //
  // Blank line starts a paragraph. A paragraph opening with **Label.** sets
  // that lead-in bold, matching how clause text already reads. EVERYTHING is
  // escaped first, so nothing an architect types can inject markup into a
  // legal document — the bold is applied to already-safe text afterwards.
  function prose(raw) {
    const t = String(raw == null ? '' : raw).replace(/\r\n/g, '\n').trim();
    if (!t) return '';
    return t.split(/\n\s*\n/).map(function (para) {
      const safe = esc(para.trim()).replace(/\n/g, ' ');
      return '<p>' + safe.replace(/^\*\*(.+?)\*\*/, '<strong>$1</strong>') + '</p>';
    }).join('');
  }

  // A section the architect left blank points at Part 7 — but only when
  // Part 7 has something in it. Otherwise the section is omitted entirely,
  // so the pointer can never point at nothing.
  function proseOr(raw, additional) {
    const body = prose(raw);
    if (body) return body;
    return String(additional || '').trim()
      ? '<p><em>See Additional Terms below.</em></p>'
      : '';
  }

  function ownerNames(clone) {
    const a = capWords(clone.qpo_homeowner_name) || 'Homeowner';
    const b = capWords(clone.qpo_cosigner_name);
    return b ? a + ' and ' + b : a;
  }

  function architectFirm(a) {
    const base = a.company || '';
    const suffix = a.company_structure || '';
    if (!suffix) return base;
    return base + (base.indexOf(suffix) > -1 ? '' : ', ' + suffix);
  }

  function architectName(a) {
    return [a.firstname, a.lastname].filter(Boolean).join(' ');
  }

  function addressLine(p, prefix) {
    const street = capWords(p[prefix + 'address'] || p.address || '');
    const city = capWords(p[prefix + 'city'] || p.city || '');
    const state = (p[prefix + 'state'] || p.state || '').toUpperCase();
    const zip = p[prefix + 'zip'] || p.zip || '';
    const tail = [city, [state, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    return [street, tail].filter(Boolean).join(', ');
  }

  // ── Styles ────────────────────────────────────────────────────
  const STYLE = [
    '.sc-doc{font-family:"IBM Plex Sans",system-ui,sans-serif;color:#26302b;line-height:1.6;font-size:14px;max-width:820px;margin:0 auto}',
    '.sc-doc h1{font-size:22px;font-weight:700;margin:0 0 4px}',
    '.sc-doc h2{font-size:16px;font-weight:700;margin:32px 0 10px;padding-bottom:6px;border-bottom:2px solid #1f3d2b}',
    '.sc-doc h3{font-size:13px;font-weight:700;margin:20px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:#5a6b60}',
    '.sc-doc p{margin:0 0 10px}',
    '.sc-hdr{border-bottom:3px solid #1f3d2b;padding-bottom:14px;margin-bottom:18px}',
    '.sc-firm{font-size:18px;font-weight:700;color:#1f3d2b}',
    '.sc-meta{font-size:12px;color:#5a6b60;margin-top:4px}',
    '.sc-parties{width:100%;border-collapse:collapse;margin:14px 0 4px;font-size:13px}',
    '.sc-parties td{padding:5px 0;vertical-align:top}',
    '.sc-parties td:first-child{width:150px;color:#5a6b60;font-size:11px;text-transform:uppercase;letter-spacing:.04em;font-weight:600}',
    '.sc-tbl{width:100%;border-collapse:collapse;margin:8px 0 16px;font-size:12.5px}',
    '.sc-tbl th{text-align:left;background:#f4f6f4;padding:7px 9px;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#5a6b60;border-bottom:1px solid #d9e0da}',
    '.sc-tbl td{padding:7px 9px;border-bottom:1px solid #edf1ee;vertical-align:top}',
    '.sc-r{text-align:right;white-space:nowrap}',
    '.sc-none{color:#8a968e;font-style:italic;margin:4px 0 14px}',
    '.sc-degraded{color:#8a968e;font-style:italic}',
    '.sc-floor{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#2B5B3C;margin:14px 0 0;font-weight:700}',
    '.sc-feat{font-size:11px;color:#6b7f72;line-height:1.5;margin-top:3px;text-wrap:balance}',
    // Executed signatures. Cursive is the convention an e-signature is read
    // by; the legal weight comes from the affirmative act, not the face.
    '.sc-sig-name{font-family:\'Snell Roundhand\',\'Apple Chancery\',\'Segoe Script\',\'Brush Script MT\',cursive;' +
      'font-size:26px;line-height:1.5;color:#1f3d2b;padding:2px 2px 2px;white-space:nowrap}',
    '.sc-sig-date{font-size:10px;color:#6b7f72;margin-top:3px;letter-spacing:.04em}',
    '.sc-note-item{font-size:11px;color:#4a5f52;line-height:1.5;margin-top:4px;padding-left:8px;border-left:2px solid #cfdcd4;text-wrap:balance}',
    '.sc-note-item span{font-weight:700;color:#1f3d2b}',
    '.sc-total{display:flex;justify-content:space-between;align-items:baseline;background:#f4f6f4;border:1px solid #d9e0da;border-radius:4px;padding:12px 14px;margin:14px 0}',
    '.sc-total-l{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#5a6b60;font-weight:600}',
    '.sc-total-v{font-size:20px;font-weight:700;color:#1f3d2b;font-family:"IBM Plex Mono",monospace}',
    '.sc-note{background:#fbfaf6;border-left:3px solid #c9b47a;padding:10px 14px;margin:14px 0;font-size:12.5px;color:#4a5850}',
    '.sc-goals{background:#f7f9f7;border-left:3px solid #1f3d2b;padding:12px 16px;font-style:italic;color:#39463e;white-space:pre-wrap}',
    '.sc-comments{background:#f7f9f7;border-left:3px solid #1f3d2b;padding:12px 16px;margin:14px 0;color:#26302b;white-space:pre-wrap}',
    '.sc-ack{border:1px solid #d9e0da;border-radius:4px;padding:12px 14px;margin:10px 0;font-size:13px}',
    '.sc-sig{margin-top:24px}',
    '.sc-sig>div{max-width:420px;margin-bottom:26px}',
    '.sc-sig>div:last-child{margin-bottom:0}',
    '.sc-sig>div{flex:1;min-width:230px}',
    '.sc-sig-line{border-bottom:1px solid #26302b;margin-bottom:5px}',
    // Reserves the same vertical space the cursive name occupies, so an
    // unsigned rule sits level with a signed one rather than riding up.
    '.sc-sig-blank{height:43px}',
    '.sc-sig-cap{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#5a6b60}',
    '.sc-frozen{background:#1f3d2b;color:#fff;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;padding:5px 11px;border-radius:3px;display:inline-block;margin-bottom:12px;font-weight:600}',
    '.sc-draft{background:#c9b47a;color:#26302b;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;padding:5px 11px;border-radius:3px;display:inline-block;margin-bottom:12px;font-weight:700}',
    '.sc-ext td{color:#8a968e;font-style:italic}',
  ].join('');

  // ══════════════════════════════════════════════════════════════
  // BUILD
  // ══════════════════════════════════════════════════════════════
  function build(clone, architect, opts) {
    clone = clone || {};
    architect = architect || {};
    opts = opts || {};
    const frozen = !!opts.frozen;

    // ── The prose freeze ──────────────────────────────────────
    // Everything below reads the five sections and the renewal period off
    // `architect`, live from their Contact. That is right while the
    // architect holds the pen and wrong the moment a homeowner has a
    // signable document: an edit to the Contract tab during the 36-hour
    // signature window would otherwise change the terms being signed,
    // silently, with the reviewed document and the executed one differing.
    //
    // update-qpo.js writes qpo_contract_snapshot at issue-final-contract,
    // beside the dollar snapshots. Overlaying it ONCE here means every
    // downstream consumer — Parts 3, 6 and 7, and the renewal clause —
    // reads frozen values without any of them knowing this happened.
    //
    // Falls back to live on a missing or malformed snapshot. Required, not
    // lenient: every contract issued before 22 Aug 2026 has no snapshot at
    // all, and refusing would make those documents unviewable to the
    // homeowners holding them.
    if (frozen && clone && clone.qpo_contract_snapshot) {
      try {
        const snap = JSON.parse(clone.qpo_contract_snapshot);
        if (snap && snap.sections) {
          // Copy, never mutate — the caller's architect object is reused
          // across renders in the same request.
          architect = Object.assign({}, architect, snap.sections);
          if (snap.renewalMonths != null) {
            architect.architect_renewal_months = snap.renewalMonths;
          }
        }
      } catch (e) {
        console.error('contract-render: qpo_contract_snapshot unreadable, ' +
          'rendering live terms instead:', e.message);
      }
    }

    // Frozen contracts render the snapshot, never the live values.
    const pick = function (live, snap) {
      return frozen && clone[snap] != null && clone[snap] !== ''
        ? clone[snap] : clone[live];
    };

    const C = pick('qpo_low_end_cost', 'qpo_low_end_cost_snapshot');

    // ── Fee rate ──────────────────────────────────────────────
    // The silent 7.5% default is GONE. It was safe only while Sweebe
    // Architecture was the sole firm drafting; with a panel it would
    // print an invented fee into a legal document.
    //
    // qpo_fee_rate is stamped onto the clone at send and frozen there,
    // so a contract always renders the rate it was written at. The
    // architect's live Contact rate is the fallback for clones created
    // before the property existed — a real rate, not an invented one,
    // just not a frozen one. Absent both, the contract does not render.
    const rate = toNum(clone.qpo_fee_rate) !== null
      ? toNum(clone.qpo_fee_rate)
      : toNum(architect.architect_fee_rate);
    if (rate === null || rate < 3 || rate > 20) {
      throw new Error(
        'Cannot render contract: no valid fee rate on the deal (qpo_fee_rate) ' +
        'or the architect (architect_fee_rate).'
      );
    }
    const rateStr = rate + '%';

    // ── Fee: COMPUTED, never read from storage ────────────────
    // architect_fee_total and the four retainers are HubSpot CALCULATED
    // properties whose formula hardcodes 7.5%. Reading them printed a
    // Sweebe-rate fee onto every contract regardless of qpo_fee_rate —
    // on a 5.5% repeat-client deal it overstated the fee by $11,450.
    //
    // Derived here through the same qpo-cost.js the scope editor and the
    // write path use, so there is exactly one fee formula in the system.
    // The stored fee properties are legacy display only.
    //
    // Frozen contracts stay frozen because BOTH inputs are frozen: the
    // cost comes from qpo_low_end_cost_snapshot via pick(), and
    // qpo_fee_rate is stamped on the clone at send and never moves. The
    // fee and retainer snapshots are no longer read.
    //
    // No fallback. A missing engine throws rather than let a stored
    // 7.5% figure reach a legal document.
    const QC = (typeof QpoCost !== 'undefined' && QpoCost) ||
      (typeof window !== 'undefined' && window.QpoCost) || null;
    if (!QC || typeof QC.computeFeeBundle !== 'function') {
      throw new Error(
        'Cannot render contract: qpo-cost.js is not loaded. The contract ' +
        'computes its own fee and will not fall back to a stored value.'
      );
    }
    const bundle = QC.computeFeeBundle(toNum(C), rate);
    if (bundle.fee === null || !bundle.retainers) {
      throw new Error('Cannot render contract: fee could not be computed from the stored cost and rate.');
    }
    const fee = bundle.fee;
    const r1 = bundle.retainers[0];
    const r2 = bundle.retainers[1];
    const r3 = bundle.retainers[2];
    const r4 = bundle.retainers[3];

    const li = safeParse(clone.qpo_line_items, {}) || {};
    const fd = safeParse(clone.qpo_form_data, {}) || {};

    // Exterior design signal: the project includes additions.
    // Reads line items first, falls back to form_data.
    const hasAdditions =
      (Array.isArray(li.additions) && li.additions.length > 0) ||
      (fd.additions && Object.keys(fd.additions).some(function (k) {
        return Array.isArray(fd.additions[k]) && fd.additions[k].length > 0;
      })) || false;

    const out = [];
    out.push('<style>' + STYLE + '</style>');
    out.push('<div class="sc-doc">');

    // ── Status chip ──
    if (frozen) {
      out.push('<div class="sc-frozen">Final Contract · Issued ' +
        esc(fmtDate(clone.qpo_final_issued_at)) + '</div>');
    } else {
      out.push('<div class="sc-draft">Draft — Not a Binding Agreement</div>');
    }

    // ── Header ──
    out.push('<div class="sc-hdr">');
    out.push('<div class="sc-firm">' + esc(architectFirm(architect)) + '</div>');
    out.push('<div class="sc-meta">' + esc(addressLine(architect, '')) + '</div>');
    out.push('</div>');

    out.push('<h1>Architectural Services Agreement</h1>');

    out.push('<table class="sc-parties">');
    // Both owners when a second signer was added. This block renders LIVE
    // from the deal — the freeze at issue covers PRICING only
    // (qpo_*_snapshot), never names — so a co-signer added at signing shows
    // up here the moment they are added, and the homeowner signs a document
    // that names everyone signing it.
    out.push('<tr><td>Prepared for</td><td>' + esc(ownerNames(clone)) + '</td></tr>');
    out.push('<tr><td>Project address</td><td>' + esc(addressLine({
      address: clone.qpo_homeowner_address,
      city: clone.homeowner_city,
      state: clone.homeowner_state,
      zip: clone.qpo_homeowner_zip,
    }, '')) + '</td></tr>');
    out.push('<tr><td>Date</td><td>' +
      esc(fmtDate(frozen ? clone.qpo_final_issued_at : Date.now())) + '</td></tr>');
    out.push('<tr><td>Prepared by</td><td>' + esc(architectName(architect)) +
      (architect.architect_credentials ? ', ' + esc(architect.architect_credentials) : '') +
      (architect.architect_title ? ' · ' + esc(architect.architect_title) : '') +
      '</td></tr>');

    // NO EMAIL OR PHONE ON THIS DOCUMENT — either party's, at any stage.
    // Ruling, 1 Sep 2026, and a tightening of the previous rule rather than
    // a reversal of it.
    //
    // The old gate released both parties' contact details once the homeowner
    // signed, on the reasoning that the exchange is the point of conversion.
    // What that missed is that this document is not the platform. It is
    // printed, saved, emailed onward, handed to a lender, forwarded to a
    // contractor. A homeowner's personal address and cell should not travel
    // inside a file whose whole purpose is to be circulated.
    //
    // The exchange still happens — it moved to myScopify and to the OS
    // Clients tab, where it sits behind a sign-in and cannot be forwarded by
    // accident. What the document carries instead is what a contract
    // actually needs for notice: the project address above, and the firm's
    // business address in the letterhead block at the top of this function.
    //
    // Consequence worth knowing: get-contract.js no longer ships
    // qpo_homeowner_email / qpo_homeowner_phone to architect mode at all,
    // signed or not, precisely because nothing here reads them any more. Do
    // not restore this block without restoring that.
    out.push('</table>');

    // ── Part 1 ──
    out.push('<h2>Part 1 — Our Project Goals</h2>');
    if (clone.qpo_project_goals) {
      out.push('<div class="sc-goals">' + esc(clone.qpo_project_goals) + '</div>');
    } else {
      out.push('<p class="sc-none">No project goals were provided.</p>');
    }

    // ── Part 2 ──
    out.push('<h2>Part 2 — Scope of Construction</h2>');
    out.push('<p>Each line carries the floor and the qualitative selections behind its cost. ' +
      'These are what we adapt together during review.</p>');
    out.push('<div class="sc-note"><strong>Renovations &amp; remodeling</strong> is work within your ' +
      'home\u2019s existing footprint \u2014 reconfiguring, updating, or rebuilding space that is already ' +
      'there. It adds no new square footage.<br><br>' +
      '<strong>Additions</strong> are new space \u2014 square footage or volume your home does not have ' +
      'today, requiring new foundation, framing, and roof. Additions carry structural and site work ' +
      'that renovations do not, which is why they price differently.</div>');
    // schemaVersion present -> v2 reader. Absent -> v1. Nothing is ever
    // backfilled, and the v1 branch stays exactly as written: the
    // in-flight QPOs have complete v1 records and would otherwise drop
    // to the degraded path and lose their per-row detail for no reason.
    const isV2 = Number(fd && fd.schemaVersion) === 2;

    out.push('<h3>Renovations &amp; Remodeling</h3>');
    out.push(isV2 ? floorSectionsV2(li.renovations, fd, 'renovations')
                  : scopeTable(li.renovations, fd, 'renovations'));
    out.push('<h3>Additions</h3>');
    out.push(isV2 ? floorSectionsV2(li.additions, fd, 'additions')
                  : scopeTable(li.additions, fd, 'additions'));

    // Corner lot (14 Oct 2026). A front-yard addition usually needs a
    // zoning variance, which neither party controls. Stated once, under
    // the additions it applies to, so the agreement records that both
    // sides knew it going in.
    if (isV2 && fd.cornerLot === true && Array.isArray(fd.spaces) &&
        fd.spaces.some(function (sp) { return sp && sp.mode === 'addition' && sp.frontYard === true; })) {
      out.push('<div class="sc-note"><strong>Corner lot.</strong> Additions marked ' +
        '\u201cExtends into a front yard\u201d usually require a variance from the ' +
        'municipal zoning board. A variance adds time and cost, and approval is not ' +
        'guaranteed. The application is decided by the municipality, not by us.</div>');
    }
    out.push('<h3>General Upgrades</h3>');
    out.push(upgradeTable(li.upgrades, fd));

    // ── Architect's Comments ──────────────────────────────────
    // Contract-facing only. Not derived from the QPO and never written
    // back to it. This is where the architect pre-empts the questions a
    // homeowner would otherwise raise as comments — and explains the
    // judgment calls behind the line items above, e.g. a full bath
    // priced as a half bath because the intended work is light.
    // Omitted entirely when empty; an empty box reads as unfinished.
    // .sc-comments carries white-space:pre-wrap, so newlines survive
    // without converting to <br>.
    if (clone.qpo_architect_comments && String(clone.qpo_architect_comments).trim()) {
      out.push('<h3>Architect\u2019s Comments</h3>');
      out.push('<div class="sc-comments">' +
        esc(String(clone.qpo_architect_comments).trim()) + '</div>');
    }

    out.push('<div class="sc-total"><span class="sc-total-l">Estimated Cost of Construction</span>' +
      '<span class="sc-total-v">' + money(C) + '</span></div>');

    out.push('<div class="sc-note">These figures represent the low end of a competitive market ' +
      'range. Contractors offering additional services — demolition and dumpsters, property ' +
      'protection, a dedicated project manager, expanded insurance coverage — typically price ' +
      'about 17.5% above this figure. Those services are real and often worth buying, but they ' +
      'are not included in this estimate and we do not charge fee against them.</div>');

    if (clone.qpo_property_info) {
      out.push('<p><strong>Property:</strong> ' + esc(clone.qpo_property_info) + '</p>');
    }

    // ── Part 3 ──
    // Every word here comes from the ARCHITECT's own Contact properties.
    // This block used to hardcode one firm's terms, so a contract issued by
    // any other architect asserted Sweebe's in-house structural engineering,
    // Sweebe's eight-month observation window and Sweebe's $2,500 credit.
    // Scopify supplies the headings and their order; the firm supplies the
    // substance.
    {
      const extra = architect.architect_additional_terms;
      const s3 = [
        ['Included in Our Fee', architect.architect_services_included],
        ['Key Terms', architect.architect_services_key_terms],
        ['Services Available Under Separate Contract', architect.architect_services_separate],
        ['Excluded From This Contract', architect.architect_services_excluded],
      ].map(function (pair) {
        const body = proseOr(pair[1], extra);
        return body ? '<h3>' + esc(pair[0]) + '</h3>' + body : '';
      }).filter(Boolean).join('');

      if (s3) {
        out.push('<h2>Part 3 — Scope of Services</h2>');
        out.push(s3);
      }
    }

    // ── Part 4 ──
    out.push('<h2>Part 4 — Fee &amp; Payment</h2>');
    out.push('<p>Our fee is <strong>' + esc(rateStr) + ' of the estimated cost of construction</strong>. The fee is rounded down to the nearest $10.</p>');
    out.push('<div class="sc-total"><span class="sc-total-l">Total Fee</span>' +
      '<span class="sc-total-v">' + money(fee) + '</span></div>');
    out.push('<p><strong>Each invoice is due on receipt. Payment prompts us to begin the body of work it funds.</strong></p>');

    const INV = [
      ['1st Invoice', 'On-boarding of existing conditions · Creating floor plan concepts · Obtaining initial contractor input', r1],
      ['2nd Invoice', 'Creating interior and exterior design concepts · Coordinating with 3rd party interior design input (finishes & fixtures) · Refining floor plans · Finalizing preliminary pricing', r2],
      ['3rd Invoice', 'Production of construction drawings for contractor estimates · Facilitating contractor bids', r3],
      ['4th Invoice', 'Final construction drawings for permit application · Code compliance documentation · Support during permitting and construction', r4],
    ];
    out.push('<table class="sc-tbl"><thead><tr><th>Invoice</th><th>Funds This Work</th>' +
      '<th class="sc-r">Amount</th></tr></thead><tbody>');
    INV.forEach(function (row) {
      out.push('<tr><td><strong>' + esc(row[0]) + '</strong></td><td>' + esc(row[1]) +
        '</td><td class="sc-r">' + money(row[2]) + '</td></tr>');
    });
    out.push('</tbody></table>');

    out.push('<p>Each invoice buys a discrete set of deliverables. You proceed one step at a time, at your prerogative — you are not committing to the full fee up front. <strong>Paid invoices are non-refundable.</strong></p>');
    out.push('<p>There are no late fees. Work on a phase begins when the invoice funding it is paid in full.</p>');

    // Platform commitment, stated in the Scopify Terms. It must render on
    // every contract regardless of what an architect writes in Part 3, so
    // it lives here where they cannot edit it away.
    //
    // "our fee", not "your fee" — Part 4 speaks in the architect's voice
    // throughout, and "your fee" reads to a homeowner as the fee they pay,
    // which inverts the meaning.
    out.push('<p><strong>Our fee is fixed to the scope in this contract.</strong> If a contractor prices this same scope higher than the construction estimate here, our fee does not rise. If you change the scope during design, we may issue a change order for the added work.</p>');

    // NOTE: the $10.00 per 24×36 sheet printing reimbursement was removed
    // from this Part. It is a firm-specific commercial term and Part 4 is
    // not editable — it now lives in the seeded Part 3 Key Terms default,
    // where an architect can change or delete it.

    // ── Part 5 ──
    out.push('<h2>Part 5 — Project Timeline</h2>');
    out.push('<p>Factors external to ' + esc(architect.company || 'us') +
      ' (contractor availability, township approvals) may affect these dates.</p>');

    // Frozen contracts anchor to the real issue date and are never shifted:
    // the document a homeowner already read must not move under them. A live
    // draft is a projection, so it anchors to today + SIGNING_LEAD_DAYS.
    const tl = buildTimeline(C, frozen && clone.qpo_final_issued_at
      ? new Date(Number(clone.qpo_final_issued_at) || clone.qpo_final_issued_at)
      : addDays(new Date(), SIGNING_LEAD_DAYS), hasAdditions);

    {
      out.push('<table class="sc-tbl"><thead><tr><th>Milestone</th><th>Est. Date</th>' +
        '<th>Duration</th><th>What Happens</th></tr></thead><tbody>');
      tl.rows.forEach(function (r) {
        out.push('<tr' + (r.ext ? ' class="sc-ext"' : '') + '>' +
          '<td><strong>' + esc(r.ext ? '(' + r.label + ')' : r.label) + '</strong></td>' +
          '<td>' + esc(fmtShort(r.date)) + '</td>' +
          '<td>' + esc(r.dur) + '</td>' +
          '<td>' + esc(r.what) + '</td></tr>');
      });
      out.push('</tbody></table>');

      out.push('<p><strong>Total ' + esc(architect.company || 'architectural') +
        ' services duration:</strong> ' + tl.totalWeeks + ' weeks</p>');
      out.push('<p><strong>Estimated Construction Start:</strong> ' +
        esc(fmtDate(tl.constructionStart)) + '</p>');
      out.push('<p><strong>Estimated Construction Completion:</strong> ' +
        esc(fmtDate(tl.constructionEnd)) + '</p>');
      out.push('<p><em>Your general contractor will provide the actual construction timeline upon being retained for the project. Construction duration is estimated at one month per $100,000 of construction cost, with a three-month minimum.</em></p>');
    }

    out.push('<p>Rows shown in parentheses are outside our services and outside our control — bidding belongs to your contractor, approvals to your municipality.</p>');

    // ── Part 6 ──
    // Two clauses whose values the SYSTEM knows are rendered by the system;
    // everything after them is the architect's own prose.
    //
    //   Timeline & Expiration — the platform's signature window. An
    //     architect must not be able to state a different one in editable
    //     prose: stage-config archives at this window and update-qpo
    //     refuses a signature past it.
    //   Renewal — architect_renewal_months, asked in the profile. A real
    //     number with real bounds beats a number typed into prose, and it
    //     removes any need for token substitution inside architect text.
    //
    // The seeded default General Conditions use bold lead-ins, NOT A–I
    // lettering, precisely so these two cannot collide with an architect
    // who rewrites their section starting at 'A'.
    {
      const extra = architect.architect_additional_terms;
      const body6 = proseOr(architect.architect_general_conditions, extra);

      const SIGN_WINDOW_HOURS = 36;
      const renewalMonths = Number(architect.architect_renewal_months);

      const sys6 = [];
      sys6.push('<p><strong>Timeline &amp; Expiration.</strong> Once issued for ' +
        'signature, this agreement stands for ' + SIGN_WINDOW_HOURS + ' hours. If it ' +
        'is not executed within that window it expires, and the construction cost ' +
        'estimate the fee is built on is no longer held. Your architect can issue a ' +
        'new agreement at current pricing.</p>');

      // No fallback. An unstored renewal period is not invented here — the
      // profile gate requires it before a contract can be drafted, so a
      // blank means something upstream failed and the clause is omitted
      // rather than fabricated.
      if (Number.isFinite(renewalMonths) && renewalMonths > 0) {
        sys6.push('<p><strong>Renewal.</strong> If our services are still in ' +
          'progress ' + renewalMonths + ' months after signing, we continue only ' +
          'under a renewed agreement.</p>');
      }

      if (body6 || sys6.length) {
        out.push('<h2>Part 6 — General Conditions</h2>');
        out.push(sys6.join(''));
        out.push(body6);
      }

      // ── Part 7 ──
      // Where an architect makes the agreement theirs. Sections left blank
      // above point here, so this is the one that has to carry them.
      const body7 = prose(extra);
      if (body7) {
        out.push('<h2>Part 7 — Additional Terms</h2>');
        out.push(body7);
      }
    }

    // ── Acknowledgments + signature (final only) ──
    if (frozen) {
      // The acknowledgment checkboxes are gone. They were hardcoded to one
      // firm's Sections E and I — every architect's contract asked a
      // homeowner to acknowledge Sweebe's clauses — and a signature on the
      // agreement covers the agreement. A tick box above it added nothing.
      out.push('<h2>Signatures</h2>');

      // A signed party shows their name in script above the rule, dated
      // beneath. An unsigned one shows the rule and waits. The architect
      // signs at issue, so on a final contract theirs is always present.
      // Returns '' for a party who has NOT signed. An empty rule captioned
      // "Awaiting signature" stated the obvious and reserved space where the
      // homeowner's signature was about to appear — so unsigned parties are
      // simply absent, and the block grows as the contract is executed.
      // `required` blocks always render. The architect never signs by hand:
      // their signature is applied on delivery, so on a final contract it is
      // a property of the document, not evidence of an act — and it can never
      // be absent. An OWNER block renders only once they have actually
      // signed, since theirs is the act the document is waiting on.
      const sigBlock = function (name, sub, signedAt, required) {
        const t = signedAt
          ? new Date(/^\d+$/.test(String(signedAt).trim())
              ? parseInt(signedAt, 10) : signedAt)
          : null;
        const dated = t && !isNaN(t.getTime());
        if (!dated && !required) return '';

        // AN UNSIGNED BLOCK MUST NOT LOOK SIGNED.
        //
        // .sc-sig-name is the cursive face. Rendering an unsigned party's
        // name in it produced a contract that appeared executed by someone
        // who had not touched it — no date, but a handwritten-looking name
        // above a ruled line reads as a signature to anyone glancing at a
        // printout. That is not a cosmetic problem on a binding document.
        //
        // Unsigned instead gets what a paper contract gets: EMPTY SPACE
        // above the rule, then the printed name and role beneath it. The
        // cursive face is reserved for a signature that actually happened,
        // and the affirmative act is what puts it there.
        if (!dated) {
          return '<div>' +
            '<div class="sc-sig-blank"></div>' +
            '<div class="sc-sig-line"></div>' +
            '<div class="sc-sig-cap">' + esc(name) + ' \u00b7 ' + esc(sub) + '</div>' +
          '</div>';
        }

        return '<div>' +
          '<div class="sc-sig-name">' + esc(name) + '</div>' +
          '<div class="sc-sig-line"></div>' +
          '<div class="sc-sig-cap">' + esc(sub) + '</div>' +
          '<div class="sc-sig-date">Signed ' + esc(t.toLocaleDateString('en-US',
              { month: 'long', day: 'numeric', year: 'numeric' })) + '</div>' +
        '</div>';
      };

      const archSub = architectName(architect) +
        (architect.architect_credentials ? ', ' + architect.architect_credentials : '') +
        ' \u00b7 ' + architectFirm(architect);

      // ARCHITECT FIRST, and always. The contract reaches the homeowner
      // already executed on the architect's side, so theirs is the signature
      // that is simply there — the owners counter-sign beneath it.
      //
      // The date falls back to the issue timestamp: delivery IS the
      // signature, so any frozen contract carries one, including every
      // contract issued before qpo_architect_signed_at existed.
      const blocks = [
        sigBlock(architectName(architect), archSub,
          clone.qpo_architect_signed_at || clone.qpo_final_issued_at, true),
        // ARCHITECT VIEW ONLY draws an unsigned owner line.
        //
        // The two views need opposite things, which is why this is keyed on
        // role rather than always-on or always-off:
        //
        //   ARCHITECT — the document is the whole story. With no owner line
        //   at all, a contract awaiting counter-signature looked finished,
        //   or looked signed without the homeowner. The blank rule is what
        //   a paper contract carries.
        //
        //   HOMEOWNER — contract.html renders its own signing panel below
        //   the document: their name in cursive, "Not your legal name?",
        //   Add another signer, and the Accept button. THAT is their
        //   signature block. Drawing a second empty one above it gives a
        //   person about to sign two signature fields and no way to tell
        //   which is real.
        //
        // Once signed, qpo_homeowner_signed_at exists and the block renders
        // in both views regardless of role.
        sigBlock(capWords(clone.qpo_homeowner_name) || 'Homeowner',
          'Owner', clone.qpo_homeowner_signed_at, opts.role === 'architect'),
        // Only when there IS a co-signer — sigBlock keys off the signature
        // timestamp, which is shared with signer one, so an absent name would
        // otherwise render an empty block beside the real ones.
        clone.qpo_cosigner_name
          ? sigBlock(capWords(clone.qpo_cosigner_name), 'Owner',
              clone.qpo_homeowner_signed_at)
          : '',
      ].filter(Boolean);

      if (blocks.length) {
        out.push('<div class="sc-sig">' + blocks.join('') + '</div>');
      }
    } else if (opts.finalPreview) {
      // The architect is previewing the FINAL contract before issuing it.
      // Not frozen yet — qpo_final_issued_at is stamped at issue — so the
      // frozen branch above has not run, but calling this a draft is wrong
      // and alarming on the screen where the Issue button lives.
      out.push('<div class="sc-note"><strong>This is the final contract, not yet issued.</strong> Signature blocks are added the moment you issue it. Nothing has been sent.</div>');
    } else {
      out.push('<div class="sc-note"><strong>This is a draft.</strong> It carries no signature block and creates no obligation. Review the scope above and either send comments or request the final contract.</div>');
    }

    out.push('</div>');

    return out.join('\n');
  }

  return {
    build: build,
    durationWeeks: durationWeeks,
    buildTimeline: buildTimeline,
    milestoneSplit: milestoneSplit,
    capWords: capWords,
    constructionMonths: constructionMonths,
    ROOM_DISPLAY_NAMES: ROOM_DISPLAY_NAMES,
    FLOOR_LABELS: FLOOR_LABELS,
    MAGNITUDE_LABELS: MAGNITUDE_LABELS,
  };
});