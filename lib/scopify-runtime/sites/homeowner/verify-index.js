// Scratch verification for index.html v2. Run beside copies of
// scopify-data.js and qpo-cost.js. NEVER commit into a repo — Netlify
// would try to bundle it as a function.
const fs = require('fs');
const SD = require('./scopify-data.js');
const QC = require('./qpo-cost.js');

const html = fs.readFileSync('./index.html', 'utf8');
let fails = 0, checks = 0;
function ok(cond, label, detail) {
  checks++;
  if (!cond) { fails++; console.log('  FAIL  ' + label + (detail ? '\n        ' + detail : '')); }
  else console.log('  ok    ' + label);
}
function section(t){ console.log('\n=== ' + t + ' ==='); }

// Pull an array literal of quoted strings out of the built file.
function arrLit(name) {
  // Tolerates a multi-line declaration with a `(QC && QC.X) ||` fallback:
  // the literal we want is the LAST bracketed list in the statement.
  const m = new RegExp('var ' + name + ' = ([\\s\\S]*?);').exec(html);
  if (!m) return null;
  const lists = m[1].match(/\[[^\]]*\]/g);
  if (!lists) return null;
  return JSON.parse(lists[lists.length - 1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
}

// Hygiene checks must not be fooled by a comment that NAMES the thing it
// forbids — this file documents its own prohibitions.
const code = html
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/<!--[\s\S]*?-->/g, '');
function labelKeys(name) {
  const m = new RegExp('var ' + name + ' = \\{([\\s\\S]*?)\\n\\};').exec(html);
  if (!m) return null;
  return [...m[1].matchAll(/'([^']+)'\s*:/g)].map(x => x[1]);
}

// ── 1. Activity tabs ─────────────────────────────────────────
section('Activity tabs');
const actKeys = labelKeys('ACTIVITY_LABEL');
ok(actKeys && actKeys.length === 14, '14 activity tabs declared', 'got ' + (actKeys || []).length);
const missing = (actKeys || []).filter(k => !SD.activities[k]);
ok(missing.length === 0, 'every tab key exists in the catalogue', 'missing: ' + missing.join(', '));
const uncovered = Object.keys(SD.activities).filter(k => !(actKeys || []).includes(k));
ok(uncovered.length === 0, 'no catalogue activity is unreachable', 'uncovered: ' + uncovered.join(', '));

// Labels must sort alphabetically as declared (tabs render in key order).
const labelMap = {};
const lm = /var ACTIVITY_LABEL = \{([\s\S]*?)\n\};/.exec(html)[1];
[...lm.matchAll(/'([^']+)'\s*:\s*'([^']+)'/g)].forEach(x => labelMap[x[1]] = x[2]);
const labels = (actKeys || []).map(k => labelMap[k]);
const sorted = [...labels].sort((a, b) => a.localeCompare(b));
ok(JSON.stringify(labels) === JSON.stringify(sorted),
   'tab labels are alphabetical', labels.join(' | '));

// ── 2. Floor enums ───────────────────────────────────────────
section('Floor enums');
const FLOORS = arrLit('FLOORS');
ok(JSON.stringify(FLOORS) === JSON.stringify(['Basement', '1st', '2nd', '3rd/attic']),
   'space floors are the 4-value set', JSON.stringify(FLOORS));
const fim = SD.multipliers.floorImpliesFoundation;
const unresolved = FLOORS.filter(f => !fim[f]);
ok(unresolved.length === 0, 'every space floor resolves a foundation multiplier',
   'unresolved: ' + unresolved.join(', '));

const UF = arrLit('UPGRADE_FLOORS');
ok(JSON.stringify(UF) === JSON.stringify(QC.UPGRADE_FLOORS),
   'upgrade floors match the server gate exactly',
   'html: ' + JSON.stringify(UF) + '\n        gate: ' + JSON.stringify(QC.UPGRADE_FLOORS));
const ufLabels = labelKeys('UPGRADE_FLOOR_LABEL');
const unlabelled = QC.UPGRADE_FLOORS.filter(f => !(ufLabels || []).includes(f));
ok(unlabelled.length === 0, 'every upgrade floor has a homeowner label',
   'unlabelled: ' + unlabelled.join(', '));

