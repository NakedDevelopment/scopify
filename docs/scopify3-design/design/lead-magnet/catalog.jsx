/* ==================================================================
   Scopify · Estimator · Scope catalogue
   ------------------------------------------------------------------
   MIRRORS THE PRODUCTION CONTRACT in scopify-2:
     netlify/functions/scopify-data.js   (activities → rooms → features)
     netlify/functions/qpo-cost.js       (priceScope / computeTotals)

   Shape the backend expects — do not drift from it:
     spaces[]   { uid, activity, roomId, mode:'renovation'|'addition',
                  selections:[{ tier:'main'|'support'|'overlap', id, qty }],
                  finish, intensity, floor, note }
     upgrades[] { uid, id, qty, floor, note }

   A room has NO size control. Size is DERIVED from selected features:
     totalSf = Σ feature.sf × qty   for tiers main + support
     'overlap' tier features add cost but NO area.
   (Size multiplier retired 6 Aug 2026 — "a room is resized by adding
   or removing features".)

   The real catalogue is served from scopify-data.js at runtime; the
   entries below carry the real STRUCTURE with representative content
   so the UI can be built and reviewed before the feed is wired.
   ================================================================== */

/* ---------- Home-type diagrams ---------- */
function HouseDiagram(props) {
  var t = props.type;
  var roof = <polyline key="roof" points="6,30 50,8 94,30" stroke="#094427" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>;
  var labelStyle = { font: "600 8px var(--sans, system-ui)", fill: "#094427" };
  var muted = { font: "600 8px var(--sans, system-ui)", fill: "#687f8f" };

  function box(x, y, w, h, label, isBelow) {
    return (
      <g key={x + "-" + y}>
        <rect x={x} y={y} width={w} height={h} rx="2"
          fill={isBelow ? "#f0f6f4" : "#fff"}
          stroke={isBelow ? "#dbefeb" : "#094427"}
          strokeWidth="1.6"
          strokeDasharray={isBelow ? "2,2" : "0"}
        />
        <text x={x + w/2} y={y + h/2 + 3} textAnchor="middle" style={isBelow ? muted : labelStyle}>{label}</text>
      </g>
    );
  }

  var els = [];
  if (t === "1story") {
    els.push(roof);
    els.push(box(20, 30, 60, 20, "1"));
    els.push(box(20, 50, 60, 12, "B", true));
  } else if (t === "1.5story") {
    els.push(roof);
    els.push(box(20, 14, 60, 16, "½"));
    els.push(box(20, 30, 60, 20, "1"));
    els.push(box(20, 50, 60, 12, "B", true));
  } else if (t === "2story") {
    els.push(roof);
    els.push(box(20, 12, 60, 18, "2"));
    els.push(box(20, 30, 60, 20, "1"));
    els.push(box(20, 50, 60, 12, "B", true));
  } else if (t === "2.5story") {
    els.push(roof);
    els.push(box(20, 4, 60, 12, "½"));
    els.push(box(20, 16, 60, 14, "2"));
    els.push(box(20, 30, 60, 20, "1"));
    els.push(box(20, 50, 60, 12, "B", true));
  } else if (t === "split") {
    els.push(<polyline key="r" points="6,32 50,12 94,32" stroke="#094427" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>);
    els.push(box(14, 32, 36, 18, "1"));
    els.push(box(50, 20, 36, 16, "2"));
    els.push(box(50, 36, 36, 14, "1"));
    els.push(box(14, 50, 36, 12, "B", true));
  } else if (t === "ranch") {
    els.push(roof);
    els.push(box(20, 30, 60, 24, "1"));
  }
  return (
    <svg viewBox="0 0 100 70" xmlns="http://www.w3.org/2000/svg">
      {els}
      <line x1="2" y1="62" x2="98" y2="62" stroke="#687f8f" strokeWidth="1" opacity="0.45"/>
    </svg>
  );
}

