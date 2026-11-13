// ══════════════════════════════════════════════════════════════
// GET-HERO.MJS — Hero carousel feed for the landing page
// ══════════════════════════════════════════════════════════════
// Netlify FUNCTIONS v2 (export default), not v1 (exports.handler).
// .mjs, NOT .js — package.json has no "type" field, so a bare .js is
// parsed as CommonJS and `export default` throws at load.
//
// ── STATE ROSTER, NOT ZIP MATCHING ────────────────────────────
// This returns every Scopify architect in the visitor's STATE. It does
// NOT match her ZIP against their service areas, and must not start.
//
// The reason is the input, not the ambition. Netlify resolves location
// from IP at the edge, and IP geolocation is reliable at state level and
// unreliable at ZIP level — a Montclair (07) visitor has been observed
// resolving to an 08 postal code. ZIP-precision filtering on top of an
// imprecise signal produces confidently wrong results, and the failure is
// invisible: the page just quietly shows the wrong firms, or none.
// State is the resolution the signal actually supports.
//
// ── AN ARCHITECT APPEARS IN EVERY STATE THEY SERVE ────────────
// Not just the state of their business address. The states are DERIVED
// from scopify_service_prefixes — the coverage the architect already
// maintains — rather than stored in a second property that could
// disagree with it. Schlender is filed NC and covers 293, which is
// Spartanburg/Greenville in South Carolina; she belongs in both reels.
//
// Her own `state` is UNIONED in as a floor, so an architect whose
// prefixes fail to resolve still appears at home rather than vanishing.
// The failure mode must be "as before", never "gone".
//
// ── NO NATIONAL FILL ──────────────────────────────────────────
// Markets are built one at a time. No state coverage, no slides: the page
// falls back to the static /hero.jpg, silently. Do NOT reintroduce a
// national fill — the QPO flow already handles the uncovered case, and the
// landing page should not advertise a coverage gap before she has even run
// the calculator.
//
// ── WHAT THE CAPTION CAN AND CANNOT CLAIM ─────────────────────
// The caption names the firm and state. That is a ROSTER claim — "this
// firm is on Scopify in your state" — and it is true by construction.
// It is NOT a match promise: a Cherry Hill visitor may see a North Jersey
// firm here and not be offered them at QPO match. That is fine for a
// shopfront. Do not add copy that implies otherwise.
//
// ── WHY NO IP HANDLING ────────────────────────────────────────
// Netlify resolves location at the edge and hands it over on
// context.geo. We never see, log, or forward an IP. Do not add a
// third-party GeoIP lookup.
//
// ── THE MARKET TALLY (2 Nov 2026) ─────────────────────────────
// Alongside the reel, a market page gets one number: the construction
// cost of every outline generated in that market whose homeowner has NOT
// signed with an architect. Active consultations stay in; the moment a
// homeowner signs, every outline they ever generated comes out (later
// ones are cost audits, not new projects). All-time — it never resets in
// January. Rendered on the page as "Scopify has stopped {N} {Market}
// homeowners from sinking $X into renovations they couldn't afford."
//
// For a declared market (?state= on the URL) and, since 2 Nov 2026, for a
// geo-resolved one-state market on the bare "/" — the page already names
// that market from geo. Never for a geo "CA": two markets, one state.
//
// A market's homeowner is placed by the outline's own ZIP — declared by
// her, not resolved from an IP — so the same prefix window the reel uses
// applies without the objection in the header above.
//
// Thresholds live here, not on the page: the line shows at 10 homeowners
// OR $1M, and the count is printed only from 10 up ("stopped Denver
// homeowners…"). Below both, `tally` is null and the page says nothing.
//
// ── WHY NO architect-directory.js ─────────────────────────────
// An earlier draft imported it to count architects per state. Nothing
// renders that count now, and the file carries 523 email addresses.
// Not imported here, and it should stay that way.
// ══════════════════════════════════════════════════════════════

const HUBSPOT_TOKEN =
  process.env.HUBSPOT_ACCESS_TOKEN || process.env.HUBSPOT_TOKEN;

// Pool changes only when an architect edits their profile. Module scope
// survives between invocations on a warm Lambda; a cold start refetches.
// Ten minutes is short enough that a new hero image appears the same
// session it is saved.
const POOL_TTL_MS = 10 * 60 * 1000;
let poolCache = { at: 0, rows: [] };

// 12, up from 8 (Oct 2026): the DC metro reel is 12 firms, and the landing
// page's architect crawl shows every slide this returns.
const MAX_SLIDES = 12;