// ── 3. Finish / intensity enums ──────────────────────────────
section('Finish and extent enums');
const FIN = arrLit('FINISHES');
ok(FIN.every(f => SD.multipliers.finish[f] != null),
   'every finish resolves a multiplier', JSON.stringify(FIN));
const INT = arrLit('INTENSITIES');
ok(INT.every(f => SD.multipliers.intensity[f] != null),
   'every extent resolves a multiplier', JSON.stringify(INT));
ok(INT[0] === 'Full Gut / From Scratch',
   'default extent is the stack-bearing one (matches addSpace default)');

// ── 4. Starter baskets — the funnel-killer check ─────────────
// A freshly added room must ALWAYS price. If a starter basket names a
// feature that is not in its activity's catalogue at that tier,
// priceScope refuses the whole scope with a 422 at generate — after six
// steps of work.
section('Starter baskets resolve');
let basketBad = [];
let roomCount = 0;
Object.keys(SD.activities).forEach(act => {
  SD.activities[act].rooms.forEach(room => {
    roomCount++;
    (room.starterBasket || []).forEach(b => {
      const list = SD.activities[act].features[b.tier] || [];
      if (!list.some(f => f.id === b.id)) {
        basketBad.push(act + '::' + room.id + ' [' + b.tier + '] ' + b.id);
      }
    });
  });
});
ok(basketBad.length === 0,
   'all ' + roomCount + ' rooms open with a basket that resolves',
   basketBad.slice(0, 8).join('\n        '));

// ── 5. Prompt targets resolve ────────────────────────────────
section('Prompt (CTA) targets resolve');
let promptBad = [];
Object.keys(SD.prompts.map).forEach(key => {
  const [act, roomId] = key.split('::');
  SD.prompts.map[key].forEach(block => {
    (block.targets || []).forEach(t => {
      if (t.kind === 'room') {
        const a = SD.activities[t.activity];
        if (!a || !a.rooms.some(r => r.id === t.roomId)) {
          promptBad.push(key + ' -> room ' + t.activity + '::' + t.roomId);
        }
      } else {
        const list = (SD.activities[act]?.features[t.tier]) || [];
        if (!list.some(f => f.id === t.id)) {
          promptBad.push(key + ' -> feature [' + t.tier + '] ' + t.id);
        }
      }
    });
    (block.requires || []).forEach(r => {
      const list = (SD.activities[act]?.features[r.tier]) || [];
      if (!list.some(f => f.id === r.id)) {
        promptBad.push(key + ' -> requires [' + r.tier + '] ' + r.id);
      }
    });
  });
});
ok(promptBad.length === 0, 'every CTA target and requires-clause resolves',
   promptBad.slice(0, 8).join('\n        '));

// ── 6. End-to-end payload ────────────────────────────────────
// Build exactly what the calculator posts and run it through the same
// call generate-report makes.
section('End-to-end payload through priceScope');

function starter(act, roomId) {
  return SD.starterBasket(act, roomId).map(b => ({ tier: b.tier, id: b.id, qty: Number(b.qty) || 1 }));
}

const payload = {
  schemaVersion: 2,
  fullName: 'Test Homeowner',
  zipCode: '07110',
  cellPhone: '5551234567',
  numStories: '2 story', homeType: 'Detached house', foundationType: 'Full basement',
  bedrooms: '3', fullBathrooms: '2', halfBathrooms: '1',
  constructionType: 'Wood frame with vinyl siding',
  projectGoals: 'Open up the kitchen.',
  spaces: [
    { uid: 's1', activity: 'COOKING', roomId: 'kitchen', mode: 'renovation',
      floor: '1st', finish: 'Good', intensity: 'Full Gut / From Scratch',
      relocation: null, servesInstanceId: null, selections: starter('COOKING', 'kitchen') },
    { uid: 's2', activity: 'STORING', roomId: 'pantry-walk-in', mode: 'renovation',
      floor: '1st', finish: 'Good', intensity: 'Full Gut / From Scratch',
      relocation: null, servesInstanceId: 's1', selections: starter('STORING', 'pantry-walk-in') },
    { uid: 's3', activity: 'SLEEPING', roomId: 'bedroom-primary', mode: 'addition',
      floor: '2nd', finish: 'Superior', intensity: null,
      relocation: null, servesInstanceId: null, selections: starter('SLEEPING', 'bedroom-primary') },
    { uid: 's4', activity: 'CLEANING', roomId: 'laundry-closet', mode: 'renovation',
      floor: '2nd', finish: 'Good', intensity: 'Full Gut / From Scratch',
      relocation: null, servesInstanceId: null, selections: starter('CLEANING', 'laundry-closet') }
  ],
  upgrades: [
    { id: 'window-new-construction-typical-unit-size-36x60-inches-vinyl', qty: 6, floor: '1st' },
    { id: 'roofing-replace-existing-per-100-square-feet', qty: 18, floor: 'Roof' },
    { id: 'door-garage-9-feet-wide-purchase-install', qty: 1, floor: 'Detached structure' }
  ]
};

