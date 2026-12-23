// Scopify's own front door. Preview hosts match the homeowner landing
// (index.html): the published Replit apps scopify-starter.replit.app and
// scopify-scopify.replit.app, Replit workspace previews, localhost, and
// 127.0.0.1. Another *.replit.app host is not this list unless it is
// named in SCOPIFY_EXTRA_PREVIEW_HOSTS.
//
// Browser files cannot read process.env. previewHostBootstrap() is the
// filtered list, injected into served HTML as window.SCOPIFY_EXTRA_PREVIEW_HOSTS.
// Hosts on scopifyapp.com, sweebearchitecture.com, or netlify are dropped.

const SCOPIFY_HOSTS = new Set([
  'app.scopifyapp.com',
  'beta.scopifyapp.com',
  'scopifyapp.com',
  'www.scopifyapp.com',
  'stately-lollipop-4badb0.netlify.app',
  'localhost',
  '127.0.0.1',
  'scopify-starter.replit.app',
  'scopify-scopify.replit.app',
]);

const REFUSED_EXTRA_SUFFIXES = [
  'scopifyapp.com',
  'sweebearchitecture.com',
  'netlify.app',
  'netlify.com',
];

function hostnameOf(host) {
  return String(host || '').trim().toLowerCase().replace(/:\d+$/, '');
}

function extraHostRefused(name) {
  if (!name || name.includes('netlify')) return true;
  return REFUSED_EXTRA_SUFFIXES.some((suffix) => name === suffix || name.endsWith(`.${suffix}`));
}

function normalizeExtraHost(part) {
  let name = String(part || '').trim().toLowerCase();
  if (!name) return '';
  name = name.replace(/^https?:\/\//, '').split('/')[0].split('?')[0];
  name = name.replace(/:\d+$/, '').replace(/\.$/, '');
  if (!name || name.length > 253) return '';
  if (!/^[a-z0-9.-]+$/.test(name)) return '';
  if (name.startsWith('.') || name.startsWith('-') || name.endsWith('-') || name.includes('..')) return '';
  return name;
}

function extraPreviewHosts() {
  const seen = new Set();
  const hosts = [];
  for (const part of String(process.env.SCOPIFY_EXTRA_PREVIEW_HOSTS || '').split(',')) {
    const name = normalizeExtraHost(part);
    if (!name || seen.has(name) || extraHostRefused(name)) continue;
    seen.add(name);
    hosts.push(name);
  }
  return hosts;
}

function isPreviewHost(host) {
  const name = hostnameOf(host);
  return name === 'localhost' || name === '127.0.0.1' ||
    name === 'scopify-starter.replit.app' || name === 'scopify-scopify.replit.app' || /\.replit\.dev$/.test(name) || // pragma: allowlist secret
    extraPreviewHosts().includes(name);
}

function isScopifyOwnHost(host) {
  const name = hostnameOf(host);
  if (!name) return false;
  if (SCOPIFY_HOSTS.has(name)) return true;
  if (/\.replit\.dev$/.test(name)) return true;
  if (/(^|--)stately-lollipop-4badb0\.netlify\.app$/.test(name)) return true;
  if (extraPreviewHosts().includes(name)) return true;
  return false;
}

function previewHostBootstrap() {
  const hosts = extraPreviewHosts();
  if (!hosts.length) return '';
  return `<script>window.SCOPIFY_EXTRA_PREVIEW_HOSTS=${JSON.stringify(hosts)};</script>`;
}

module.exports = {
  SCOPIFY_HOSTS,
  REFUSED_EXTRA_SUFFIXES,
  hostnameOf,
  extraHostRefused,
  extraPreviewHosts,
  isPreviewHost,
  isScopifyOwnHost,
  previewHostBootstrap,
};
