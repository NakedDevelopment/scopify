const crypto = require('node:crypto');

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
const BLOB_STORE = 'homeowner-auth-attempts';
const AUTH_MIN_DELAY_MS = 400;

const GENERIC_AUTH_BODY = {
  success: false,
  error: 'We could not sign you in with those details. Check your email and the last four digits of your mobile, or try again later.',
  code: 'SIGN_IN_FAILED',
};

const memoryBuckets = new Map();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hashKey(prefix, value) {
  const norm = String(value || '').toLowerCase().trim();
  if (!norm) return null;
  return `${prefix}:${crypto.createHash('sha256').update(norm).digest('hex').slice(0, 32)}`;
}

function clientIpFromEvent(event) {
  const h = event?.headers || {};
  const pick = (k) => h[k] || h[k.toLowerCase()] || h[k.toUpperCase()];
  const platform =
    pick('client-ip') ||
    pick('x-nf-client-connection-ip') ||
    pick('cf-connecting-ip') ||
    pick('true-client-ip') ||
    pick('x-real-ip');
  if (platform) return String(platform).trim();
  const xff = pick('x-forwarded-for');
  if (xff) {
    const hops = String(xff).split(',').map((s) => s.trim()).filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return 'unknown';
}

function normalizeHomeownerInput(email, phoneLast4) {
  const e = String(email || '').toLowerCase().trim();
  const digits = String(phoneLast4 || '').replace(/\D/g, '');
  const last4 = digits.slice(-4);
  const valid = !!(e && e.includes('@') && /^\d{4}$/.test(last4));
  return { email: e, phoneLast4: last4, valid };
}

function readMemoryBucket(key) {
  const row = memoryBuckets.get(key);
  const now = Date.now();
  if (!row || now - row.windowStart >= WINDOW_MS) return { count: 0, windowStart: now };
  return row;
}

function writeMemoryBucket(key, data) {
  memoryBuckets.set(key, { count: data.count, windowStart: data.windowStart });
}

function getBlobStore() {
  try {
    return require('@netlify/blobs').getStore({ name: BLOB_STORE });
  } catch {
    return null;
  }
}

async function readBucket(key) {
  const mem = readMemoryBucket(key);
  const store = getBlobStore();
  if (!store) return mem;
  try {
    const remote = await store.get(key, { type: 'json' });
    const now = Date.now();
    if (!remote || typeof remote !== 'object') return mem;
    if (now - Number(remote.windowStart) >= WINDOW_MS) return { count: 0, windowStart: now };
    return {
      count: Math.max(mem.count, Number(remote.count) || 0),
      windowStart: Number(remote.windowStart) || now,
    };
  } catch (error) {
    console.error('homeowner-auth-limit: blob read failed', error.message);
    return mem;
  }
}

async function writeBucket(key, data) {
  writeMemoryBucket(key, data);
  const store = getBlobStore();
  if (!store) return;
  try {
    await store.setJSON(key, data);
  } catch (error) {
    console.error('homeowner-auth-limit: blob write failed', error.message);
  }
}

async function isBlocked(email, ip) {
  const keys = [hashKey('email', email), hashKey('ip', ip)].filter(Boolean);
  for (const key of keys) {
    const bucket = await readBucket(key);
    if (bucket.count >= MAX_FAILURES) return true;
  }
  return false;
}

async function recordFailure(email, ip) {
  const keys = [hashKey('email', email), hashKey('ip', ip)].filter(Boolean);
  const now = Date.now();
  for (const key of keys) {
    const bucket = await readBucket(key);
    const windowStart = bucket.count === 0 || now - bucket.windowStart >= WINDOW_MS ? now : bucket.windowStart;
    const count = now - windowStart >= WINDOW_MS ? 1 : bucket.count + 1;
    await writeBucket(key, { count, windowStart });
  }
}

async function clearFailures(email, ip) {
  const keys = [hashKey('email', email), hashKey('ip', ip)].filter(Boolean);
  const store = getBlobStore();
  for (const key of keys) {
    memoryBuckets.delete(key);
    if (store) {
      try { await store.delete(key); } catch { /* best effort */ }
    }
  }
}

function genericAuthResponse(corsHeaders = {}) {
  return {
    statusCode: 401,
    headers: corsHeaders,
    body: JSON.stringify(GENERIC_AUTH_BODY),
  };
}

function genericAuthFailure() {
  return {
    ok: false,
    statusCode: 401,
    error: GENERIC_AUTH_BODY.error,
    code: GENERIC_AUTH_BODY.code,
  };
}

async function ensureMinAuthDelay(startedAt) {
  const elapsed = Date.now() - startedAt;
  if (elapsed < AUTH_MIN_DELAY_MS) await sleep(AUTH_MIN_DELAY_MS - elapsed);
}

async function verifyHomeownerContact(hubspotClient, email, phoneLast4) {
  const searchRes = await hubspotClient.crm.contacts.searchApi.doSearch({
    filterGroups: [{
      filters: [{ propertyName: 'email', operator: 'EQ', value: email }],
    }],
    properties: ['email', 'phone', 'firstname', 'lastname'],
    limit: 1,
  });
  const contact = searchRes.results?.[0];
  if (!contact) return { ok: false };
  const storedPhone = String(contact.properties?.phone || '').replace(/\D/g, '');
  if (storedPhone.length < 4 || storedPhone.slice(-4) !== phoneLast4) return { ok: false };
  return { ok: true, contact };
}

module.exports = {
  WINDOW_MS,
  MAX_FAILURES,
  AUTH_MIN_DELAY_MS,
  GENERIC_AUTH_BODY,
  normalizeHomeownerInput,
  clientIpFromEvent,
  isBlocked,
  recordFailure,
  clearFailures,
  genericAuthResponse,
  genericAuthFailure,
  ensureMinAuthDelay,
  verifyHomeownerContact,
  hashKey,
};