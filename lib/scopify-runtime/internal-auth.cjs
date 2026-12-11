// Short-lived HMAC headers for routes that are not a person's session.
// class "sweep" is the four scheduled functions. class "admin" is the
// outbox and the manual dry-run. The sandbox falls back to the same
// non-production link secret access-links.cjs uses. A live process must
// set SCOPIFY_LINK_SECRET (access-links already requires it when external
// actions are enabled).

const crypto = require('node:crypto');

const HEADER = 'x-scopify-internal';

function secret() {
  const fromEnv = String(process.env.SCOPIFY_INTERNAL_SECRET || process.env.SCOPIFY_LINK_SECRET || '');
  if (fromEnv.length >= 16) return fromEnv;
  return 'scopify-sandbox-link-key-not-for-production';
}

function signHeader(klass, name, now = Date.now()) {
  const exp = now + 5 * 60 * 1000;
  const body = `${klass}.${name}.${exp}`;
  const mac = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `v1.${exp}.${mac}`;
}

function verifyHeader(header, klass, name, now = Date.now()) {
  const parts = String(header || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < now) return false;
  const body = `${klass}.${name}.${parts[1]}`;
  const expected = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const left = Buffer.from(parts[2]);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function headerFrom(req) {
  if (!req) return '';
  if (typeof req.get === 'function') return req.get(HEADER) || '';
  const headers = req.headers || {};
  if (typeof headers.get === 'function') return headers.get(HEADER) || '';
  return headers[HEADER] || headers[HEADER.toLowerCase()] || '';
}

function requireClass(req, res, klass, name) {
  if (verifyHeader(headerFrom(req), klass, name)) return true;
  res.status(401).set('Cache-Control', 'no-store').json({
    error: klass === 'sweep'
      ? 'Sweep routes require an internal signature.'
      : 'Admin sign-in is required.',
    code: klass === 'sweep' ? 'SWEEP_SIGNATURE_REQUIRED' : 'ADMIN_REQUIRED',
  });
  return false;
}

module.exports = {
  HEADER,
  signHeader,
  verifyHeader,
  headerFrom,
  requireClass,
};