function FoundationDiagram(props) {
  var t = props.type;
  var labelStyle = { font: "600 8px var(--sans, system-ui)", fill: "#094427" };
  var muted = { font: "600 8px var(--sans, system-ui)", fill: "#687f8f" };
  function band(y, h, label, isBelow) {
    return (
      <g key={"band-" + y}>
        <rect x="14" y={y} width="72" height={h} rx="1.5"
          fill={isBelow ? "#f0f6f4" : "#fff"}
          stroke={isBelow ? "#dbefeb" : "#094427"}
          strokeDasharray={isBelow ? "2,2" : "0"}
          strokeWidth="1.6"/>
        <text x="50" y={y + h/2 + 3} textAnchor="middle" style={isBelow ? muted : labelStyle}>{label}</text>
      </g>
    );
  }
  var els = [];
  els.push(<line key="g" x1="2" y1="22" x2="98" y2="22" stroke="#687f8f" strokeWidth="1" opacity="0.45"/>);
  els.push(<text key="gl" x="6" y="20" style={muted}>G</text>);
  if (t === "slab") {
    els.push(band(22, 12, "S"));
  } else if (t === "slab-crawl") {
    els.push(band(22, 10, "S"));
    els.push(<g key="c"><rect x="50" y="32" width="36" height="14" fill="#f0f6f4" stroke="#dbefeb" strokeDasharray="2,2" strokeWidth="1.6" rx="1.5"/><text x="68" y="42" textAnchor="middle" style={muted}>C</text></g>);
  } else if (t === "full-crawl") {
    els.push(band(32, 18, "FC", true));
  } else if (t === "crawl-basement") {
    els.push(<g key="cb">
      <rect x="14" y="32" width="34" height="14" fill="#f0f6f4" stroke="#dbefeb" strokeDasharray="2,2" strokeWidth="1.6" rx="1.5"/>
      <text x="31" y="42" textAnchor="middle" style={muted}>C</text>
      <rect x="50" y="32" width="36" height="22" fill="#f0f6f4" stroke="#dbefeb" strokeDasharray="2,2" strokeWidth="1.6" rx="1.5"/>
      <text x="68" y="46" textAnchor="middle" style={muted}>B</text>
    </g>);
  } else if (t === "full-basement") {
    els.push(band(32, 26, "FB", true));
  }
  return <svg viewBox="0 0 100 70" xmlns="http://www.w3.org/2000/svg">{els}</svg>;
}

/* ==================================================================
   Scopify3 scope model (client-source/october-05):
     scopify-data-additions.js → D.trunks (7 homeowner-facing trunks →
     room chips → optional variants). The activity is the pricing key
     and is never shown to the homeowner.
     index.html → GOAL_TAGS (15 ids, pick 1–6). Same enum is each
     architect's "aspirations"; matching ranks by overlap.
   Room rates / default sf / room upgrades below are PLACEHOLDERS until
   wired to scopify-data.js — structure is real, numbers are not.
   ================================================================== */

var SCOPIFY_MULTIPLIERS = {
  finish: { "Bargain": 0.66, "Good": 1.0, "Superior": 1.33 },
  intensity: { "Full Gut / From Scratch": 1.0, "Good Update / Reconfigure": 0.66, "Replace / Refinish Only": 0.33 },
  foundation: { "Yes": 1.0, "No": 0.75 },
  renovationFactor: 0.4,
  floorImpliesFoundation: { "Basement": "Yes", "1st": "Yes", "2nd": "No", "3rd/attic": "No" }
};
var BUILT_IN_MULT = 1.15; // placeholder: built-in vs free-standing furnishings
var SPACE_FLOORS = ["Basement", "1st", "2nd", "3rd/attic"];
var UPGRADE_FLOORS = ["Basement", "1st", "2nd", "3rd/attic", "Roof", "Detached structure", "Multiple"];
var INTENSITY_OPTIONS = [
  { value: "Full Gut / From Scratch",   label: "Full gut",    hint: "Down to the studs" },
  { value: "Good Update / Reconfigure", label: "Reconfigure", hint: "Move walls, keep bones" },
  { value: "Replace / Refinish Only",   label: "Refinish",    hint: "Surfaces only" }
];
var FINISH_OPTIONS = [{ value: "Bargain", label: "Bargain" }, { value: "Good", label: "Good" }, { value: "Superior", label: "Superior" }];

/* ---------- Goals — verbatim from Scopify3 GOAL_TAGS ---------- */
var GOAL_TAGS = [
  { v: "old-charm-character",   l: "Old-house charm and character" },
  { v: "historic-preservation", l: "Meets my town’s historic preservation rules" },
  { v: "open-concept-living",   l: "Open-concept living areas" },
  { v: "ample-natural-light",   l: "Ample natural light" },
  { v: "built-ins-millwork",    l: "Built-ins and custom millwork" },
  { v: "interior-design",       l: "Help with finishes and interiors" },
  { v: "energy-efficiency",     l: "Energy efficiency" },
  { v: "mobility-access",       l: "Design that works with mobility challenges" },
  { v: "growing-family",        l: "Room for a growing family" },
  { v: "office-study",          l: "Dedicated office or study space" },
  { v: "indoor-outdoor",        l: "Strong indoor–outdoor connection" },
  { v: "gathering-spaces",      l: "Room to gather and entertain" },
  { v: "working-kitchen",       l: "A kitchen that fits cooks and company" },
  { v: "multigenerational",     l: "Space for parents or adult kids to live with us" },
  { v: "sense-of-place",        l: "Fits its setting and neighborhood" }
];
var GOAL_TAG_MAX = 6;
function goalLabel(v) { for (var i = 0; i < GOAL_TAGS.length; i++) if (GOAL_TAGS[i].v === v) return GOAL_TAGS[i].l; return v; }