const dollarKeys = ['lineItems', 'totalProjectCost', 'renovationCosts', 'additionCosts', 'upgradeCosts'];
ok(dollarKeys.every(k => !(k in payload)),
   'payload carries no dollar figure of any kind');

const res = QC.priceScope({
  spaces: payload.spaces, upgrades: payload.upgrades, cci: 0.88, data: SD
});
ok(!res.error, 'priceScope accepts the payload',
   res.error ? res.error.status + ' ' + res.error.message : '');

if (!res.error) {
  ok(res.groups.renovations.length === 3, 'three renovation line items',
     'got ' + res.groups.renovations.length);
  ok(res.groups.additions.length === 1, 'one addition line item');
  ok(res.groups.upgrades.length === 3, 'three upgrade line items');

  // The laundry closet must carry a stack: washing machines were added to
  // faucetFixtureIds on 9 Aug. This is the regression that reprices every
  // full-gut laundry.
  const laundry = res.groups.renovations.find(i => /Laundry/i.test(i.label));
  ok(laundry && laundry.details.includes('Plumbing stack'),
     'full-gut laundry closet carries the plumbing stack',
     laundry ? JSON.stringify(laundry.details) : 'no laundry item');

  const kitchen = res.groups.renovations.find(i => i.label === 'Kitchen');
  ok(kitchen && kitchen.details.includes('Plumbing stack'),
     'full-gut kitchen carries the plumbing stack');

  ok(res.groups.upgrades.every(u => /^u\d+$/.test(u.uid)),
     'upgrade uids are entry-scoped (u1, u2 …)');
  console.log('        [info] low end ' + res.totals.directCostsTotal.toLocaleString() +
              ' · grand ' + res.totals.grandTotal.toLocaleString() + ' at cci 0.88');
}

// ── 7. cci guard is intact ───────────────────────────────────
section('cci guard');
[undefined, null, 0, -1, NaN, ''].forEach(bad => {
  const r = QC.priceScope({ spaces: payload.spaces, upgrades: [], cci: bad, data: SD });
  ok(!!r.error && r.error.status === 422, 'refuses cci = ' + JSON.stringify(bad));
});
const rOne = QC.priceScope({ spaces: payload.spaces, upgrades: [], cci: 1.0, data: SD });
ok(!rOne.error, 'prices normally at cci 1.0 (Montclair NJ is a real 1.0)');

// ── 8. index.html hygiene ────────────────────────────────────
section('index.html hygiene');
// The calculator must never touch a cci. It has none to fall back FROM,
// which is what makes a `|| 1` structurally impossible here rather than
// merely absent. (`Number(qty) || 1` is a quantity default and unrelated.)
ok(!/\bcci\b/.test(code), 'the calculator never references a cci at all');
ok(!/getZipMultiplier|neighborhoodFactor/.test(code),
   'no neighborhood factor is computed client-side');
ok(!/localStorage|sessionStorage|indexedDB/.test(code),
   'no browser storage: HubSpot is the store');
ok(/scopify-data\.js\?v=/.test(html) && /qpo-cost\.js\?v=/.test(html),
   'both script tags are cache-busted');
