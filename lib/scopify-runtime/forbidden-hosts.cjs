// Production hosts this rebuild must not call. A script that accepts a
// URL has to refuse these before it opens a socket.
// Smoke and parity also refuse any base that is not localhost, the
// published sandbox hosts scopify-starter.replit.app and scopify-scopify.replit.app, or a host named in
// SCOPIFY_EXTRA_PREVIEW_HOSTS. A production suffix stays refused even
// when that variable lists it.

const { extraPreviewHosts } = require('./preview-hosts.cjs');

const PRODUCTION_SUFFIXES = [
  'scopifyapp.com',
  'sweebearchitecture.com',
  'netlify.app',
  'netlify.com',
];

function hostIsForbidden(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  if (host.includes('netlify')) return true;
  return PRODUCTION_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

function assertRemoteUrlAllowed(urlString) {
  let url;
  try { url = new URL(String(urlString)); }
  catch {
    const error = new Error('Refusing an unreadable URL');
    error.code = 'URL_REFUSED';
    throw error;
  }
  if (hostIsForbidden(url.hostname)) {
    const error = new Error(`Refusing production host ${url.hostname}`);
    error.code = 'PRODUCTION_HOST_REFUSED';
    throw error;
  }
  return url;
}

function assertHubspotApiUrl(urlString) {
  const url = assertRemoteUrlAllowed(urlString);
  if (url.protocol !== 'https:' || url.hostname !== 'api.hubapi.com') {
    const error = new Error('HubSpot scripts only call https://api.hubapi.com');
    error.code = 'URL_REFUSED';
    throw error;
  }
  return url;
}

function hostnameOf(baseUrl) {
  return new URL(baseUrl).hostname.toLowerCase();
}

function refusalReason(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (host === 'scopifyapp.com' || host.endsWith('.scopifyapp.com')) return 'scopifyapp.com';
  if (host === 'sweebearchitecture.com' || host.endsWith('.sweebearchitecture.com')) return 'sweebearchitecture.com';
  if (host.includes('netlify')) return 'netlify';
  return '';
}

function assertAllowedBase(baseUrl) {
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    const error = new Error('Refusing invalid base URL');
    error.code = 'FORBIDDEN_HOST';
    throw error;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    const error = new Error(`Refusing non-http base URL ${baseUrl}`);
    error.code = 'FORBIDDEN_HOST';
    throw error;
  }
  const host = url.hostname.toLowerCase();
  const why = refusalReason(host);
  if (why) {
    const error = new Error(`Refusing host ${host} (${why})`);
    error.code = 'FORBIDDEN_HOST';
    throw error;
  }
  const allowed = host === 'localhost' || host === '127.0.0.1' || host === '::1'
    || host === 'scopify-starter.replit.app'
    || host === 'scopify-scopify.replit.app'
    || extraPreviewHosts().includes(host);
  if (!allowed) {
    const error = new Error(`Refusing host ${host}`);
    error.code = 'FORBIDDEN_HOST';
    throw error;
  }
  return url;
}

module.exports = {
  PRODUCTION_SUFFIXES,
  hostIsForbidden,
  assertRemoteUrlAllowed,
  assertHubspotApiUrl,
  hostnameOf,
  refusalReason,
  assertAllowedBase,
};