/* ---------- Activity pricing (placeholder rates, $/sf) ---------- */
var ACTIVITY_RATES = {
  "HANGING OUT": { rate: 245, sf: 300 }, "EATING": { rate: 235, sf: 180 }, "PLAYING": { rate: 220, sf: 320 },
  "FOCUSING": { rate: 245, sf: 140 }, "CREATING": { rate: 250, sf: 200 },
  "SLEEPING": { rate: 240, sf: 180 }, "SELF-CARE": { rate: 230, sf: 160 },
  "BATHING": { rate: 520, sf: 70, wet: true }, "CLEANING": { rate: 380, sf: 60, wet: true }, "COOKING": { rate: 520, sf: 220, wet: true },
  "STORING": { rate: 260, sf: 50 }, "CELLARING": { rate: 300, sf: 60 }, "PARKING": { rate: 150, sf: 280 }, "MOVING": { rate: 210, sf: 70 }
};
var ROOM_SF = {
  "bedroom-primary": 280, "bedroom-nursery": 120, "bathroom-half": 35, "bathroom-primary": 140, "bathroom-guest-ensuite": 75,
  "laundry-closet": 25, "kitchenette": 90, "kitchen-outdoor": 120, "bar-wet": 40, "bar-dry": 30, "coffee-station": 20, "beverage-center": 20,
  "closet-reach-in": 20, "closet-walk-in": 70, "closet-coat": 12, "closet-linen": 10, "pantry-reach-in": 15, "pantry-walk-in": 50, "pantry-butler-s": 70,
  "mudroom": 90, "utility-mechanical-room": 80, "reading-nook": 50, "library": 220, "dinette": 110, "dining-room-formal": 220,
  "deck": 280, "patio": 300, "three-season-room": 240, "porch-open-roofed": 200, "porch-enclosed-roofed": 220,
  "carport-1-car-open-aired-roofed": 260, "porte-cochere-1-car-loading-space-1-side": 300,
  "foyer": 90, "stairs-interior": 60, "stoop-masonry": 30, "portico": 60, "stairs-exterior-basement": 50, "steps-to-deck": 30
};

