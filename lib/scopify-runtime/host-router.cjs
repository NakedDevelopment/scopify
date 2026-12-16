// In-process hostname map. No DNS lookups and no outbound requests.
//
// app. and beta. → homeowner
// os. → architect (paths rewritten under /architect, which is where this
//   process serves the OS UI)
// img. → backend (images and /api live on that app)
// scopify-starter.replit.app, localhost, 127.0.0.1, and any host listed
//   in SCOPIFY_EXTRA_PREVIEW_HOSTS → path dispatch, the same shape as
//   the local preview proxy. Production suffixes in that list are ignored.
// anything else → 404
//
// beta serves the homeowner artifact directly. A 301 from beta to app is
// not implemented. Putting this router on a public listener is blocked
// until John says the cutover can proceed.

const express = require('express');
const { extraPreviewHosts } = require('./preview-hosts.cjs');

const HOST_ARTIFACT = Object.freeze({
  'app.scopifyapp.com': 'homeowner',
  'beta.scopifyapp.com': 'homeowner',
  'os.scopifyapp.com': 'architect',
  'img.scopifyapp.com': 'backend',
});

const PREVIEW_HOSTS = new Set([
  'scopify-starter.replit.app',
  'localhost',
  '127.0.0.1',
]);

const BLOCKED_OUTBOUND_SUFFIXES = Object.freeze([
  'scopifyapp.com',
  'sweebearchitecture.com',
  'netlify.app',
  'netlify.com',
]);

function hostnameOf(host) {
  return String(host || '').trim().toLowerCase().replace(/:\d+$/, '');
}

function artifactForHost(host, url) {
  const name = hostnameOf(host);
  if (HOST_ARTIFACT[name]) return { host: name, artifact: HOST_ARTIFACT[name], preview: false };
  if (PREVIEW_HOSTS.has(name) || extraPreviewHosts().includes(name)) {
    return { host: name, artifact: artifactForPreviewPath(url), preview: true };
  }
  return { host: name, artifact: 'unknown', preview: false };
}

function artifactForPreviewPath(url) {
  const pathOnly = String(url || '/').split('?')[0];
  if (pathOnly === '/architect' || pathOnly.startsWith('/architect/')) return 'architect';
  if (
    pathOnly === '/backend' || pathOnly.startsWith('/backend/')
    || pathOnly.startsWith('/api/')
    || pathOnly.startsWith('/.netlify/')
    || pathOnly.startsWith('/img/')
  ) return 'backend';
  return 'homeowner';
}

function rewriteForArtifact(artifact, url) {
  const value = url || '/';
  if (artifact !== 'architect') return value;
  const q = value.indexOf('?');
  const pathOnly = q === -1 ? value : value.slice(0, q);
  const query = q === -1 ? '' : value.slice(q);
  if (pathOnly === '/architect' || pathOnly.startsWith('/architect/')) return value;
  return '/architect' + (pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`) + query;
}

function refuseRemoteUrl(url) {
  let parsed;
  try { parsed = new URL(String(url)); }
  catch {
    const error = new Error('Refusing URL: not a parseable absolute URL.');
    error.code = 'URL_REFUSED';
    throw error;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    const error = new Error(`Refusing URL scheme ${parsed.protocol}`);
    error.code = 'URL_REFUSED';
    throw error;
  }
  const host = parsed.hostname.toLowerCase();
  const blocked = BLOCKED_OUTBOUND_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  if (blocked) {
    const error = new Error(`Refusing outbound request to ${host}.`);
    error.code = 'PRODUCTION_HOST_REFUSED';
    throw error;
  }
  return parsed;
}

function createHostRouter({ homeowner, architect, backend }) {
  const apps = { homeowner, architect, backend };
  const router = express();
  router.disable('x-powered-by');
  router.use((req, res, next) => {
    const decision = artifactForHost(req.headers.host, req.url);
    res.set('X-Scopify-Artifact', decision.artifact);
    if (decision.artifact === 'unknown' || !apps[decision.artifact]) {
      return res.status(404).type('text').send('Not found');
    }
    if (!decision.preview) req.url = rewriteForArtifact(decision.artifact, req.url);
    return apps[decision.artifact](req, res, next);
  });
  return router;
}

module.exports = {
  HOST_ARTIFACT,
  PREVIEW_HOSTS,
  BLOCKED_OUTBOUND_SUFFIXES,
  hostnameOf,
  artifactForHost,
  rewriteForArtifact,
  refuseRemoteUrl,
  createHostRouter,
};
