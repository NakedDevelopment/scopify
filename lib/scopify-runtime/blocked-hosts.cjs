// Hosts this process must not call. Used by scripts that take a URL
// and by any Daily room URL we would otherwise request.

const BLOCKED_SUFFIXES = [
  'scopifyapp.com',
  'sweebearchitecture.com',
  'netlify.app',
  'netlify.com',
];

function hostBlocked(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  return BLOCKED_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

function assertUrlAllowed(urlString) {
  let url;
  try {
    url = new URL(urlString);
  } catch {
    const error = new Error('Refused URL: not a URL.');
    error.code = 'REFUSED_URL';
    throw error;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    const error = new Error('Refused URL: unsupported protocol.');
    error.code = 'REFUSED_URL';
    throw error;
  }
  if (hostBlocked(url.hostname)) {
    const error = new Error('Refused URL: that host is not available to this process.');
    error.code = 'REFUSED_HOST';
    throw error;
  }
  return url;
}

module.exports = { hostBlocked, assertUrlAllowed, BLOCKED_SUFFIXES };
