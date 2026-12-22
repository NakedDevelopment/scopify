/* scopify-data-additions.js — Sept 2026 additions to scopify-data.js
 *
 * scopify-data.js is a transcription of the pricing spreadsheet and stays
 * that way. Everything Scopify has decided SINCE — new rooms, new features,
 * sf overrides, removals, feature groups, and the homeowner-facing trunk /
 * chip map for calculator steps 3–4 — lives here and is applied to
 * window.ScopifyData in place. Load this file immediately after
 * scopify-data.js. Every number here was stated by Mike on 11 Sep 2026.
 *
 * Fixed-dollar items are expressed the only way the data model prices
 * anything: a room rate (costPerSf) times a basket feature's sf. E.g. the
 * $25,000 stoop is a 42 sf room at $595/sf with one basket item.
 */
(function (root) {
  // Browser: mutate window.ScopifyData after scopify-data.js has loaded.
  // Node: mutate the module object scopify-data.js exports. Both callers
  // then see one catalogue; the server can price every room the calculator
  // offers. Applied once — a second require() is a no-op.
  var D = root.ScopifyData;
  if (!D && typeof module === 'object' && module.exports && typeof require === 'function') D = require('./scopify-data');
  if (!D || !D.activities) { console.warn('scopify-data-additions: ScopifyData not loaded'); return; }
  if (D.__additionsApplied) return;
  D.__additionsApplied = true;
  var A = D.activities;

  function feat(act, role, f) {
    var list = A[act].features[role];
    if (!list.some(function (x) { return x.id === f.id; })) list.push(f);
  }
  function setSf(id, sf) {
    Object.keys(A).forEach(function (k) {
      ['main','support','overlap'].forEach(function (r) {
        A[k].features[r].forEach(function (f) { if (f.id === id) f.sf = sf; });
      });
    });
  }
  function room(act, r) {
    var rooms = A[act].rooms;
    if (!rooms.some(function (x) { return x.id === r.id; })) rooms.push(r);
  }
  function dropRoom(act, id) {
    A[act].rooms = A[act].rooms.filter(function (r) { return r.id !== id; });
  }
  function copyFeature(fromAct, toAct, role, id) {
    var src = null;
    ['main','support','overlap'].forEach(function (r) {
      A[fromAct].features[r].forEach(function (f) { if (f.id === id) src = f; });
    });
    if (src) feat(toAct, role, { id: src.id, name: src.name, sf: src.sf });
  }

  // ── Hide / restrict rooms ────────────────────────────
  // Porch is a Living chip (Hanging Out's two rooms); Moving Around's third
  // porch and Eating's two just duplicate it in the long tail.
  ['porch-exterior-wood-framed-roof-covered'].forEach(function (id) { dropRoom('MOVING AROUND', id); });
  ['porch-enclosed-3-season', 'porch-covered'].forEach(function (id) { dropRoom('EATING', id); });
  // Decks are offered on both steps (10 Dec 2026). A renovated deck is
  // rebuilt by the contractor, so it prices at the addition rate: see
  // REBUILD_ROOMS below.
  ['HANGING OUT / ENTERTAINING', 'EATING'].forEach(function (k) {
    A[k].rooms.forEach(function (r) { if (r.id === 'deck') r.modes = ['renovation','addition']; });
  });
  // "Space — not yet decided" is an ADDITION by nature: you don't renovate a
  // room you haven't decided. Addition-only everywhere.
  Object.keys(A).forEach(function (k) {
    A[k].rooms.forEach(function (r) {
      if (/^space-(finished|unfinished)-unassigned$/.test(r.id)) r.modes = ['addition'];
    });
  });

  // ── Removals ─────────────────────────────────────────
  dropRoom('MOVING AROUND', 'collonade-exterior-roof-covered');
  dropRoom('MOVING AROUND', 'piazza-exterior-wood-framed-roof-covered');
  dropRoom('MOVING AROUND', 'veranda-exterior-wood-framed-roof-covered');

  // ── sf overrides (Getting Around items re-based to Mike's figures) ──
  // Every room carries a 12 sf doorway allowance on top of its features, so
  // a feature is entered at (target area − 12) to make the ROOM land on the
  // stated area: stairs 55 → 43, stoop 42 → 30, landing 35 → 23.
  setSf('stairway-interior-floor-to-floor-with-landing-at-top-and-bot', 43);
  setSf('landing-stoop-exterior-with-steps-masonry-7x8-feet', 30);
  setSf('landing-exterior-with-steps-wood-framed-5x6-feet', 23);

  // ── Rename: unassigned 3×7 feature → breathing space ─
  // A room may just need an open section where nothing gets installed.
  Object.keys(A).forEach(function (k) {
    ['main','support','overlap'].forEach(function (r) {
      A[k].features[r].forEach(function (f) {
        if (f.id === 'space-finished-for-future-assignment-3x7-feet') f.name = 'Add more breathing space to this room; 3\u00d77 feet';
        // Banquettes are seat area only (5 sf/seat, parity with a dining
        // chair). Say so, or the homeowner assumes the table came with it.
        if (f.id === 'banquette-built-in-bench-at-table-3-seats-linear')   f.name = 'Banquette / Built-in Bench, 3 seats, linear; table not included \u2014 select one separately';
        if (f.id === 'banquette-built-in-bench-at-table-4-seats-linear')   f.name = 'Banquette / Built-in Bench, 4 seats, linear; table not included \u2014 select one separately';
        if (f.id === 'banquette-built-in-bench-at-table-6-seats-u-shaped') f.name = 'Banquette / Built-in Bench, 6 seats, U-shaped; table not included \u2014 select one separately';
        // Under-counter laundry machines are overlap-tier (no area of their own);
        // the counter run over them carries the floor. Free-standing ones are
        // 16 sf each and need no counter. Say which is which.
        if (f.id === 'washing-machine-under-counter')             f.name = 'Washing Machine, under-counter; no floor area of its own \u2014 select counter top widths (without base cabinets) to cover it';
        if (f.id === 'dryer-under-counter')                       f.name = 'Dryer, under-counter; no floor area of its own \u2014 select counter top widths (without base cabinets) to cover it';
        if (f.id === 'washing-machine-or-stackable-washer-dryer') f.name = 'Washing Machine or Stackable Washer/Dryer, free-standing; no counter needed';
        if (f.id === 'dryer')                                     f.name = 'Dryer, free-standing; no counter needed';
        // Built-in window seat: the 28 sf is the seat itself plus the floor you stand on to sit down.
        if (f.id === 'window-seat-bench') f.name = 'Window Seat / Bench, built-in, 2\u00d75 feet; seat plus the standing space in front of it';
      });
    });
  });
  // Island seating: name the thing (island/peninsula), not the act (eating).
  // Same id sits in COOKING and EATING; one id carries one name.
  Object.keys(A).forEach(function (k) {
    ['main','support','overlap'].forEach(function (r) {
      A[k].features[r].forEach(function (f) {
        if (f.id === 'island-eating-per-stool-24-inch-width-x-5-foot-depth') f.name = 'Island / Peninsula; 24-inch width per stool';
      });
    });
  });

  // ── Tables are table-top only (ruling, 12 Sep 2026) ──
  // Seating area rides on the chairs, stools and banquettes the homeowner
  // picks, so a table never double-counts a banquette side or an empty end.
  // Old figures carried 24 in of clearance on every edge (a table for 6 was
  // 63 sf); those are now the chairs' job at 5 sf each. Bar runs are NOT in
  // this — the 8 sf bar stool already carries its own 24x36 placement.
  var TABLE_TOP = {
    'table-dining-for-4-seats':  [12, 'Table, Dining, for 4 people; table top only \u2014 select chairs (or a banquette) for the seating'],
    'table-dining-for-6-seats':  [15, 'Table, Dining, for 6 people; table top only \u2014 select chairs (or a banquette) for the seating'],
    'table-dining-for-10-seats': [35, 'Table, Dining, for 10 people; table top only \u2014 select chairs for the seating'],
    'table-dining-for-14-seats': [49, 'Table, Dining, for 14 people; table top only \u2014 select chairs for the seating'],
    'table-high-top-caf-2-seats-around':       [4,  'Table, High Top / Caf\u00e9, for 2; table top only \u2014 select stools or chairs'],
    'table-high-top-caf-4-seats-around':       [9,  'Table, High Top / Caf\u00e9, for 4; table top only \u2014 select stools or chairs'],
    'table-high-top-6-seats-around':           [15, 'Table, High Top, for 6; table top only \u2014 select stools or chairs'],
    'table-high-top-caf-table-2-seats-around': [4,  'Table, High Top / Caf\u00e9, for 2; table top only \u2014 select stools or chairs'],
    'table-high-top-caf-table-4-seats-around': [9,  'Table, High Top / Caf\u00e9, for 4; table top only \u2014 select stools or chairs']
  };
  Object.keys(A).forEach(function (k) {
    ['main','support','overlap'].forEach(function (r) {
      A[k].features[r].forEach(function (f) {
        var t = TABLE_TOP[f.id];
        if (t) { f.sf = t[0]; f.name = t[1]; }
      });
    });
  });

  // ── Kitchen sink: one row, not three ─────────────────
  // Dishwasher and trash drawer sit UNDER the sink's two 24-inch flanks
  // (overlap tier, no area). Three rows read as three purchases; fold the
  // pair into the sink's description and take them out of the kitchen
  // basket. Both stay in the Add list for a second unit elsewhere.
  Object.keys(A).forEach(function (k) {
    ['main','support','overlap'].forEach(function (r) {
      A[k].features[r].forEach(function (f) {
        if (f.id === 'sink-kitchen-36-inches-wide-flanked-by-24-inch-countertop-eac') {
          f.name = 'Sink, Kitchen; 36 inches wide, flanked by 24-inch countertop each side, dishwasher and trash drawer under';
        }
      });
    });
  });
  A['COOKING'].rooms.forEach(function (r) {
    r.starterBasket = (r.starterBasket || []).filter(function (b) {
      return !(b.tier === 'overlap' && (b.id === 'dishwasher' || b.id === 'trash-drawer'));
    });
  });
  // Laundry chute stays in the catalogue but opens in no room by default.
  Object.keys(A).forEach(function (k) {
    A[k].rooms.forEach(function (r) {
      r.starterBasket = (r.starterBasket || []).filter(function (b) { return b.id !== 'laundry-chute-24x24-inches'; });
    });
  });

  // ── New features ─────────────────────────────────────
  var MV = 'MOVING AROUND', HO = 'HANGING OUT / ENTERTAINING', SL = 'SLEEPING', CK = 'COOKING', ST = 'STORING';

  // Mechanical equipment is free-standing: the room is sized to hold it,
  // the equipment itself is priced as a whole-house upgrade (Heating; Water
  // Heater). 60 sf = unit plus service clearance; 25 sf = tank plus access.
  feat(ST, 'main', { id: 'furnace-or-boiler-floor-space-for', name: 'Furnace or Boiler; floor space for', sf: 60 });
  feat(ST, 'main', { id: 'water-heater-floor-space-for',      name: 'Water Heater; floor space for',      sf: 25 });
  A[ST].rooms.forEach(function (r) {
    if (r.id !== 'utility-mechanical-room') return;
    r.starterBasket.push({ tier: 'main', id: 'furnace-or-boiler-floor-space-for', qty: 1 });
    r.starterBasket.push({ tier: 'main', id: 'water-heater-floor-space-for',      qty: 1 });
  });
  feat(MV, 'main', { id: 'portico-exterior-at-entry-door-roofed', name: 'Portico, exterior, at entry door; shed or gable roof', sf: 3 });   // 3 + 12 door = 15
  feat(MV, 'main', { id: 'steps-to-deck-wood-framed', name: 'Steps to Deck, wood-framed', sf: 8 });   // 8 + 12 = 20
  feat(MV, 'main', { id: 'stairway-exterior-to-basement-masonry', name: 'Stairway, exterior, to basement; masonry', sf: 28 });  // 28 + 12 = 40
  feat(HO, 'main', { id: 'fire-pit-36-inch-diameter', name: 'Fire Pit, 36-inch diameter; with seating clearance', sf: 65 });
  feat(HO, 'main', { id: 'grill-outdoor-60x30-inches', name: 'Grill, outdoor; 60x30 inches', sf: 28 });
  feat(HO, 'support', { id: 'trunk-48x24-inches', name: 'Trunk; 48x24 inches', sf: 20 });
  feat(HO, 'support', { id: 'trunk-60x30-inches', name: 'Trunk; 60x30 inches', sf: 28 });
  feat(SL, 'support', { id: 'trunk-48x24-inches', name: 'Trunk; 48x24 inches', sf: 20 });
  feat(SL, 'support', { id: 'trunk-60x30-inches', name: 'Trunk; 60x30 inches', sf: 28 });
  // Patio basket needs a 6-seat dining table under Hanging Out; it lives under Eating.
  copyFeature('EATING', HO, 'main', 'table-dining-for-6-seats');   
  copyFeature('EATING', HO, 'main', 'chair-side-dining');

  // ── New rooms ────────────────────────────────────────
  // modes: which calculator step offers the chip. Interior linkages are
  // renovated AND added; exterior work is rebuilt, so addition-only.
  room(HO, { id: 'patio', room: 'Patio', costPerSf: 250, modes: ['renovation','addition'], starterBasket: [
    { tier: 'main', id: 'table-dining-for-6-seats', qty: 1 },
    { tier: 'main', id: 'chair-side-dining', qty: 6 },
    { tier: 'main', id: 'chair-accent-club-lounge-42x42-inches', qty: 2 },
    { tier: 'support', id: 'table-side', qty: 1 },
    { tier: 'main', id: 'fire-pit-36-inch-diameter', qty: 1 },
    { tier: 'main', id: 'grill-outdoor-60x30-inches', qty: 1 } ] });

      // Eat-in dining is the banquette room. Dinette and formal keep their
  // authored baskets; this one drops the island stools and counters that
  // made it read like a second kitchen.
  A['EATING'].rooms.forEach(function (r) {
    if (r.id !== 'dining-area-eat-in-type') return;
    r.room = 'Dining Area, eat-in / banquette';
    r.starterBasket = [
      { tier: 'main', id: 'banquette-built-in-bench-at-table-3-seats-linear', qty: 1 },
      { tier: 'main', id: 'table-dining-for-6-seats', qty: 1 },
      { tier: 'main', id: 'chair-side-dining', qty: 3 },
      { tier: 'support', id: 'credenza-15-inch-widths-of', qty: 2 } ];
  });

  var kitchen = A[CK].rooms.filter(function (r) { return r.id === 'kitchen'; })[0];
  room(CK, { id: 'kitchen-outdoor', room: 'Kitchen - outdoor', costPerSf: kitchen ? kitchen.costPerSf : 900,
    modes: ['renovation','addition'], starterBasket: kitchen ? JSON.parse(JSON.stringify(kitchen.starterBasket)) : [] });

  room(MV, { id: 'hall-vestibule', room: 'Hall / Vestibule', costPerSf: 600, minSf: 28, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'space-finished-for-future-assignment-3x7-feet', qty: 1 } ] });
  room(MV, { id: 'stairs-interior', room: 'Stairs - interior (with landing)', costPerSf: 545, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'stairway-interior-floor-to-floor-with-landing-at-top-and-bot', qty: 1 } ] });   // 55 sf × $545 ≈ $30,000
  room(MV, { id: 'stoop-masonry', room: 'Stoop, masonry', costPerSf: 595, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'landing-stoop-exterior-with-steps-masonry-7x8-feet', qty: 1 } ] });          // 42 sf × $595 ≈ $25,000
  room(MV, { id: 'landing-exterior-wood-framed', room: 'Landing, exterior, wood-framed', costPerSf: 429, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'landing-exterior-with-steps-wood-framed-5x6-feet', qty: 1 } ] });             // 35 sf × $429 ≈ $15,000
  // At-grade landings: a 4x4 pad at an exterior door to step out onto before
  // grade. No steps — the with-steps landing and the stoop stay separate.
  // Feature sf 4 + the 12 sf door allowance = 16 sf priced.
  feat(MV, 'main', { id: 'landing-exterior-at-grade-wood-framed-4x4-feet', name: 'Landing, exterior, at grade, wood-framed; 4\u00d74 feet at an exterior door', sf: 4 });
  feat(MV, 'main', { id: 'landing-exterior-at-grade-masonry-4x4-feet',     name: 'Landing, exterior, at grade, masonry; 4\u00d74 feet at an exterior door',     sf: 4 });
  room(MV, { id: 'landing-at-grade-wood-framed', room: 'Landing, at grade, wood-framed', costPerSf: 312.5, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'landing-exterior-at-grade-wood-framed-4x4-feet', qty: 1 } ] });                // 16 sf × $312.50 = $5,000
  room(MV, { id: 'landing-at-grade-masonry', room: 'Landing, at grade, masonry', costPerSf: 468.75, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'landing-exterior-at-grade-masonry-4x4-feet', qty: 1 } ] });                    // 16 sf × $468.75 = $7,500
  room(MV, { id: 'portico', room: 'Portico, at entry door', costPerSf: 1167, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'portico-exterior-at-entry-door-roofed', qty: 1 } ] });                         // 15 sf × $1,167 ≈ $17,500
  room(MV, { id: 'steps-to-deck', room: 'Steps to deck, wood-framed', costPerSf: 625, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'steps-to-deck-wood-framed', qty: 1 } ] });                                     // 20 sf × $625 = $12,500
  room(MV, { id: 'stairs-exterior-basement', room: 'Stairs - exterior, to basement, masonry', costPerSf: 750, modes: ['renovation','addition'],
    starterBasket: [ { tier: 'main', id: 'stairway-exterior-to-basement-masonry', qty: 1 } ] });                          // 40 sf × $750 = $30,000

  // ── Feature groups (drive which sections a room card shows per intensity) ──
  D.featureGroups = {"bar-pull-ups-stretching-wall-mounted-36-inch-lengths-of":"fixtures","bench-free-standing-exercising-weights":"furniture","bench-free-standing-sitting-storage":"furniture","hot-tub-area-for-4-6-person-8x8-feet-3-foot-wide-clear-area-":"fixtures","massage-table":"fixtures","nautilus-type-equipment-piece-station-24-inch-widths-of":"fixtures","punch-bag-free-standing-hanging":"fixtures","rowing-machine":"fixtures","sink-prep-bar-24-inches-wide-flanked-by-24-inch-countertop-e":"fixtures","space-finished-for-future-assignment-3x7-feet":"space","space-for-quipment-staging-standing-space-at-1-side-only":"space","stationary-bike-peloton":"fixtures","treadmill-elliptical-stair-mill":"fixtures","tub-soaking":"fixtures","vanity-48-inch-widths-of":"cabinets","weights-dumbbells-rack-18-inches-deep-48-inch-widths-of":"furniture","yoga-area-1-mat":"furniture","bin-trash-hamper-towels-supplies-24-inch-widths-of":"shelving","chair-accent-club-lounge-42x42-inches":"furniture","chair-chaise-lounge-48x68-inches":"furniture","chair-club-with-ottoman-42x76-inches":"furniture","chair-side":"furniture","counter-top-24-inch-widths-of-with-base-cabs-below":"counters","counter-top-24-inch-widths-of-with-wall-cabs-above":"counters","counter-top-24-inch-widths-of-with-base-cabs-below-wall-cabs":"counters","counter-top-24-inch-widths-of-w-o-base-cabs-below-or-wall-ca":"counters","shelving-built-in-30-inch-widths-of":"shelving","shelving-open-wall-mounted-30-inch-widths-of":"shelving","sink-pedestal-or-vanity-30-inch-wide":"fixtures","stool":"furniture","table-coffee":"furniture","table-side":"furniture","towel-ladder-24-inch-widths-of":"fixtures","bin-trash-hamper-towels-supplies":"shelving","bed-full-53x75-inches":"furniture","bed-king-size-california-72x84-inches":"furniture","bed-king-size-76x80-inches":"furniture","bed-queen-60x80-inches":"furniture","bed-twin-xl-38x80-inches":"furniture","bed-twin-38x75-inches":"furniture","crib-30x54-inches":"furniture","window-seat-bench":"built-ins","bench-built-in-w-wo-cabinets-cubbies-below-24-inch-widths-of":"built-ins","bench-free-standing-36-inch-lengths-of":"furniture","credenza-15-inch-widths-of":"cabinets","dresser-24-inch-widths-of":"cabinets","nightstand-24-inch-widths-of":"furniture","shelf-free-standing-24-inch-widths-of":"shelving","shelving-built-in-open-or-with-doors-24-inch-widths-of":"shelving","vanity-48-inches-wide":"cabinets","wardrobe-30-inch-widths-of":"cabinets","elevator-lula-enclosed-on-partitions-6x6-feet":"fixtures","entry-space-foyer-vestibule-interior-habitable-at-exterior-a":"space","hallway-4x6-feet-includes-partitions-that-enclose-the-long-s":"space","landing-exterior-with-steps-wood-framed-5x6-feet":"space","landing-stoop-exterior-with-steps-masonry-7x8-feet":"space","pathway-4x6-feet-excludes-partitions-that-enclose":"space","stairway-interior-floor-to-floor-with-landing-at-top-and-bot":"space","roof-protection-over-hanging-portico-awning-with-or-without-":"space","bench-free-standing":"furniture","bench-table-work-against-wall-30-deep-24-widths-of":"furniture","space-for-30x60-table-clear-area-at-ends-and-at-1-long-side":"space","space-for-30x80-table-clear-area-at-ends-and-at-1-long-side":"space","space-for-36x96-table-clear-area-at-ends-and-at-1-long-side":"space","space-for-equipment-staging-against-wall-standing-space-at-1":"space","wall-space-empty-for-future-reassignment-36-inch-widths-of":"space","bench-free-standing-36-inch-widths-of":"furniture","bin-trash-scraps-storage":"shelving","chair-side-18x24-inches":"furniture","stool-20x20-inches":"furniture","closet-storage-cabinet-24x24-inches-plus-door-walls":"cabinets","electrical-sub-panel-upgrade":"fixtures","exhaust-hood-42-inch-widths-of":"fixtures","freezer-chest-48-inches-wide":"fixtures","freezer-up-right-30-inches-wide":"fixtures","pegboard-wall-6-foot-widths-of":"shelving","refrigerator-30-inches-wide":"fixtures","shelf-ledge-wall-mounted-24-inch-widths-of":"shelving","shelving-furniture-open-or-with-doors-36-inch-widths-of":"shelving","sink-farmhouse-36-inches-wide":"fixtures","sink-utility-36-inches-wide":"fixtures","sink-utility-48-inches-wide":"fixtures","step-ladder":"space","vacuum-system":"fixtures","wall-easel-slanted-6-foot-widths-of":"space","wash-station-60-inches-wide":"fixtures","exhaust-hood":"fixtures","exhaust-fan":"fixtures","ice-maker-under-counter":"fixtures","pegboard-wall":"shelving","refrigerator-under-counter":"fixtures","sink-task":"fixtures","bidet":"fixtures","shower-unit-36x36-inches":"fixtures","shower-unit-36x42-inches":"fixtures","shower-unit-36x48-inches":"fixtures","shower-unit-42x48-inches":"fixtures","shower-custom-built-on-site-36x42-inch-increments":"fixtures","shower-custom-built-on-site-48x48-inch-increments":"fixtures","shower-steam-36x42-inch-increments-excludes-access-area":"fixtures","shower-steam-48x48-inch-increments-excludes-access-area":"fixtures","sink-pedestal-double-48-inches-wide":"fixtures","sink-pedestal-single-30-inches-wide":"fixtures","toilet-in-open-space-with-or-without-washlet":"fixtures","toilet-in-own-space-with-or-without-washlet":"fixtures","towel-rod-hydronic-vertical-radiator-24-widths-of":"fixtures","tub-shower-combo-alcove-corner-30x60-inches":"fixtures","tub-shower-combo-alcove-corner-36x72-inches":"fixtures","tub-free-standing-36x72-inches":"fixtures","tub-jet-48x72":"fixtures","vanity-sink-double-basin-72-inches-wide":"cabinets","vanity-sink-single-basin-33-inches-wide":"cabinets","cabinets-full-height-24-inch-widths-of":"cabinets","counter-top-24-inch-widths-of-with-base-cabinets-below":"counters","counter-top-24-inch-widths-of-with-wall-cabinets-above":"counters","counter-top-24-inch-widths-of-w-base-cabs-below-wall-cabs-ab":"counters","display-storage-counter-or-ledge-24-inch-widths-of":"cabinets","display-storage-shelving-24-inch-widths-of-not-over-other-se":"shelving","vanity-console-free-standing-21x50-inches":"cabinets","chair-side-for-example-at-within-a-vanity-use-area":"furniture","mirror":"fixtures","medicine-cabinet-over-a-counter-top":"cabinets","stool-for-example-at-within-a-vanity-use-area":"furniture","tray-for-example-sitting-on-the-edge-of-a-bath-tub":"furniture","car-parking-area-12x24-feet":"space","loading-drop-off-space-at-one-side-8x22-feet":"space","cabinets-full-floor-to-ceiling-24-inch-widths-of":"cabinets","cooler-full-height-30-inch":"fixtures","cooler-under-counter-30-inch":"fixtures","display-shelving-24-inch-widths-of-not-over-other-selected-i":"shelving","glassware-cabinet-shelf-rack-24-inch-widths-of":"fixtures","kegerator":"fixtures","wine-rack-cube-12-inch-depth-15-inch-widths-of-bottle-perpen":"fixtures","wine-rack-15-inch-depth-15-inch-widths-of-bottle-perpendicul":"fixtures","wine-rack-6-8-inches-depth-15-inch-widths-of-bottle-stores-p":"fixtures","barrel-wood-slat-decorative-or-as-tasting-station-in-the-rou":"fixtures","sink-pedestal-work-24-inches-wide":"fixtures","table-high-top-caf-table-2-seats-around":"furniture","table-high-top-caf-table-4-seats-around":"furniture","chair-side-for-example-within-table-clearance-area":"furniture","sink-bar-for-example-located-on-a-counter-top":"fixtures","sink-kitchen-farm-type":"fixtures","stool-for-example-within-high-top-table-clearance-area":"furniture","cooktop-range-30-inch":"fixtures","cooktop-range-36-inch":"fixtures","cooktop-range-48-inch":"fixtures","cooler-wine-full-height-30-inch":"fixtures","island-eating-per-stool-24-inch-width-x-5-foot-depth":"cabinets","freezer-24-inch":"fixtures","freezer-30-inch":"fixtures","oven-hearth-30-inch":"fixtures","oven-in-cabinet-wall":"fixtures","refrigerator-w-wo-freezer-counter-depth-30-inch":"fixtures","refrigerator-w-wo-freezer-counter-depth-36-inch":"fixtures","refrigerator-w-wo-freezer-counter-depth-42-inch":"fixtures","refrigerator-w-wo-freezer-counter-depth-48-inch":"fixtures","sink-kitchen-36-inches-wide-flanked-by-24-inch-countertop-eac":"fixtures","baker-s-table-as-peninsula-30x30-inches":"fixtures","baker-s-table-as-peninsula-30x48-inches":"fixtures","baker-s-table-as-peninsula-36x36-inches":"fixtures","baker-s-table-as-peninsula-36x48-inches":"fixtures","butcher-block-table-as-island-18x18-inches":"furniture","butcher-block-table-as-island-24x24-inches":"furniture","butcher-block-table-as-island-30x30-inches":"furniture","butcher-block-table-as-island-36x36-inches":"furniture","butcher-block-table-as-island-40x30-inches":"furniture","butcher-block-table-as-island-40x36-inches":"furniture","butcher-block-table-as-peninsula-18x18-inches":"furniture","butcher-block-table-as-peninsula-24x24-inches":"furniture","butcher-block-table-as-peninsula-30x30-inches":"furniture","butcher-block-table-as-peninsula-36x36-inches":"furniture","butcher-block-table-as-peninsula-40x30-inches":"furniture","butcher-block-table-as-peninsula-40x36-inches":"furniture","counter-top-bar-additional-run":"counters","countertop-as-island-24-inch-widths-of-with-base-cabs-below-":"counters","countertop-as-peninsula-24-inch-widths-of-with-base-cabs-bel":"counters","display-shelving-24-inch-widths-of":"shelving","pantry-cabinet-reach-in-roll-out-typical-unit-width-5-linear":"cabinets","pantry-walk-in":"cabinets","pet-nook-bed-built-in-30-inch-widths-of":"fixtures","appliance-garage-24-inches-wide-on-counter":"fixtures","appliance-garage-30-inches-wide-on-counter":"fixtures","appliance-garage-36-inches-wide-on-counter":"fixtures","coffee-maker-in-cabinet-on-counter":"fixtures","cooler-wine-under-counter":"fixtures","dishwasher-in-cabinet-under-counter":"fixtures","dishwasher":"fixtures","display-shelving-wall-mounted":"shelving","ice-machine-under-counter":"fixtures","microwave-in-cabinet":"fixtures","range-hood-and-make-up-air-unit-over-range-oven":"fixtures","recycling-bins-in-cabinet":"fixtures","refrigerator-mini-beverage-under-counter":"fixtures","salamander-on-counter-over-range":"fixtures","shelving-open-or-with-doors-wall-mounted":"shelving","sink-30-inch-in-cabinet":"fixtures","sink-36-inch-in-cabinet":"fixtures","sink-prep-secondary-in-cabinet":"fixtures","sink-wash-station-60-inch-in-cabinet":"fixtures","steamer-drawer-in-cabinet":"fixtures","trash-drawer":"fixtures","wall-oven-single-or-multiple-stacked-in-cabinet":"space","warming-drawer-in-cabinet":"fixtures","banquette-built-in-bench-at-table-3-seats-linear":"built-ins","banquette-built-in-bench-at-table-4-seats-linear":"built-ins","banquette-built-in-bench-at-table-6-seats-u-shaped":"built-ins","bar-finished-paneled-knee-space-below-60-inch-widths-of":"counters","chair-side-dining":"furniture","drink-stand-side-table":"fixtures","table-dining-for-10-seats":"furniture","table-dining-for-14-seats":"furniture","table-dining-for-4-seats":"furniture","table-dining-for-6-seats":"furniture","table-high-top-caf-2-seats-around":"furniture","table-high-top-caf-4-seats-around":"furniture","table-high-top-6-seats-around":"furniture","hutch-15-inch-widths-of":"cabinets","bench-nook-built-in-36x72-inches":"built-ins","desk-built-in-24x48-inches":"furniture","desk-built-in-24x60-inches":"furniture","desk-built-in-30x48-inches":"furniture","desk-built-in-30x60-inches":"furniture","chair-bean-bag-floor":"furniture","chair-recliner-35-sf":"furniture","desk-table-30x60-inches-as-island":"furniture","desk-table-30x60-inches-as-peninsula":"furniture","desk-30x60-inches-free-standing-against-wall":"furniture","sofa-2-seater-compact":"furniture","sofa-3-seater":"furniture","sofa-3-seater-l-shape-sectional":"furniture","sofa-4-seater":"furniture","sofa-4-seater-l-shape-sectional":"furniture","sofa-5-seater":"furniture","sofa-5-seater-l-shape-sectional":"furniture","table-foos":"furniture","table-ping-pong":"furniture","table-pool":"furniture","built-ins-cabinets-full-floor-to-ceiling-24-inch-widths-of":"cabinets","shelving-built-in-18-inches-deep-open-or-with-doors-24-inch-":"shelving","dog-wash-42x42-unit":"fixtures","dryer":"fixtures","hanging-rod-wall-space-24-inch-widths-of":"shelving","ironing-board-54-inch-width-floor-space-for":"furniture","laundry-maid-hoistable-multi-barred-rack-30x60-inches":"fixtures","laundry-tub":"fixtures","sink-pedestal-or-vanity-30-inches-wide":"fixtures","wall-dryers-wall-mounted-drying-rack-collapsable-40-inch-wid":"space","washing-machine-or-stackable-washer-dryer":"fixtures","counter-top-24-inch-widths-of-w-base-cabs-below":"counters","counter-top-24-inch-widths-of-w-wall-cabs-above":"counters","counter-top-24-inch-widths-of-w-base-cabs-below-and-wall-cab":"counters","counter-top-24-inch-widths-of-w-o-base-cabs-below-and-wall-c":"counters","pet-nook-bed-built-in-30-widths-of":"fixtures","table-space-at-wall-30x30-inches":"furniture","table-space-as-island-30x30-inches":"furniture","table-space-at-wall-30x42-inches":"furniture","table-space-as-island-30x42-inches":"furniture","table-space-at-wall-30x48-inches":"furniture","table-space-as-island-30x48-inches":"furniture","table-space-at-wall-30x60-inches":"furniture","table-space-as-island-30x60-inches":"furniture","dryer-under-counter":"fixtures","ironing-board-in-cabinet":"furniture","washing-machine-under-counter":"fixtures","closet-storage-cabinet-24-inch-widths-of":"cabinets","laundry-chute-24x24-inches":"fixtures","space-unfinished-for-future-assignment-3x7-feet":"space","bench-free-standing-furniture-36-inch-widths-of":"furniture","bin-trash-hamper-storage":"shelving","balcony-exterior-at-upper-story-5x8-feet":"space","chair-arm-recliner":"furniture","chair-high-back-48x68-inches":"furniture","chair-theater-single":"furniture","chair-theater-double":"furniture","chair-theater-triple":"furniture","chair-theater-quadruple":"furniture","deck-rear-yard-type-14x14-feet":"space","porch-roof-covered-open-aired-wood-framed-8x16":"space","porch-roof-covered-3-season-screened-wood-framed-12x14":"space"};
  D.groupOrder = ['fixtures','counters','cabinets','built-ins','shelving','furniture','space'];
  D.groupLabels = { fixtures: 'Fixtures & appliances', counters: 'Counters & surfaces', cabinets: 'Cabinets',
  'built-ins': 'Other installations', shelving: 'Shelving & storage', furniture: 'Furniture', space: 'Space & areas' };
  // Fixtures are permanently fastened; furniture is not. Refinish touches
  // only what's fastened or surfaced; Reconfigure opens the rest; Full gut
  // adds raw area.
  D.groupsByIntensity = {
    'Replace / Refinish Only':   ['fixtures','counters'],
    'Good Update / Reconfigure': ['fixtures','counters','cabinets','built-ins','shelving','furniture'],
    'Full Gut / From Scratch':   ['fixtures','counters','cabinets','built-ins','shelving','furniture','space']
  };
  D.featureGroups['landing-exterior-at-grade-wood-framed-4x4-feet'] = 'space';
  D.featureGroups['landing-exterior-at-grade-masonry-4x4-feet'] = 'space';
  D.featureGroups['credenza-15-inch-widths-of'] = 'furniture';
  D.featureGroups['dresser-24-inch-widths-of'] = 'furniture';    // case goods are bought, not built
  D.featureGroups['wardrobe-30-inch-widths-of'] = 'furniture';
  D.featureGroups['hutch-15-inch-widths-of'] = 'furniture';
  D.featureGroups['furnace-or-boiler-floor-space-for'] = 'furniture';
  D.featureGroups['water-heater-floor-space-for'] = 'furniture';
  D.featureGroups['drink-stand-side-table'] = 'furniture';
  D.groupOf = function (featureId) { return D.featureGroups[featureId] || 'furniture'; };