// ── ZIP prefix → state ────────────────────────────────────────
// Inclusive ranges over 3-digit SCF prefixes. This is REFERENCE DATA,
// not logic: USPS adds and moves ranges, so it can go stale at the
// margins. Treat it like scopify-data.js — if it is ever copied into a
// second file, it joins the mirror list.
//
// Reading it: the blocks are NOT tidy. Several states are interrupted by
// islands that are correct and must not be "cleaned up":
//   201 is VA sitting inside the DC block (Dulles)
//   398-399 is GA sitting after MS
//   569 is DC sitting in the gap between MN and SD
//   885 is TX (El Paso) sitting inside the NM block
// Ordering is ascending and non-overlapping; the lookup relies on it.
const PREFIX_RANGES = [
  [  5,  5,'NY'],[  6,  9,'PR'],[ 10, 27,'MA'],[ 28, 29,'RI'],[ 30, 38,'NH'],
  [ 39, 49,'ME'],[ 50, 59,'VT'],[ 60, 69,'CT'],[ 70, 89,'NJ'],[ 90, 99,'AE'],
  [100,149,'NY'],[150,196,'PA'],[197,199,'DE'],[200,200,'DC'],[201,201,'VA'],
  [202,205,'DC'],[206,219,'MD'],[220,246,'VA'],[247,268,'WV'],[270,289,'NC'],
  [290,299,'SC'],[300,319,'GA'],[320,339,'FL'],[340,340,'AA'],[341,342,'FL'],
  [344,344,'FL'],[346,347,'FL'],[349,349,'FL'],[350,369,'AL'],[370,385,'TN'],
  [386,397,'MS'],[398,399,'GA'],[400,427,'KY'],[430,459,'OH'],[460,479,'IN'],
  [480,499,'MI'],[500,528,'IA'],[530,549,'WI'],[550,567,'MN'],[569,569,'DC'],
  [570,577,'SD'],[580,588,'ND'],[590,599,'MT'],[600,629,'IL'],[630,658,'MO'],
  [660,679,'KS'],[680,693,'NE'],[700,714,'LA'],[716,729,'AR'],[730,749,'OK'],
  [750,799,'TX'],[800,816,'CO'],[820,831,'WY'],[832,838,'ID'],[840,847,'UT'],
  [850,860,'AZ'],[863,865,'AZ'],[870,884,'NM'],[885,885,'TX'],[889,898,'NV'],
  [900,961,'CA'],[962,966,'AP'],[967,968,'HI'],[969,969,'GU'],[970,979,'OR'],
  [980,994,'WA'],[995,999,'AK'],
];

// Individual 5-digit ZIPs whose delivery office sits in one state while the
// addresses sit in another — the herniation the ranges cannot express.
// Only consulted for an exact 5-digit entry, so it never overrides a prefix.
const ZIP_EXCEPTIONS = {
  '06390':'NY',   // Fishers Island NY, served out of Connecticut
  '73949':'TX',   // Texhoma TX, served out of Oklahoma
  '97635':'OR',   // New Pine Creek, straddles the OR/CA line
  '89439':'NV',   // Verdi NV, served across the California line
};

function stateForPrefix(p3) {
  const n = parseInt(p3, 10);
  if (!Number.isFinite(n)) return null;
  for (const [a, b, st] of PREFIX_RANGES) if (n >= a && n <= b) return st;
  return null;
}

// One architect's claimed service area → the states it touches.
// Handles all three formats in HubSpot today: 3-digit prefixes ("287, 293"),
// 5-digit lists ("94611,94618"), and wildcards ("08*", "513*").
function statesForArea(areaStr) {
  const out = new Set();
  for (const raw of String(areaStr || '').split(',')) {
    const pat = raw.trim();
    if (!pat) continue;

    if (pat.endsWith('*')) {
      const stem = pat.slice(0, -1).replace(/\D/g, '');
      if (!stem) continue;
      if (stem.length >= 3) {
        const st = stateForPrefix(stem.slice(0, 3));
        if (st) out.add(st);
      } else {
        // A 2-digit wildcard spans ten prefixes: 08* is 080-089. Walk them
        // rather than assume they share a state — most do, but the table
        // above is full of blocks that do not align to a round ten.
        const span = Math.pow(10, 3 - stem.length);
        for (let i = 0; i < span; i++) {
          const st = stateForPrefix(stem + String(i).padStart(3 - stem.length, '0'));
          if (st) out.add(st);
        }
      }
      continue;
    }

    const digits = pat.replace(/\D/g, '');
    if (digits.length === 5 && ZIP_EXCEPTIONS[digits]) { out.add(ZIP_EXCEPTIONS[digits]); continue; }
    if (digits.length < 3) continue;
    const st = stateForPrefix(digits.slice(0, 3));
    if (st) out.add(st);
  }
  return out;
}

