// ══════════════════════════════════════════════════════════════
// Scopify homeowner site on Replit (was: app.scopifyapp.com on Netlify,
// site stately-lollipop-4badb0). Static only — no functions here.
// Replaces calculator-site/netlify.toml:
//   • market URLs (/new-jersey, /boston, …) serve index.html (rewrite, URL kept)
//   • white-label icons: on an architect's own host, favicon/app icons come
//     from brand/<host>/ (any host with a folder there, not just Sweebe)
//   • beta.scopifyapp.com → app.scopifyapp.com 301
//   • HTML never cached
// ══════════════════════════════════════════════════════════════
const express = require('express');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { staticWithHostRewrite, sendFileRewritten } = require('./lib/netlify-shim');

const DIR = __dirname;
const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');

// Market slugs come from market-copy.js itself, so the two can never drift
// (the old netlify.toml list had to be kept in step by hand).
const FALLBACK_MARKETS = ['boston', 'new-jersey', 'north-jersey', 'philadelphia', 'washington-dc', 'west-north-carolina',
  'charlotte', 'asheville', 'north-carolina', 'atlanta', 'chicago', 'minneapolis', 'saint-paul', 'twin-cities',
  'denver', 'san-francisco', 'bay-area', 'northern-california', 'los-angeles', 'orange-county', 'southern-california'];
function marketSlugs() {
  try {
    const sandbox = { window: {}, console };
    sandbox.self = sandbox.window;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(DIR, 'market-copy.js'), 'utf8') + '\n;this.__slugs = typeof allSlugs === "function" ? allSlugs() : null;', sandbox);
    if (Array.isArray(sandbox.__slugs) && sandbox.__slugs.length) return sandbox.__slugs;
  } catch (e) { console.warn('[app] could not read slugs from market-copy.js:', e.message); }
  return FALLBACK_MARKETS;
}
const MARKETS = new Set(marketSlugs());
console.log(`[app] ${MARKETS.size} market URLs`);

app.get('/healthz', (req, res) => res.json({ ok: true, service: 'scopify-app', markets: MARKETS.size }));

// beta. → app. (only matters if beta.scopifyapp.com is pointed at this Repl)
app.use((req, res, next) => {
  if (req.hostname === 'beta.scopifyapp.com') return res.redirect(301, `https://app.scopifyapp.com${req.originalUrl}`);
  next();
});

// White-label icons
const ICON = /^\/(favicon\.ico|favicon-?32\.png|apple-?touch-?icon\.png|icon-?512\.png)$/i;
app.get(ICON, (req, res, next) => {
  const brandDir = path.join(DIR, 'brand', req.hostname);
  if (!req.hostname || !fs.existsSync(brandDir)) return next();
  const canonical = req.path.slice(1).toLowerCase()
    .replace(/^favicon32/, 'favicon-32').replace(/^appletouchicon/, 'apple-touch-icon').replace(/^icon512/, 'icon-512');
  const f = path.join(brandDir, canonical);
  return fs.existsSync(f) ? res.sendFile(f) : next();
});

// Market pages
app.get('/:market', (req, res, next) =>
  MARKETS.has(req.params.market) ? sendFileRewritten(res, path.join(DIR, 'index.html')) : next());

app.use(staticWithHostRewrite(DIR));
app.use((req, res) => res.status(404).send('Not found'));

const port = process.env.PORT || 3000;
app.listen(port, '0.0.0.0', () => console.log(`[app] listening on ${port}`));
