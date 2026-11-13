// ══════════════════════════════════════════════════════════════
// MARKET-COPY.JS — every market's landing-page copy, in one file
// ══════════════════════════════════════════════════════════════
// There is no separate landing page and there are no generated market
// pages. The hero carousel is the first screen of index.html, and that
// one file is served at every market URL by a rewrite in netlify.toml
// (status 200, so the URL stays in the bar). The page reads its own
// market back out of location.pathname via marketFromPath().
//
// That makes the market a DECLARATION, not a guess, which is why it
// outranks edge geo in get-hero: an ad targeted at New Jersey must show
// New Jersey firms even when a mobile carrier resolves the visitor to
// New York. The bare "/" declares nothing and falls through to geo,
// which is how the site behaves today.
//
// ── A MARKET IS NOT ALWAYS A STATE ────────────────────────────
// Most markets are one state code. California is two: the firms are too
// far apart for one reel to mean anything to a homeowner. A market may
// carry a ZIP-prefix window alongside its state, and get-hero narrows
// to it.
//
// That is not the ZIP matching get-hero refuses to do. It refuses to
// filter on the VISITOR's ZIP, which comes from IP geo and is wrong
// often enough to be dangerous. Here both sides are declared: the
// page's own range, and the prefixes the architect typed into their
// profile. Nothing is being guessed.
//
// ── NO PRICES HERE ────────────────────────────────────────────
// Deliberately absent: typical renovation costs per market. The
// calculator is what says the number, to the homeowner, about her own
// house. A range printed on the page is a claim she will check against
// a contractor's quote before she has told us anything.
//
// The local proof is the carousel — real firms, named, in her state.
// ══════════════════════════════════════════════════════════════

// Every market Scopify runs in.
//
// ── label ─────────────────────────────────────────────────────
// What the footer prints. LABELS ONLY, as text, not links: every path
// serves this same file, so a link from one market to another would
// load the same page with a different market on it. The footer's job is
// to say Scopify runs in eleven markets, not to send anyone anywhere.
// No architect counts here, ever — the roster is whatever the carousel
// shows, and it changes as architects onboard.
//
// ── state / from / to ─────────────────────────────────────────
// What get-hero filters the roster by. from/to is an inclusive 3-digit
// ZIP-prefix window, present only where a market is smaller than its
// state. state may be a comma list where a metro crosses a state line:
// 'DC,MD,VA'. get-hero shows firms from any of them, inside the window.
//
// ── paths ─────────────────────────────────────────────────────
// One or more URLs serving this market, each with the word the headline
// uses: "connect you with {adjective} architects".
//
// Several paths per market because the adjective is not a copywriting
// choice — it is downstream of the ad. These pages take paid clicks, so
// the right word is the one in the ad just clicked, which is the
// keyword its ad group bids on. People search "minneapolis architect",
// not "twin cities architect". A market with two ad groups gets two
// paths and each ad points at the URL that says its word back. The
// roster is identical either way.
//
// The FIRST path is the market's canonical URL. Keep these slugs
// mirrored to the ad groups: adding one is a line here plus a rewrite
// block in netlify.toml, and nothing else changes.
const MARKETS = [
  { code: 'MA',   label: 'Boston',              state: 'MA',
    paths: [ { slug: 'boston',              adjective: 'Boston' } ] },

  { code: 'NJ',   label: 'New Jersey',          state: 'NJ',
    paths: [ { slug: 'new-jersey',          adjective: 'New Jersey' },
             { slug: 'north-jersey',        adjective: 'North Jersey' } ] },

  { code: 'PA',   label: 'Philadelphia',        state: 'PA', from: 189, to: 194,
    paths: [ { slug: 'philadelphia',        adjective: 'Philadelphia' } ] },

  // The DC metro is three states. get-hero takes a comma list.
  { code: 'DC',   label: 'Washington DC',       state: 'DC,MD,VA', from: 200, to: 227,
    paths: [ { slug: 'washington-dc',       adjective: 'Washington DC' } ] },

  // Charlotte and Asheville are four hours apart and share a state line
  // and not much else. One roster today, because the state is the
  // filter. If the campaigns diverge far enough this becomes two
  // markets, the way California already has.
  { code: 'NC',   label: 'North Carolina',      state: 'NC',
    // /west-north-carolina leads (20 Oct 2026): it is the canonical URL and
    // the one in sitemap.xml. The other three stay as ad aliases.
    paths: [ { slug: 'west-north-carolina', adjective: 'Western North Carolina' },
             { slug: 'charlotte',           adjective: 'Charlotte' },
             { slug: 'asheville',           adjective: 'Asheville' },
             { slug: 'north-carolina',      adjective: 'North Carolina' } ] },

  { code: 'GA',   label: 'Atlanta',             state: 'GA',
    paths: [ { slug: 'atlanta',             adjective: 'Atlanta' } ] },

  { code: 'IL',   label: 'Chicago',             state: 'IL',
    paths: [ { slug: 'chicago',             adjective: 'Chicago' } ] },

  { code: 'MN',   label: 'Minneapolis\u2013Saint Paul', state: 'MN',
    paths: [ { slug: 'minneapolis',         adjective: 'Minneapolis' },
             { slug: 'saint-paul',          adjective: 'Saint Paul' },
             { slug: 'twin-cities',         adjective: 'Twin Cities' } ] },

  { code: 'CO',   label: 'Denver',              state: 'CO', from: 800, to: 809,
    paths: [ { slug: 'denver',              adjective: 'Denver' } ] },

  // "San Francisco architects" excludes Oakland, Berkeley and the
  // Peninsula, which is where this roster actually is. "Bay Area" does
  // not, and gets real search volume. Both exist so the ad group
  // decides rather than the copy.
  { code: 'CA_N', label: 'Northern California', state: 'CA', from: 936, to: 961,
    paths: [ { slug: 'san-francisco',       adjective: 'San Francisco' },
             { slug: 'bay-area',            adjective: 'Bay Area' },
             { slug: 'northern-california', adjective: 'Northern California' } ] },

  { code: 'CA_S', label: 'Southern California', state: 'CA', from: 900, to: 935,
    paths: [ { slug: 'los-angeles',         adjective: 'Los Angeles' },
             { slug: 'orange-county',       adjective: 'Orange County' },
             { slug: 'southern-california', adjective: 'Southern California' } ] },
];

