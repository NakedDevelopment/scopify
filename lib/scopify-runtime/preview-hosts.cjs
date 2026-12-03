// Scopify's own front door. Preview hosts match the homeowner landing
// (index.html): this published Replit app, Replit workspace previews,
// localhost, and 127.0.0.1. Another *.replit.app host is not this list.

const SCOPIFY_HOSTS = new Set([
  'app.scopifyapp.com',
  'beta.scopifyapp.com',
  'scopifyapp.com',
  'www.scopifyapp.com',
  'stately-lollipop-4badb0.netlify.app',
  'localhost',
  '127.0.0.1',
  'scopify-starter.replit.app',
]);

function hostnameOf(host) {
  return String(host || '').trim().toLowerCase().replace(/:\d+$/, '');
}

function isPreviewHost(host) {
  const name = hostnameOf(host);
  return name === 'localhost' || name === '127.0.0.1' ||
    name === 'scopify-starter.replit.app' || /\.replit\.dev$/.test(name);
}

function isScopifyOwnHost(host) {
  const name = hostnameOf(host);
  if (!name) return false;
  if (SCOPIFY_HOSTS.has(name)) return true;
  if (/\.replit\.dev$/.test(name)) return true;
  if (/(^|--)stately-lollipop-4badb0\.netlify\.app$/.test(name)) return true;
  return false;
}

module.exports = { SCOPIFY_HOSTS, hostnameOf, isPreviewHost, isScopifyOwnHost };