/* ---------- Trunks — verbatim structure from D.trunks ---------- */
var HO = "HANGING OUT", SL = "SLEEPING", CK = "COOKING", MV = "MOVING";
var TRUNKS = [
  { id: "living", label: "Living", chips: [
    { label: "Family Room", act: HO, room: "family-room" },
    { label: "Living Room", act: HO, room: "living-room" },
    { label: "Den", act: HO, room: "den" },
    { label: "Dining", act: "EATING", variants: [{ label: "formal", room: "dining-room-formal" }, { label: "dinette", room: "dinette" }, { label: "eat-in / banquette", room: "dining-area-eat-in" }] },
    { label: "Rec Room", act: "PLAYING", room: "rec-room" },
    { label: "3-Season Room", act: HO, room: "three-season-room" },
    { label: "Porch", act: HO, variants: [{ label: "open", room: "porch-open-roofed" }, { label: "enclosed", room: "porch-enclosed-roofed" }] },
    { label: "Deck", act: HO, room: "deck" },
    { label: "Patio", act: HO, room: "patio" } ] },
  { id: "thinking", label: "Thinking", chips: [
    { label: "Office / Study", act: "FOCUSING", variants: [{ label: "office", room: "office" }, { label: "study", room: "study" }] },
    { label: "Reading Nook", act: "FOCUSING", room: "reading-nook" },
    { label: "Library", act: "FOCUSING", room: "library" },
    { label: "Studio", act: "CREATING", variants: [{ label: "general", room: "studio" }, { label: "art", room: "art-studio" }, { label: "music", room: "music-studio" }, { label: "photo", room: "photography-studio" }, { label: "recording", room: "recording-studio" }] } ] },
  { id: "sleeping", label: "Recharging", chips: [
    { label: "Bedroom", act: SL, variants: [{ label: "family", room: "bedroom-family" }, { label: "guest", room: "bedroom-guest" }, { label: "nursery", room: "bedroom-nursery" }, { label: "primary", room: "bedroom-primary" }] },
    { label: "Yoga / Meditation", act: "SELF-CARE", room: "yoga-space" },
    { label: "Home Gym", act: "SELF-CARE", room: "home-gym" } ] },
  { id: "bathing", label: "Bathing", chips: [
    { label: "Bathroom", act: "BATHING", variants: [{ label: "half", room: "bathroom-half" }, { label: "full", room: "bathroom-full" }, { label: "guest / ensuite", room: "bathroom-guest-ensuite" }, { label: "primary", room: "bathroom-primary" }] },
    { label: "Laundry", act: "CLEANING", variants: [{ label: "room", room: "laundry-room" }, { label: "closet", room: "laundry-closet" }] } ] },
  { id: "cooking", label: "Cooking", chips: [
    { label: "Kitchen", act: CK, room: "kitchen" },
    { label: "Kitchenette", act: CK, room: "kitchenette" },
    { label: "Outdoor Kitchen", act: CK, room: "kitchen-outdoor" },
    { label: "Bar", act: CK, variants: [{ label: "wet", room: "bar-wet" }, { label: "dry", room: "bar-dry" }, { label: "coffee station", room: "coffee-station" }, { label: "beverage center", room: "beverage-center" }] } ] },
  { id: "storing", label: "Storing / Utility", chips: [
    { label: "Closet", act: "STORING", variants: [{ label: "reach-in", room: "closet-reach-in" }, { label: "walk-in", room: "closet-walk-in" }, { label: "coat", room: "closet-coat" }, { label: "linen", room: "closet-linen" }] },
    { label: "Pantry", act: "STORING", variants: [{ label: "reach-in", room: "pantry-reach-in" }, { label: "walk-in", room: "pantry-walk-in" }, { label: "butler’s", room: "pantry-butler-s" }] },
    { label: "Mudroom", act: "STORING", room: "mudroom" },
    { label: "Wine Storage", act: "CELLARING", room: "wine-storage" },
    { label: "Car Parking", act: "PARKING", variants: [{ label: "garage, finished", room: "garage-1-car-enclosed-finished" }, { label: "garage, unfinished", room: "garage-1-car-enclosed-unfinished" }, { label: "carport", room: "carport-1-car-open-aired-roofed" }, { label: "porte coch\u00e8re", room: "porte-cochere-1-car-loading-space-1-side" }] },
    { label: "Utility / Mechanical", act: "STORING", room: "utility-mechanical-room" } ] },
  { id: "getting-around", label: "Getting Around", chips: [
    { label: "Foyer", act: MV, room: "foyer", row: "Inside" },
    { label: "Hall / Vestibule", act: MV, room: "hall-vestibule", row: "Inside" },
    { label: "Stairs (interior)", act: MV, room: "stairs-interior", row: "Inside" },
    { label: "Stoop", act: MV, room: "stoop-masonry", row: "Outside" },
    { label: "Portico", act: MV, room: "portico", row: "Outside" },
    { label: "Stairs to basement", act: MV, room: "stairs-exterior-basement", row: "Outside" },
    { label: "Steps to deck", act: MV, room: "steps-to-deck", row: "Outside" } ] }
];

/* Flat room index built from trunks: roomId → { label, act, trunk } */
var ROOM_INDEX = {};
TRUNKS.forEach(function(t){
  t.chips.forEach(function(c){
    if (c.variants) c.variants.forEach(function(v){ ROOM_INDEX[v.room] = { label: c.label + " · " + v.label, act: c.act, trunk: t.id }; });
    else ROOM_INDEX[c.room] = { label: c.label, act: c.act, trunk: t.id };
  });
});
function roomInfo(roomId) {
  var r = ROOM_INDEX[roomId]; if (!r) return null;
  var a = ACTIVITY_RATES[r.act] || { rate: 240, sf: 150 };
  return { id: roomId, label: r.label, act: r.act, trunk: r.trunk, rate: a.rate, sf: ROOM_SF[roomId] || a.sf, wet: !!a.wet };
}

/* ---------- Room-scoped upgrades (placeholder set; server: D.roomUpgrades) ---------- */
var ROOM_UPGRADES = [
  { id: "ru-windows",  name: "New windows",          each: 4800 },
  { id: "ru-skylight", name: "Skylight",             each: 3900 },
  { id: "ru-radiant",  name: "Radiant floor heat",   each: 3200 },
  { id: "ru-lighting", name: "Recessed lighting",    each: 2400 },
  { id: "ru-ceiling",  name: "Vaulted / raised ceiling", each: 7600 }
];
function roomUpgradeById(id) { for (var i = 0; i < ROOM_UPGRADES.length; i++) if (ROOM_UPGRADES[i].id === id) return ROOM_UPGRADES[i]; return null; }