const ver = /scopify-data\.js\?v=([^"]+)/.exec(html)[1];
ok(ver === SD.version, 'cache-bust string matches the catalogue version',
   'html: ' + ver + ' · data: ' + SD.version);
ok(!/qpo_low_end_cost|totalProjectCost|money\(/.test(code),
   'no pricing surface anywhere in the calculator');
ok(/hasFaucetFixture/.test(code) && !/roomCost\(/.test(code),
   'never calls roomCost directly');


// ── 9. v1 fidelity (added 10 Aug) ────────────────────────────
section('v1 fidelity');
const v1 = fs.readFileSync('./v1-index.html', 'utf8');

// Nine floor cards, five foundation cards — the counts I originally invented.
const v1Floor = [...v1.matchAll(/selectFloorType\(this,'([^']*)','([^']*)'\)/g)]
  .map(m => ({ stories: m[1], key: m[2] }));
const v1Found = [...v1.matchAll(/selectFoundationType\(this,'([^']*)'\)/g)].map(m => m[1]);
ok(v1Floor.length === 9, 'v1 has 9 floor configurations', 'got ' + v1Floor.length);
ok(v1Found.length === 5, 'v1 has 5 foundation types', 'got ' + v1Found.length);

const mineFloor = [...html.matchAll(/\{ key:'([^']*)', stories:'([^']*)'/g)]
  .map(m => ({ key: m[1], stories: m[2] }));
ok(mineFloor.length === 9, 'all 9 floor cards carried over', 'got ' + mineFloor.length);
const floorMismatch = v1Floor.filter(v =>
  !mineFloor.some(m => m.key === v.key && m.stories === v.stories));
ok(floorMismatch.length === 0,
   'every floor card key AND numStories value matches v1 exactly',
   floorMismatch.map(x => x.key + '/' + x.stories).join(', '));

const mineFound = [...html.matchAll(/\{ key:'(slab|slabCrawl|crawlspace|partialCombo|fullBasement)'/g)]
  .map(m => m[1]);
ok(v1Found.every(f => mineFound.includes(f)),
   'every foundation key matches v1 exactly', 'mine: ' + mineFound.join(', '));

// The diagrams themselves, not just the keys.
ok(/hd-f hg/.test(html) && /stroke-dasharray/.test(html),
   'house diagrams carried over (CSS box stacks and SVG)');
ok(/G = Grade\/Ground/.test(html) && /FB = Full Basement/.test(html),
   'both diagram keys carried over');

// constructionType must store v1's KEYS so an existing record round-trips.
const v1Ct = [...v1.matchAll(/<option value="(vinyl|composite|brickStone|mixed)">/g)].map(m => m[1]);
ok(v1Ct.length === 4, 'v1 has 4 construction types');
ok(v1Ct.every(k => new RegExp("v: '" + k + "'").test(html)),
   'construction type values are v1 keys, not prose');

// Email and cell are collected in the modal, never as a step-1 field.
ok(!/id="email"|id="cellPhone"/.test(html),
   'no email or cellPhone form field exists');
ok(/creds-email/.test(html) && /creds-cell/.test(html),
   'credentials are collected in the modal');
ok(/stay connected to your QPO/.test(html),
   'modal keeps v1\u2019s copy');

// The validators, ported not paraphrased.
ok(/IRS_ZIPS/.test(html) && /VALID_ZIP_PREFIX_RANGES/.test(html),
   'v1 ZIP validator ported (territories, APO/FPO and IRS ZIPs rejected)');
ok(/US_AREA_CODES/.test(html), 'v1 area-code validator ported');
ok(!/\/\^\\d\{5\}\$\/\.test\(f\.zipCode/.test(code),
   'step 1 uses isValidUsZip, not a bare 5-digit test');

// homeType is the SHAPE, not a dwelling type. Scopify is single-family only.
ok(!/Condo|Townhouse|Semi-detached/.test(html),
   'no dwelling-type question — Scopify is single-family only');
ok(/data-floorcard/.test(html) && /data-stories/.test(html),
   'one floor card writes BOTH numStories and homeType');

// Ruling, 10 Aug: part 1 does NOT gate the per-space floor dropdown.
ok(!/allowedFloors|floorsFor/.test(code),
   'no floor gating — what the house is today does not limit where work goes');


// ── 10. window.confirm is gone for good ──────────────────────
section('no blocking browser dialogs');
ok(!/window\.confirm|\bconfirm\(/.test(code),
   'no confirm() anywhere \u2014 it is blocked in sandboxed frames and returns false',
   (code.match(/.*confirm\(.*/g) || []).slice(0, 3).join('\n        '));
ok(!/window\.alert|\balert\(/.test(code), 'no alert() either');
ok(/S\.ask/.test(code) && /askHtml/.test(code), 'confirmations are in-app');
ok(/data-reloc/.test(code) && !/data-rel"/.test(code),
   'relocation is the radio group, not the old checkbox pair');
ok(/Entirely within the existing house/.test(html),
   'the default relocation state is stated, not implied by an empty box');
ok(/\.sc\.relocated \.sc-body\{opacity/.test(html),
   'a relocated room is dimmed');
ok(!/\.sc\.relocated[^}]*display:none/.test(html),
   'a relocated room is never hidden \u2014 it stays editable and reversible');

// ── 11. Relocation semantics ─────────────────────────────────
section('relocation semantics');
ok(!/Scope it here and don/.test(html),
   'the reversed option-3 copy is gone for good');
ok(/data-moveadd/.test(code) && /data-expand/.test(code),
   'both relocation options offer a route into Additions');
ok(/sp\.mode = 'addition'/.test(code) && !/addSpace\(sp\.activity, sp\.roomId, 'addition', sp\.uid\)/.test(code),
   'option 3 CONVERTS the space rather than copying it');
ok(/function expansionFor/.test(code),
   'option 2 guards against creating the same expansion twice');
ok(/sp\.mode === 'renovation' && sp\.relocation === 'into-addition' \? ' relocated'/.test(code),
   'only an unmoved renovation is dimmed');
ok(/still on the renovations step/.test(html),
   'review flags a room marked for the move that never moved');
ok(!/expandsInstanceId/.test(code),
   'no new schema field invented \u2014 only the server defines those');

// ── 12. Branding + copy (10 Aug) ─────────────────────────────
section('branding and copy');
ok(/data:image\/png;base64,/.test(html), 'the Scopify mark is inlined \u2014 no image to deploy or miss');
ok(!/\u25C8/.test(html), 'the placeholder diamond glyph is gone');
const tmCount = (html.match(/Scopify' \+ TM/g) || []).length;
ok(tmCount >= 3, 'the trademark symbol renders in every header', 'found ' + tmCount);
ok(/var TM = '\\u00AE'/.test(html), 'TM is one constant \u2014 \u00AE to \u2122 is a one-line swap');

ok(/'Renovations' : 'Additions'/.test(html), 'the scope steps are headed Renovations / Additions');
ok(/<h1>Upgrades<\/h1>/.test(html), 'the upgrades step is headed Upgrades');

const chips = /var GOAL_CHIPS = \[([\s\S]*?)\];/.exec(html)[1];
const WANT = ['Kitchen','Family Room','Primary Suite','More Bedrooms','Full Bathroom',
  'Powder Room','Mudroom','Office','More Storage','Hodge-Podge Updates'];
const missingChips = WANT.filter(c => chips.indexOf("'" + c + "'") === -1);
ok(missingChips.length === 0, 'all ' + WANT.length + ' prompt taps present',
   'missing: ' + missingChips.join(', '));
ok((chips.match(/'/g) || []).length / 2 === WANT.length,
   'no stray prompt taps beyond the ten');
ok(/tell us which new spaces your project aims to achieve/.test(html),
   'goals label asks which spaces the project aims to achieve');

ok(!/everything you\\u2019ve.*chosen goes with it/.test(html),
   'the redundant "goes with it" clause is gone \u2014 the dimming says it');
ok(/class="go back"/.test(html) && !/class="back"/.test(html),
   'Back is a pill, matching Continue');
ok(/BACK_LABEL/.test(html) && /Back to ' \+/.test(html),
   'every Back names where it goes');
ok(/share either with anybody/.test(html), 'privacy line reads as instructed');

// Names are NOT force-capitalised anywhere.
ok(!/text-transform:\s*capitalize/.test(html) && !/toUpperCase\(\)/.test(code),
   'no forced capitalisation on names \u2014 the browser does that, not us');

// The expansion note is scoped to the one case it describes.
section('expansion note scope');
ok(/expansion of a room being renovated/.test(html), 'expansion note uses the agreed wording');
ok(!/This is the new floor area only/.test(html),
   'the old generic wording is gone \u2014 it was true of every addition');
ok(/sp\.mode === 'addition' && sp\.relocation === 'partly-into-addition'/.test(code),
   'the note renders only on an addition flagged as an expansion');

console.log('\n' + (fails ? 'FAILED ' + fails + ' of ' + checks : 'ALL ' + checks + ' CHECKS PASSED'));
process.exit(fails ? 1 : 0);