// The 3-digit prefixes one architect's claimed area touches, as numbers.
// Same three formats statesForArea handles: "287, 293", "94611,94618",
// "08*". Used to narrow a state to a market — California is two markets,
// not one, and a Bay Area firm does not belong in a Los Angeles reel.
function prefixesForArea(areaStr) {
  const out = new Set();
  for (const raw of String(areaStr || '').split(',')) {
    const pat = raw.trim();
    if (!pat) continue;

    if (pat.endsWith('*')) {
      const stem = pat.slice(0, -1).replace(/\D/g, '');
      if (!stem) continue;
      if (stem.length >= 3) { out.add(parseInt(stem.slice(0, 3), 10)); continue; }
      const span = Math.pow(10, 3 - stem.length);
      for (let i = 0; i < span; i++) {
        out.add(parseInt(stem + String(i).padStart(3 - stem.length, '0'), 10));
      }
      continue;
    }

    const digits = pat.replace(/\D/g, '');
    if (digits.length < 3) continue;
    out.add(parseInt(digits.slice(0, 3), 10));
  }
  return [...out];
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// HAS_PROPERTY, not NEQ '': a sparse property evaluated with NEQ skips
// every record where the property was never set at all.
async function loadPool() {
  const now = Date.now();
  if (poolCache.rows.length && now - poolCache.at < POOL_TTL_MS) {
    return poolCache.rows;
  }

  // PAGED (19 Oct 2026). HubSpot search returns at most 200 per call, and
  // this used to ask for one page of 100 and stop. When the 101st architect
  // got a hero image, everyone past 100 vanished from every reel, silently.
  // Walk paging.next.after until it runs out. PAGE_CAP is a runaway guard
  // only: 25 pages of 200 is 5,000 architects.
  const PAGE_SIZE = 200;
  const PAGE_CAP = 25;
  const results = [];
  let after;
  for (let page = 0; page < PAGE_CAP; page++) {
    const res = await fetch(
      'https://api.hubapi.com/crm/v3/objects/contacts/search',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${HUBSPOT_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          // Roster = every architect with a hero image who can be matched.
          // NOT scopify_beta_tester: that flag is the founding-cohort billing
          // distinction (billing-status.js) and nothing else. It gated this
          // reel only because, before Sep 2026, beta testers were the only
          // architects who had hero images. Paused and cancelled are
          // evaluated in JS below — both are sparse, and a HubSpot-side NEQ
          // skips every record where the property was never set.
          filterGroups: [{
            filters: [
              { propertyName: 'scopify_hero_image', operator: 'HAS_PROPERTY' },
            ],
          }],
          properties: [
            'firstname', 'lastname', 'company', 'city', 'state',
            'scopify_hero_image', 'scopify_service_prefixes',
            'scopify_service_zips', 'scopify_paused', 'scopify_account_status',
          ],
          // A stable order keeps the pages from shifting under the cursor.
          sorts: [{ propertyName: 'hs_object_id', direction: 'ASCENDING' }],
          limit: PAGE_SIZE,
          ...(after ? { after } : {}),
        }),
      }
    );

    if (!res.ok) {
      console.error('get-hero: HubSpot search failed', res.status, await res.text());
      return poolCache.rows;   // stale beats empty — and beats a partial pool
    }

    const data = await res.json();
    results.push(...(data.results || []));
    after = data.paging && data.paging.next && data.paging.next.after;
    if (!after) break;
  }

  const rows = results
    .map(c => {
      const p = c.properties || {};
      const url = (p.scopify_hero_image || '').trim();
      if (!url) return null;

      // Paused is NOT a reason to hide. The header above says why: this
      // reel is a roster claim, not a match promise, and a paused
      // architect is still on the roster. Pause governs matching only
      // (match-architects.js). Only a closed account leaves the reel.
      // cancel-account.js blanks the hero image, so this should never
      // fire — but a manual status change in HubSpot must not leave a
      // closed account advertised on the landing page.
      if (p.scopify_account_status === 'cancelled') return null;

      // Profile UI writes scopify_service_prefixes; legacy beta seed
      // lives in scopify_service_zips. Prefer prefixes, fall back.
      // An EMPTY area no longer hides the slide (21 Sep 2026): the hero is
      // a roster claim for the market, independent of matching. With no
      // prefixes, the architect shows in their home state (`state` below).
      const area = (p.scopify_service_prefixes || p.scopify_service_zips || '').trim();

      const name = [p.firstname, p.lastname].filter(Boolean).join(' ').trim();
      const homeState = (p.state || '').trim().toUpperCase();

      // Derived from the area, UNIONED with the business address. The union
      // is the safety net: a prefix format this parser does not recognise
      // costs the architect their extra states, never their home one.
      const states = statesForArea(area);
      if (homeState) states.add(homeState);
      if (!states.size) return null;   // nowhere to show them

      return {
        name,
        firm: (p.company || '').trim(),
        city: (p.city || '').trim(),
        state: homeState,
        states: [...states],
        prefixes: prefixesForArea(area),
        heroUrl: url,
        area,
      };
    })
    .filter(Boolean);

  if (rows.length) poolCache = { at: now, rows };
  return rows;
}