// Labels alone, for the footer. Derived rather than typed twice.
const MARKET_LABELS = MARKETS.map(m => m.label);

// The one line the footer leads with.
const FOOTER_LEAD = 'Scopify markets';

// ── Path → market ─────────────────────────────────────────────
// "/new-jersey" -> { code:'NJ', eyebrow:'New Jersey', adjective:'New Jersey', … }
//
// Returns null on the bare "/" and on any unknown path, which is the
// generic page: no ?state on the hero feed, no eyebrow, no market word
// in the headline, no footer strip. Exactly what the site renders now.
function marketFromPath(pathname) {
  const slug = String(pathname || '')
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '')      // strip leading and trailing slashes
    .replace(/\.html?$/, '');       // tolerate /new-jersey.html
  if (!slug) return null;

  for (const m of MARKETS) {
    const hit = m.paths.find(p => p.slug === slug);
    if (hit) return { code: m.code, adjective: hit.adjective };
  }
  return null;
}

// Everything the page renders for a market. Takes what marketFromPath
// returned, so the adjective follows the URL that was actually opened.
function copyFor(hit) {
  if (!hit) return null;
  const m = MARKETS.find(x => x.code === hit.code);
  if (!m) return null;
  return {
    code: m.code,
    eyebrow: m.label,        // the market, named above the headline
    adjective: hit.adjective, // the word inside the headline
    footerLead: FOOTER_LEAD,
    markets: MARKET_LABELS,
  };
}

// The hero feed's query string for a market, prefix window included when
// it has one: "?state=CA&from=900&to=935". Null hit returns '' so the
// page falls back to geo rather than fetching a whole state.
function heroQuery(hit) {
  if (!hit) return '';
  const m = MARKETS.find(x => x.code === hit.code);
  if (!m) return '';
  let q = '?state=' + encodeURIComponent(m.state);
  if (Number.isFinite(m.from) && Number.isFinite(m.to)) {
    q += '&from=' + m.from + '&to=' + m.to;
  }
  return q;
}

// A state code, as get-hero resolved it from edge geo, to the market it
// belongs to. This is how the page names the market for a visitor who
// typed the bare domain: get-hero already knows her state — it used it to
// pick the carousel — so the page can say the word too.
//
// A declared path always outranks this, and must: a bare "CA" cannot tell
// the Bay Area from Los Angeles, so where a state holds two markets this
// returns the first one listed. Everywhere else it is exact.
function marketFromState(code) {
  const st = String(code || '').trim().toUpperCase();
  const m = MARKETS.find(x => x.state.split(',').indexOf(st) > -1);
  return m ? { code: m.code, adjective: m.paths[0].adjective } : null;
}

// Every slug, for generating the netlify.toml rewrite blocks.
// node -e "$(cat market-copy.js); console.log(allSlugs().join('\n'))"
function allSlugs() {
  return MARKETS.reduce((out, m) => out.concat(m.paths.map(p => p.slug)), []);
}