/* ---------- Whole-house upgrades (D.houseUpgrades) ---------- */
var UPGRADES = [
  { id: "roof",        name: "Roof replacement",           unit: "per square", each: 950 },
  { id: "siding",      name: "Siding replacement",         unit: "per side",   each: 7400 },
  { id: "hvac",        name: "HVAC system",                unit: "per system", each: 14500 },
  { id: "electrical",  name: "Electrical service upgrade", unit: "per panel",  each: 5200 },
  { id: "wall-removal", name: "Structural wall removal",   unit: "per wall",   each: 8600 },
  { id: "ext-doors",   name: "Exterior door replacement",  unit: "per door",   each: 3100 },
  { id: "insulation",  name: "Insulation upgrade",         unit: "per floor",  each: 4700 },
  { id: "solar",       name: "Solar array",                unit: "per kW",     each: 3100 }
];
function upgradeById(id) { for (var i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === id) return UPGRADES[i]; return null; }

/* "Bedroom · primary 2" — counted per room within mode */
function labelSpaces(spaces) {
  var counters = {};
  return (spaces || []).map(function(s){
    var r = roomInfo(s.roomId); var base = r ? r.label : s.roomId;
    var key = s.mode + "::" + s.roomId;
    counters[key] = (counters[key] || 0) + 1;
    return { space: s, label: counters[key] > 1 ? base + " " + counters[key] : base };
  });
}

/* ---------- Matched practitioners (mock; server: match-architects) ---------- */
var ARCHITECTS = [
  { id: "a1", initials: "HA", name: "Hollow Architecture",     city: "Westport, CT",   aspirations: ["old-charm-character","built-ins-millwork","ample-natural-light","sense-of-place","historic-preservation"] },
  { id: "a2", initials: "MR", name: "Maren Reece Studio",      city: "Fairfield, CT",  aspirations: ["open-concept-living","working-kitchen","gathering-spaces","indoor-outdoor","growing-family"] },
  { id: "a3", initials: "BC", name: "Bell & Court Architects", city: "New Canaan, CT", aspirations: ["energy-efficiency","mobility-access","multigenerational","office-study","growing-family"] },
  { id: "a4", initials: "TW", name: "Thornwood Residential",   city: "Darien, CT",     aspirations: ["indoor-outdoor","ample-natural-light","sense-of-place","energy-efficiency"] }
];
var DESIGNERS = [
  { id: "d1", initials: "AL", name: "Ashby Lane Interiors",  city: "Westport, CT", aspirations: ["interior-design","built-ins-millwork","old-charm-character"] },
  { id: "d2", initials: "CF", name: "Cove & Field Design",   city: "Norwalk, CT",  aspirations: ["interior-design","gathering-spaces","working-kitchen"] },
  { id: "d3", initials: "NP", name: "Nora Pratt Interiors",  city: "Greenwich, CT", aspirations: ["interior-design","ample-natural-light","growing-family"] }
];
function rankByGoals(list, goals) {
  return list.map(function(a, i){
    var shared = a.aspirations.filter(function(g){ return goals.indexOf(g) >= 0; });
    return Object.assign({}, a, { shared: shared, order: i });
  }).sort(function(x, y){ return (y.shared.length - x.shared.length) || (x.order - y.order); }).slice(0, 3);
}

Object.assign(window, {
  SCOPIFY_MULTIPLIERS: SCOPIFY_MULTIPLIERS, BUILT_IN_MULT: BUILT_IN_MULT,
  SPACE_FLOORS: SPACE_FLOORS, UPGRADE_FLOORS: UPGRADE_FLOORS,
  INTENSITY_OPTIONS: INTENSITY_OPTIONS, FINISH_OPTIONS: FINISH_OPTIONS,
  GOAL_TAGS: GOAL_TAGS, GOAL_TAG_MAX: GOAL_TAG_MAX, goalLabel: goalLabel,
  TRUNKS: TRUNKS, roomInfo: roomInfo, ROOM_UPGRADES: ROOM_UPGRADES, roomUpgradeById: roomUpgradeById,
  UPGRADES: UPGRADES, upgradeById: upgradeById, labelSpaces: labelSpaces,
  ARCHITECTS: ARCHITECTS, DESIGNERS: DESIGNERS, rankByGoals: rankByGoals,
  HouseDiagram: HouseDiagram, FoundationDiagram: FoundationDiagram
});
