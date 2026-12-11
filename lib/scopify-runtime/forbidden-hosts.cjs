// Production hosts this rebuild must not call. A script that accepts a
// URL has to refuse these before it opens a socket.

const PRODUCTION_SUFFIXES = [
  'scopifyapp.com',
  'sweebearchitecture.com',
  'netlify.app',
  'netlify.com',
];

function hostIsForbidden(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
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

module.exports = {
  PRODUCTION_SUFFIXES,
  hostIsForbidden,
  assertRemoteUrlAllowed,
  assertHubspotApiUrl,
};