// ── Market tally ──────────────────────────────────────────────
const TALLY_TTL_MS = 10 * 60 * 1000;
let tallyCache = { at: 0, rows: null };

const TALLY_MIN_HOMEOWNERS = 10;   // OR …
const TALLY_MIN_TOTAL = 1000000;   // … either one shows the line
const TALLY_COUNT_FROM = 10;       // the count is printed from here up

// TEMPORARY (2 Nov 2026): these test and architect runs sit on contacts
// typed homeowner today, so the homeowner rule above cannot see them. Mike
// is deleting those contacts; once they are gone this list is dead weight
// and can be removed. Test runs, by homeowner email: Britt's walk-throughs, John Conroy's
// "John Smith" outlines, and Mike's own test runs (2 Nov 2026).
//
// NOT every mikesweebe+ address. Mike keys real clients' outlines under
// his own plus-aliases (mikesweebe+Mang1, +Orchard51, +chestnut618,
// +Yu824, +teresi100626 …) and those are real homeowners who count.
// Only his named test runs are listed; a future test run should use a
// mikesweebe+test… alias so the pattern below catches it.
const TEST_EMAILS = [
  /^brittbhavnani[+@]/i,
  /^brittany490[+@]/i,
  /^brittany-northridge@/i,
  /^britt-/i,
  /^mikesweebe\+sept25@/i,
  /^mikesweebe\+test/i,
  // Architects pricing their own work, not homeowners (2 Nov 2026):
  // Lauren Shadid ran price audits and her own house through Scopify.
  /^lauren@theshadids\.com$/i,
  // Signed clients Scopify has no record of signing (2 Nov 2026): Taylor
  // Teresi signed with Sweebe Architecture directly, so there is no
  // converted consultation deal for the tally to find. Comes out of this
  // list once the OS records a signing for an architect-adapted outline.
  /^mikesweebe\+teresi100626@/i,
  /@scopifyapp\.com$/i,
  /@sweebearchitecture\.com$/i,
  /^jconroy@gi3\.com$/i,
];
const isTestEmail = (e) => TEST_EMAILS.some(rx => rx.test(e));

async function searchAllDeals(filters, properties) {
  const out = [];
  let after;
  for (let page = 0; page < 25; page++) {
    const res = await fetch('https://api.hubapi.com/crm/v3/objects/deals/search', {
      method: 'POST',
      headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filterGroups: [{ filters }],
        properties,
        sorts: [{ propertyName: 'hs_object_id', direction: 'ASCENDING' }],
        limit: 200,
        ...(after ? { after } : {}),
      }),
    });
    if (!res.ok) throw new Error('deal search ' + res.status + ' ' + (await res.text()));
    const data = await res.json();
    out.push(...(data.results || []));
    after = data.paging && data.paging.next && data.paging.next.after;
    if (!after) break;
  }
  return out;
}