// ── Upgrade scope (Sep 2026) ─────────────────────────
  // room  = changes the room's VOLUME or its LINKAGE to another space or
  //         the outside (doors beyond the one every room has). Rendered on
  //         the room card under "Upgrades"; inherits floor + mode.
  // house = everything else; stays on the Whole-house work step.
  // section:'built' = a room upgrade that reads as a built-in (fireplaces):
  //         rendered inside Built-in, still priced by unitCost.
  // retired = priced twice now that Getting Around / Patio are rooms; hidden.
  D.upgradeScope = {
    'ceilings-refinishing-7x10-foot-area-70-sf': {'scope':'house'},
    'chimney-removal-masonry-1-story-section-support-remaining-po': {'scope':'house'},
    'chimney-removal-masonry-complete': {'scope':'house'},
    'chimney-repair-existing-liner-per-1-story-section-purchase-i': {'scope':'house'},
    'chimney-re-build-or-extend-existing-masonry-per-1-story-sect': {'scope':'house'},
    'door-and-frame-jamb-main-entry-double-leaf-72-inches-wide-pu': {'scope':'room'},
    'door-and-frame-jamb-main-entry-single-leaf-36-inches-and-2-1': {'scope':'room'},
    'door-and-frame-jamb-main-entry-single-leaf-36-inches-purchas': {'scope':'room'},
    'door-and-frame-jamb-main-entry-single-leaf-42-inches-and-2-1': {'scope':'room'},
    'door-and-frame-jamb-main-entry-single-leaf-42-inches-purchas': {'scope':'room'},
    'door-and-frame-jamb-main-entry-single-leaf-48-inch-pivot-pur': {'scope':'room'},
    'door-garage-16-feet-wide-purchase-install': {'scope':'house'},
    'door-garage-9-feet-wide-purchase-install': {'scope':'house'},
    'door-garage-bi-fold-carriage-type-custom-16-feet-wide-purcha': {'scope':'house'},
    'door-garage-bi-fold-carriage-type-custom-9-feet-wide-purchas': {'scope':'house'},
    'door-garage-glass-16-feet-wide-purchase-install': {'scope':'house'},
    'door-garage-glass-9-feet-wide-purchase-install': {'scope':'house'},
    'door-interior-new-replace-existing-single-leaf-leaf-only-sol': {'scope':'room'},
    'door-interior-new-replace-pocket-door-frame-kit-30-x-80-inch': {'scope':'room'},
    'door-interior-new-replace-pre-hung-solid-core-unfinished-pin': {'scope':'room'},
    'door-patio-bi-fold-3-panel-108-inches-wide': {'scope':'room'},
    'door-patio-entry-exterior-access-30-inches-wide': {'scope':'room'},
    'door-patio-slider-or-french-with-sidelights-exterior-access-': {'scope':'room'},
    'door-patio-slider-or-french-exterior-access-60-inches-wide': {'scope':'room'},
    'door-pull-down-attic-access-30-x-60-inches': {'scope':'house'},
    'door-refinish-single-leaf-casing-and-trim': {'scope':'house'},
    'electrical-circuitry-wiring-per-750-square-foot-story': {'scope':'house'},
    'electrical-main-relocate-materials-and-labor': {'scope':'house'},
    'electrical-points-when-finishing-a-space-outlets-fixture-j-b': {'scope':'house'},
    'electrical-circuit-panel-board-or-sub-panel-per-100-amps-sup': {'scope':'house'},
    'elevator-lula-and-mechanical-equipment': {'scope':'house'},
    'equipment-relocate-generator-condenser-unit-or-similar': {'scope':'house'},
    'fireplace-surround-mantel-carpentry-per-linear-foot-supplied': {'scope':'room', 'section':'built'},
    'fireplace-surround-mantel-tile-or-brick-per-linear-foot-supp': {'scope':'room', 'section':'built'},
    'fireplace-gas-insert-factory-flue-supplied-and-installed': {'scope':'room', 'section':'built'},
    'fireplace-wood-burning-insert-factory-flue-supplied-and-inst': {'scope':'room', 'section':'built'},
    'fireplace-wood-burning-stove-factory-flue-supplied-and-insta': {'scope':'room', 'section':'built'},
    'floor-refinishing-wood-sand-stain-per-100-square-feet': {'scope':'house'},
    'floor-concrete-slab-refinishing-7x10-foot-area-70-sf': {'scope':'house'},
    'floor-not-level-corrective-framing-of-7x10-foot-area-70-sf': {'scope':'house'},
    'flooring-hardwood-per-100-square-feet-supplied-and-installed': {'scope':'house'},
    'flooring-laminate-per-100-square-feet-supplied-and-installed': {'scope':'house'},
    'flooring-tile-per-100-square-feet-supplied-and-installed': {'scope':'house'},
    'flooring-vinyl-plank-lvp-per-100-square-feet-supplied-and-in': {'scope':'house'},
    'french-drain-and-sump-pit-materials-and-labor-serving-500-sf': {'scope':'house'},
    'hvac-forced-air-ducted-with-condenser-unit-1-zone-supply-ins': {'scope':'house'},
    'hvac-mini-split-cassette-ductless-with-condenser-unit-1-zone': {'scope':'house'},
    'heating-boiler-hydronic-hot-water-baseboard': {'scope':'house'},
    'heating-boiler-steam-new-replacement-unit': {'scope':'house'},
    'heating-electric-baseboard-48-inch-unit-per-10x10-foot-space': {'scope':'house'},
    'heating-electric-radiant-under-floor-mat-per-25-square-feet-': {'scope':'house'},
    'heating-furnace-forced-air-ducts-not-included': {'scope':'house'},
    'insulation-blown-in-or-fiberglass-batts-per-100-square-feet': {'scope':'house'},
    'insulation-spray-foam-r-19-per-100-square-feet-supplied-and-': {'scope':'house'},
    'insulation-spray-foam-r-60-per-100-square-feet-supplied-and-': {'scope':'house'},
    'lift-chair-on-stairs-1-stair-flight-supplied-and-installed': {'scope':'house'},
    'lift-platform-floor-to-floor': {'scope':'house'},
    'lift-platform-not-floor-to-floor': {'scope':'house'},
    'patio-raised-14x14-unit': {'scope':'retired'},
    'plumbing-stack-1-story-section-or-1-horizontal-run': {'scope':'house'},
    'portico-open-aired-roof-protection-at-door': {'scope':'retired'},
    'roofing-replace-existing-per-100-square-feet': {'scope':'house'},
    'siding-non-vinyl-non-masonry-per-100-square-feet-supplied-an': {'scope':'house'},
    'siding-paint-patch-existing-brick-per-100-square-feet': {'scope':'house'},
    'siding-paint-patch-existing-wood-composite-per-100-square-fe': {'scope':'house'},
    'siding-replace-existing-vinyl-per-100-square-feet': {'scope':'house'},
    'skylight-new-typical-unit-size-33x33-inches-curb-mounted-sup': {'scope':'room'},
    'stairwell-exterior-masonry-basement-egress': {'scope':'retired'},
    'stairway-stairwell-1-floor-to-1-floor-no-landings': {'scope':'retired'},
    'trim-work-soffits-exterior-per-10-linear-feet-supplied-and-i': {'scope':'house'},
    'trim-work-interior-per-10-linear-feet-supplied-and-installed': {'scope':'house'},
    'walls-finishing-7x10-foot-area-70-sf': {'scope':'house'},
    'walls-correcting-out-of-plumb-framing-per-7-linear-feet-10-f': {'scope':'house'},
    'water-heater-tank': {'scope':'house'},
    'water-heater-on-demand-tankless': {'scope':'house'},
    'water-heater-on-demand-with-mini-tank-booster-supplied-and-i': {'scope':'house'},
    'window-new-construction-typical-unit-size-36x60-inches-non-v': {'scope':'room'},
    'window-new-construction-typical-unit-size-36x60-inches-vinyl': {'scope':'room'},
    'beam-structural-install-5-feet-lengths-of': {'scope':'room'},
    'ceiling-floor-opening-7x10-feet-70-sf': {'scope':'room'},
    'roof-dormer-large-sized-for-3-standard-windows': {'scope':'room'},
    'roof-dormer-medium-sized-for-2-standard-windows': {'scope':'room'},
    'roof-dormer-small-sized-for-1-standard-window': {'scope':'room'},
    'wall-make-opening-non-structural-5-feet-lengths-of': {'scope':'room'},
    'wall-make-opening-structural-5-feet-lengths-of': {'scope':'room'},
    'wall-new-partition-framing-5-feet-lengths-of': {'scope':'room'},
  };
  D.upgradeScopeOf = function (id) { return D.upgradeScope[id] || { scope: 'house' }; };
  D.roomUpgrades = function () { return D.upgrades.filter(function (u) { return D.upgradeScopeOf(u.id).scope === 'room'; }); };
  D.houseUpgrades = function () { return D.upgrades.filter(function (u) { return D.upgradeScopeOf(u.id).scope === 'house'; }); };

  // ── Trunks and chips (calculator steps 3–4) ──────────
  // A chip is a room the homeowner recognises; the activity underneath is the
  // pricing key and is never shown. variants = second-tier chips.
  D.trunks = [
    { id: 'living', label: 'Living', activities: [HO, 'EATING', 'PLAYING'], chips: [
      { label: 'Family Room', act: HO, room: 'family-room' },
      { label: 'Living Room', act: HO, room: 'living-room' },
      { label: 'Den', act: HO, room: 'den' },
      { label: 'Dining', act: 'EATING', variants: [ { label: 'formal', room: 'dining-room-formal' }, { label: 'dinette', room: 'dinette' }, { label: 'eat-in / banquette', room: 'dining-area-eat-in-type' } ] },
      { label: 'Rec Room', act: 'PLAYING', room: 'rec-room' },
      { label: '3-Season Room', act: HO, room: 'three-season-room' },
      { label: 'Porch', act: HO, variants: [ { label: 'open', room: 'porch-open-roofed' }, { label: 'enclosed', room: 'porch-enclosed-roofed' } ] },
      { label: 'Deck', act: HO, room: 'deck' },
      { label: 'Patio', act: HO, room: 'patio' } ] },
    { id: 'thinking', label: 'Thinking', activities: ['FOCUSING','CREATING'], chips: [
      { label: 'Office / Study', act: 'FOCUSING', variants: [ { label: 'office', room: 'office' }, { label: 'study', room: 'study' } ] },
      { label: 'Reading Nook', act: 'FOCUSING', room: 'reading-nook' },
      { label: 'Library', act: 'FOCUSING', room: 'library' },
      { label: 'Studio', act: 'CREATING', variants: [ { label: 'general', room: 'studio' }, { label: 'art', room: 'art-studio' }, { label: 'music', room: 'music-studio' }, { label: 'photo', room: 'photography-studio' }, { label: 'recording', room: 'recording-studio' } ] } ] },
    { id: 'sleeping', label: 'Recharging', activities: [SL,'SELF-CARE'], chips: [
      { label: 'Bedroom', act: SL, variants: [ { label: 'family', room: 'bedroom-family' }, { label: 'guest', room: 'bedroom-guest' }, { label: 'nursery', room: 'bedroom-nursery' }, { label: 'primary', room: 'bedroom-primary' } ] },
      { label: 'Yoga / Meditation', act: 'SELF-CARE', room: 'yoga-space' },
      { label: 'Home Gym', act: 'SELF-CARE', room: 'home-gym' } ] },
    { id: 'bathing', label: 'Bathing', activities: ['BATHING','CLEANING'], chips: [
      { label: 'Bathroom', act: 'BATHING', variants: [ { label: 'half', room: 'bathroom-half' }, { label: 'full', room: 'bathroom-full' }, { label: 'guest / ensuite', room: 'bathroom-guest-ensuite' }, { label: 'primary', room: 'bathroom-primary' } ] },
      { label: 'Laundry', act: 'CLEANING', variants: [ { label: 'room', room: 'laundry-room' }, { label: 'closet', room: 'laundry-closet' } ] } ] },
    { id: 'cooking', label: 'Cooking', activities: [CK], chips: [
      { label: 'Kitchen', act: CK, room: 'kitchen' },
      { label: 'Kitchenette', act: CK, room: 'kitchenette' },
      { label: 'Outdoor Kitchen', act: CK, room: 'kitchen-outdoor' },
      { label: 'Bar', act: CK, variants: [ { label: 'wet', room: 'bar-wet' }, { label: 'dry', room: 'bar-dry' }, { label: 'coffee station', room: 'coffee-station' }, { label: 'beverage center', room: 'beverage-center' } ] } ] },
    { id: 'storing', label: 'Storing / Utility', activities: ['STORING','CELLARING','PARKING'], chips: [
      { label: 'Closet', act: 'STORING', variants: [ { label: 'reach-in', room: 'closet-reach-in' }, { label: 'walk-in', room: 'closet-walk-in' }, { label: 'coat', room: 'closet-coat' }, { label: 'linen', room: 'closet-linen' } ] },
      { label: 'Pantry', act: 'STORING', variants: [ { label: 'reach-in', room: 'pantry-reach-in' }, { label: 'walk-in', room: 'pantry-walk-in' }, { label: "butler's", room: 'pantry-butler-s' } ] },
      { label: 'Mudroom', act: 'STORING', room: 'mudroom' },
      { label: 'Wine Storage', act: 'CELLARING', room: 'wine-storage' },
      { label: 'Car Parking', act: 'PARKING', variants: [
        { label: 'garage, finished', room: 'garage-1-car-enclosed-finished' },
        { label: 'garage, unfinished', room: 'garage-1-car-enclosed-unfinished' },
        { label: 'carport', room: 'carport-1-car-open-aired-roofed' },
        { label: 'porte coch\u00e8re', room: 'porte-cochere-1-car-loading-space-1-side' } ] },
      { label: 'Utility / Mechanical', act: 'STORING', room: 'utility-mechanical-room' } ] },
    { id: 'getting-around', label: 'Getting Around', activities: [MV], rows: [
      { label: 'Inside', chips: [
        { label: 'Foyer', act: MV, room: 'foyer' },
        { label: 'Hall / Vestibule', act: MV, room: 'hall-vestibule' },
        { label: 'Stairs (interior)', act: MV, room: 'stairs-interior' } ] },
      { label: 'Outside', chips: [
        { label: 'Stoop', act: MV, room: 'stoop-masonry' },
        { label: 'Portico', act: MV, room: 'portico' },
        { label: 'Stairs to basement', act: MV, room: 'stairs-exterior-basement' },
        { label: 'Steps to deck', act: MV, room: 'steps-to-deck' },
        { label: 'Landing', act: MV, variants: [
          { label: 'wood-framed', room: 'landing-at-grade-wood-framed' },
          { label: 'masonry',     room: 'landing-at-grade-masonry' },
          { label: 'with steps, wood-framed', room: 'landing-exterior-wood-framed' } ] } ] } ] }
  ];

  // ── Rebuild rooms (10 Dec 2026) ──────────────────────
  // Outdoor work that gets renovated is in practice torn out and rebuilt,
  // so on the Renovations step these rooms price exactly as an addition
  // does (Mike, 10 Dec 2026): addition formula, no 0.40 renovation
  // factor, no intensity, no plumbing-stack allowance. The space keeps
  // mode 'renovation', so it is listed under Renovations on the QPO.
  // Wraps the exported functions; qpo-cost.js calls data.spaceCost and
  // data.stackAllowanceFor on this same object.
  var REBUILD_ROOMS = {};
  [['HANGING OUT / ENTERTAINING', 'deck'], ['EATING', 'deck'], [CK, 'kitchen-outdoor'],
   [MV, 'stoop-masonry'], [MV, 'landing-exterior-wood-framed'], [MV, 'landing-at-grade-wood-framed'],
   [MV, 'landing-at-grade-masonry'], [MV, 'portico'], [MV, 'steps-to-deck'],
   [MV, 'stairs-exterior-basement']].forEach(function (p) { REBUILD_ROOMS[p[0] + '::' + p[1]] = true; });
  D.isRebuildRoom = function (act, roomId) { return !!REBUILD_ROOMS[act + '::' + roomId]; };
  function asRebuilt(opts) {
    if (!opts || opts.mode === 'addition' || !D.isRebuildRoom(opts.activityName, opts.roomId)) return opts;
    var o = {}; for (var k in opts) o[k] = opts[k];
    o.mode = 'addition';
    return o;
  }
  var baseRoomCost = D.roomCost, baseSpaceCost = D.spaceCost, baseStack = D.stackAllowanceFor;
  if (baseRoomCost) D.roomCost = function (opts) { return baseRoomCost(asRebuilt(opts)); };
  if (baseSpaceCost) D.spaceCost = function (opts) { return baseSpaceCost(asRebuilt(opts)); };
  if (baseStack) D.stackAllowanceFor = function (opts) { return baseStack(asRebuilt(opts)); };

  // Which step offers a chip: a room with no modes is offered on both.
  D.roomModes = function (act, roomId) {
    var r = (A[act] && A[act].rooms || []).filter(function (x) { return x.id === roomId; })[0];
    return (r && r.modes) || ['renovation','addition'];
  };
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module === 'object' && module.exports) module.exports = require('./scopify-data');