// Every email whose HubSpot contact is typed homeowner (2 Nov 2026). Only
// a homeowner's outline counts toward the tally: an outline on an
// architect's contact, on any other type, or on no contact at all (a test
// contact deleted from HubSpot while its deal stays) is not a homeowner
// deciding about their own house.
async function loadHomeownerEmails() {
  const out = new Set();
  let after;
  for (let page = 0; page < 25; page++) {
    const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts/search', {
      method: 'POST',
      headers: { Authorization: `Bearer ${HUBSPOT_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: 'scopify_contact_type', operator: 'EQ', value: 'homeowner' }] }],
        properties: ['email'],
        sorts: [{ propertyName: 'hs_object_id', direction: 'ASCENDING' }],
        limit: 200,
        ...(after ? { after } : {}),
      }),
    });
    if (!res.ok) throw new Error('contact search ' + res.status + ' ' + (await res.text()));
    const data = await res.json();
    for (const c of (data.results || [])) {
      const e = String((c.properties && c.properties.email) || '').trim().toLowerCase();
      if (e) out.add(e);
    }
    after = data.paging && data.paging.next && data.paging.next.after;
    if (!after) break;
  }
  return out;
}

// Every original outline (no qpo_source_deal_id) whose homeowner has not
// signed, as { email, zip, p3, cost }. Signed = any deal, clone or source,
// at qpo_status 'converted'; the clone points back at its source, and the
// source names the homeowner.
async function loadTallyRows() {
  const now = Date.now();
  if (tallyCache.rows && now - tallyCache.at < TALLY_TTL_MS) return tallyCache.rows;

  const homeowners = await loadHomeownerEmails();
  const deals = await searchAllDeals(
    [{ propertyName: 'qpo_status', operator: 'HAS_PROPERTY' }],
    ['dealname', 'qpo_status', 'qpo_source_deal_id', 'qpo_total_cost',
     'qpo_homeowner_zip', 'qpo_homeowner_email']
  );

  const byId = new Map(deals.map(d => [String(d.id), d.properties || {}]));
  const emailOf = (p) => String(p.qpo_homeowner_email || '').trim().toLowerCase();
  // A homeowner is also known by name + ZIP. A signed client's cost audits
  // are keyed under a different email (Mike enters them under his own
  // aliases), so email alone would count them as new outlines: Bryan
  // Cantrell's two audits are cbryancan@ → mikesweebe+cantrell618@ and
  // +Cantrell818@, all "Bryan Cantrell — 07044 QPO".
  const nameKeyOf = (d, p) => {
    const nm = String((d && d.properties && d.properties.dealname) || '')
      .split(/\s+[\u2014-]\s+/)[0].trim().toLowerCase();
    const zip = String(p.qpo_homeowner_zip || '').replace(/\D/g, '').slice(0, 5);
    return nm && zip ? nm + '|' + zip : '';
  };
  const byIdDeal = new Map(deals.map(d => [String(d.id), d]));

  const signed = new Set();
  for (const d of deals) {
    const p = d.properties || {};
    if (p.qpo_status !== 'converted') continue;
    const srcDeal = byIdDeal.get(String(p.qpo_source_deal_id || ''));
    const src = (srcDeal && srcDeal.properties) || {};
    const e = emailOf(p) || emailOf(src);
    if (e) signed.add(e);
    const k = srcDeal ? nameKeyOf(srcDeal, src) : '';
    if (k) signed.add(k);
  }

  const rows = [];
  for (const d of deals) {
    const p = d.properties || {};
    if (p.qpo_source_deal_id) continue;              // a copy, not an outline
    const email = emailOf(p);
    const key = nameKeyOf(d, p);
    if (!email || !homeowners.has(email)) continue;          // homeowners only
    if (isTestEmail(email) || signed.has(email) || (key && signed.has(key))) continue;
    const zip = String(p.qpo_homeowner_zip || '').replace(/\D/g, '').slice(0, 5);
    const cost = Number(p.qpo_total_cost) || 0;
    if (zip.length < 3 || cost <= 0) continue;
    rows.push({ email, who: key || email, zip, p3: parseInt(zip.slice(0, 3), 10), cost });
  }

  tallyCache = { at: now, rows };
  return rows;
}

// The market's tally, or null when it shouldn't print.
async function marketTally(wanted, hasRange, rangeFrom, rangeTo) {
  const rows = await loadTallyRows();
  const inMarket = rows.filter(r => {
    const st = ZIP_EXCEPTIONS[r.zip] || stateForPrefix(r.p3);
    if (!st || wanted.indexOf(st) < 0) return false;
    return !hasRange || (r.p3 >= rangeFrom && r.p3 <= rangeTo);
  });
  const homeowners = new Set(inMarket.map(r => r.who)).size;
  const total = Math.round(inMarket.reduce((s, r) => s + r.cost, 0));
  if (homeowners < TALLY_MIN_HOMEOWNERS && total < TALLY_MIN_TOTAL) return null;
  return { homeowners, total, showCount: homeowners >= TALLY_COUNT_FROM };
}

export default async (req, context) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Content-Type': 'application/json',
    // Geo-varying: a CDN cache would serve Denver's architects to Charleston.
    'Cache-Control': 'private, no-store',
  };

  if (req.method === 'OPTIONS') {
    return new Response('', { status: 200, headers });
  }

  const empty = (extra) => new Response(JSON.stringify(
    Object.assign({ success: true, zip: '', state: '', heroes: [] }, extra || {})
  ), { status: 200, headers });

  try {
    const geo = (context && context.geo) || {};
    const country = (geo.country && geo.country.code) || '';

    // A market page declares its own state in the URL and that declaration
    // WINS over edge geo: the page IS the market. An ad targeted at New
    // Jersey must show the New Jersey roster even when the visitor's IP
    // resolves to New York, which on mobile carriers it often does.
    const params = new URL(req.url).searchParams;
    // ?state= may name several states: "DC,MD,VA". A metro that crosses a
    // state line is one market, and its reel is every firm in any of those
    // states, then narrowed by the prefix window below when the page sends
    // one. A single code works exactly as before.
    const forcedStates = (params.get('state') || '').toUpperCase()
      .split(',').map(s => s.trim()).filter(s => /^[A-Z]{2}$/.test(s));

    // Optional prefix window: ?state=CA&from=900&to=935. A market is not
    // always a whole state. Both sides of this comparison are DECLARED —
    // the page's range and the prefixes the architect typed — so it is not
    // the ZIP matching the header above refuses, which filters on the
    // visitor's guessed location.
    const rangeFrom = parseInt(params.get('from') || '', 10);
    const rangeTo   = parseInt(params.get('to')   || '', 10);
    const hasRange  = Number.isFinite(rangeFrom) && Number.isFinite(rangeTo);

    let state = '';
    // postalCode is read for DIAGNOSTICS ONLY and never filters anything.
    // It is what made the earlier ZIP-matching build look correct when it
    // was resolving the wrong postal code, so it is worth being able to see.
    let zip = '';
    if (country === 'US') {
      state = String((geo.subdivision && geo.subdivision.code) || '').trim().toUpperCase();
      zip = String(geo.postalCode || '').trim();
    }
    if (forcedStates.length) state = forcedStates.join(',');

    if (!state) return empty();
    const wanted = state.split(',');

    // Declared markets only — see THE MARKET TALLY above. Its own
    // try/catch: a tally failure costs the line, never the reel.
    // Geo visitors too (2 Nov 2026): the bare "/" already names her market
    // from edge geo, so it carries the market's line as well — but only where
    // one state is one market. California holds two, and a bare "CA" cannot
    // tell the Bay Area from LA, so a CA geo visitor gets no number.
    const GEO_SPLIT_STATES = ['CA'];
    const tallyOk = forcedStates.length > 0
      || (wanted.length === 1 && GEO_SPLIT_STATES.indexOf(wanted[0]) < 0);
    let tally = null;
    if (tallyOk) {
      try { tally = await marketTally(wanted, hasRange, rangeFrom, rangeTo); }
      catch (e) { console.error('get-hero: tally failed', e); }
    }

    const pool = await loadPool();
    if (!pool.length) return empty({ zip, state, tally });

    // The whole filter. `states` is every state the architect's own claimed
    // service area touches, plus their business address — so a firm that
    // works across a state line appears in both reels, and one that does not
    // appears in exactly one.
    const matched = pool
      .filter(r => r.states.some(s => wanted.indexOf(s) > -1))
      // Then to the market's window, when the page sent one. An architect
      // whose prefixes this parser could not read keeps their slide rather
      // than losing it — the same safety net as the home-state union above:
      // the failure mode is "as before", never "gone".
      .filter(r => !hasRange || !r.prefixes.length
        || r.prefixes.some(p => p >= rangeFrom && p <= rangeTo));

    const heroes = shuffle(matched).slice(0, MAX_SLIDES).map(r => ({
      name: r.name, firm: r.firm, city: r.city, state: r.state, heroUrl: r.heroUrl,
    }));

    return new Response(JSON.stringify({
      success: true,
      zip,
      state,
      matchedBy: hasRange ? 'state+prefix-range' : 'state',
      heroes,
      tally,
    }), { status: 200, headers });

  } catch (err) {
    console.error('get-hero error:', err);
    // This endpoint must never be able to break the landing page.
    return empty({ success: false });
  }
};
