const crypto = require('node:crypto');
const {
  normalizeHomeownerInput,
  clientIpFromEvent,
  isBlocked,
  recordFailure,
  clearFailures,
  genericAuthFailure,
  ensureMinAuthDelay,
  verifyHomeownerContact,
} = require('./homeowner-auth-limit.cjs');

const DEFAULT_LINK_TTL_SEC = 90 * 24 * 60 * 60;
const MAX_GRACE_DURATION_SEC = 7 * 24 * 60 * 60;
const LEGACY_DEAL_TOKEN_VERSION = 'legacy';

function linkSecret() {
  return process.env.QPO_LINK_SECRET || '';
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function normEmail(email) {
  return String(email || '').toLowerCase().trim();
}

function signDealAccessToken(dealId, opts = {}) {
  const secret = linkSecret();
  const email = normEmail(opts.email);
  if (!secret || !dealId || !email) return null;
  const exp = opts.exp ?? nowSec() + (opts.ttlSec ?? DEFAULT_LINK_TTL_SEC);
  const payload = `${String(dealId)}.${email}.${exp}`;
  const dealSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return { dealExp: String(exp), dealSig };
}

function signLoginTicket(email, phoneLast4, opts = {}) {
  const secret = linkSecret();
  const e = normEmail(email);
  const last4 = String(phoneLast4 || '').replace(/\D/g, '').slice(-4);
  if (!secret || !e || !/^\d{4}$/.test(last4)) return null;
  const exp = opts.exp ?? nowSec() + (opts.ttlSec ?? 30 * 60);
  const payload = `login.${e}.${last4}.${exp}`;
  const loginSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return { loginExp: String(exp), loginSig };
}

function buildQpoUrl(baseUrl, dealId, email) {
  const token = signDealAccessToken(dealId, { email });
  const u = new URL(baseUrl);
  u.searchParams.set('dealId', String(dealId));
  if (token) {
    u.searchParams.set('dealExp', token.dealExp);
    u.searchParams.set('dealSig', token.dealSig);
  }
  return u.toString();
}

function verifyDealAccessToken(dealId, dealSig, dealExp, email) {
  const secret = linkSecret();
  const e = normEmail(email);
  if (!secret || !dealId || !dealSig || !dealExp || !e) return false;
  const exp = parseInt(String(dealExp), 10);
  if (!Number.isFinite(exp) || exp < nowSec()) return false;
  const payload = `${String(dealId)}.${e}.${exp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  try {
    const a = Buffer.from(dealSig);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function verifyLegacyDealAccessToken(dealId, dealSig, dealExp) {
  const secret = linkSecret();
  if (!secret || !dealId || !dealSig || !dealExp) return false;
  const exp = parseInt(String(dealExp), 10);
  if (!Number.isFinite(exp) || exp < nowSec()) return false;
  const payload = `${String(dealId)}.${exp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  try {
    const a = Buffer.from(dealSig);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function linkGraceConfig() {
  const until = parseInt(process.env.QPO_LINK_GRACE_UNTIL || '0', 10);
  const from = parseInt(process.env.QPO_LINK_GRACE_FROM || '0', 10);
  if (!Number.isFinite(until) || until <= 0 || nowSec() >= until) {
    return { active: false };
  }
  if (Number.isFinite(from) && from > 0) {
    const span = until - from;
    if (span > MAX_GRACE_DURATION_SEC) {
      return { active: false, reason: 'grace window exceeds 7 days' };
    }
  }
  return { active: true, until, from };
}

function linkGraceActive() {
  return linkGraceConfig().active;
}

function readHomeownerCreds(query = {}) {
  const email = String(query.email || '').toLowerCase().trim();
  const phoneLast4 = String(query.phoneLast4 || query.phone_last4 || '').replace(/\D/g, '').slice(-4);
  return { email, phoneLast4 };
}

async function homeownerOwnsDeal(hubspotClient, dealId, email, phoneLast4) {
  if (!email || !/^\d{4}$/.test(phoneLast4)) return false;
  let deal;
  try {
    deal = await hubspotClient.crm.deals.basicApi.getById(String(dealId), [
      'qpo_homeowner_email',
      'qpo_homeowner_phone',
    ]);
  } catch (error) {
    if (error?.statusCode === 404 || error?.code === 404) return false;
    throw error;
  }
  const props = deal.properties || {};
  const dealEmail = String(props.qpo_homeowner_email || '').toLowerCase().trim();
  if (!dealEmail || dealEmail !== email) return false;
  let storedPhone = String(props.qpo_homeowner_phone || '').replace(/\D/g, '');
  if (storedPhone.length < 4) {
    const searchRes = await hubspotClient.crm.contacts.searchApi.doSearch({
      filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
      properties: ['phone'],
      limit: 1,
    });
    const contact = searchRes.results?.[0];
    if (contact) storedPhone = String(contact.properties?.phone || '').replace(/\D/g, '');
  }
  return storedPhone.length >= 4 && storedPhone.slice(-4) === phoneLast4;
}

function authFailure(statusCode, error, code) {
  return { ok: false, statusCode, error, code };
}

function verifyLoginTicket(email, phoneLast4, loginSig, loginExp) {
  const secret = linkSecret();
  const e = normEmail(email);
  const last4 = String(phoneLast4 || '').replace(/\D/g, '').slice(-4);
  if (!secret || !loginSig || !loginExp || !e || !/^\d{4}$/.test(last4)) return false;
  const exp = parseInt(String(loginExp), 10);
  if (!Number.isFinite(exp) || exp < nowSec()) return false;
  const payload = `login.${e}.${last4}.${exp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  try {
    const a = Buffer.from(loginSig);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function readAuthProof(query = {}, body = {}) {
  const dealSig = query.dealSig || query.sig || body.dealSig || body.sig;
  const dealExp = query.dealExp || query.exp || body.dealExp || body.exp;
  const loginSig = query.loginSig || body.loginSig;
  const loginExp = query.loginExp || body.loginExp;
  const dealId = query.dealId || body.dealId;
  return { dealSig, dealExp, loginSig, loginExp, dealId };
}

function homeownerAuthCookieName() {
  return 'scopify_hw';
}

function signHomeownerAuthCookie(email, phoneLast4, opts = {}) {
  const secret = linkSecret();
  const e = normEmail(email);
  const last4 = String(phoneLast4 || '').replace(/\D/g, '').slice(-4);
  if (!secret || !e || !/^\d{4}$/.test(last4)) return null;
  const exp = opts.exp ?? nowSec() + (opts.ttlSec ?? 7 * 24 * 60 * 60);
  const payload = `hw.${e}.${last4}.${exp}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${homeownerAuthCookieName()}=v1.${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${exp - nowSec()}`;
}

function verifyHomeownerAuthCookie(event, email, phoneLast4) {
  const secret = linkSecret();
  const e = normEmail(email);
  const last4 = String(phoneLast4 || '').replace(/\D/g, '').slice(-4);
  if (!secret || !event?.headers) return false;
  const h = event.headers;
  const raw = h.cookie || h.Cookie || '';
  const match = String(raw).match(new RegExp(`${homeownerAuthCookieName()}=v1\\.([0-9]+)\\.([A-Za-z0-9_-]+)`));
  if (!match) return false;
  const exp = parseInt(match[1], 10);
  const sig = match[2];
  if (!Number.isFinite(exp) || exp < nowSec()) return false;
  const payload = `hw.${e}.${last4}.${exp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function hubspotGateSatisfied(query, body, event) {
  const creds = readHomeownerCreds({ ...query, ...body });
  const normalized = normalizeHomeownerInput(creds.email, creds.phoneLast4);
  const proof = readAuthProof(query, body);
  if (normalized.valid && verifyLoginTicket(normalized.email, normalized.phoneLast4, proof.loginSig, proof.loginExp)) {
    return { ok: true, via: 'login-ticket', email: normalized.email, phoneLast4: normalized.phoneLast4 };
  }
  if (proof.dealId && normalized.valid &&
    verifyDealAccessToken(proof.dealId, proof.dealSig, proof.dealExp, normalized.email)) {
    return { ok: true, via: 'deal-ticket', email: normalized.email, phoneLast4: normalized.phoneLast4 };
  }
  if (normalized.valid && verifyHomeownerAuthCookie(event, normalized.email, normalized.phoneLast4)) {
    return { ok: true, via: 'session-cookie', email: normalized.email, phoneLast4: normalized.phoneLast4 };
  }
  const grace = linkGraceConfig();
  if (grace.active && proof.dealId && proof.dealSig && proof.dealExp &&
    verifyLegacyDealAccessToken(proof.dealId, proof.dealSig, proof.dealExp) &&
    normalized.valid) {
    return { ok: true, via: 'grace-legacy-token', email: normalized.email, phoneLast4: normalized.phoneLast4 };
  }
  return { ok: false };
}

async function authorizeDealRead(query, dealId, hubspotClient, event = {}) {
  const startedAt = Date.now();
  if (!dealId) return authFailure(400, 'Missing dealId', 'DEAL_ID_REQUIRED');

  const ip = clientIpFromEvent(event);
  const dealSig = query.dealSig || query.sig;
  const dealExp = query.dealExp || query.exp;
  const creds = readHomeownerCreds(query);
  const tokenEmail = normEmail(creds.email);

  if (dealSig && dealExp) {
    if (!tokenEmail) {
      const ipOnlyDenied = async () => {
        await recordFailure('', ip);
        await ensureMinAuthDelay(startedAt);
        return genericAuthFailure();
      };
      return ipOnlyDenied();
    }
    if (verifyDealAccessToken(dealId, dealSig, dealExp, tokenEmail)) {
      return { ok: true, via: 'link-token', email: tokenEmail };
    }
    if (linkGraceActive() && verifyLegacyDealAccessToken(dealId, dealSig, dealExp)) {
      const normalized = normalizeHomeownerInput(creds.email, creds.phoneLast4);
      if (normalized.valid) {
        try {
          if (await homeownerOwnsDeal(hubspotClient, dealId, normalized.email, normalized.phoneLast4)) {
            return { ok: true, via: 'grace-legacy-token' };
          }
        } catch (error) {
          console.error('authorizeDealRead legacy grace check failed:', error.message);
        }
      }
    }
  }

  const normalized = normalizeHomeownerInput(creds.email, creds.phoneLast4);
  const rateEmail = normalized.email || creds.email;

  const finishDenied = async () => {
    await recordFailure(rateEmail, ip);
    await ensureMinAuthDelay(startedAt);
    return genericAuthFailure();
  };

  if (await isBlocked(rateEmail, ip)) {
    await ensureMinAuthDelay(startedAt);
    return genericAuthFailure();
  }

  if (!normalized.valid) {
    return finishDenied();
  }

  try {
    if (await homeownerOwnsDeal(hubspotClient, dealId, normalized.email, normalized.phoneLast4)) {
      await clearFailures(normalized.email, ip);
      return { ok: true, via: 'homeowner-session' };
    }
  } catch (error) {
    console.error('authorizeDealRead ownership check failed:', error.message);
    return authFailure(503, 'Unable to verify access. Please try again.', 'OWNERSHIP_CHECK_FAILED');
  }

  return finishDenied();
}

async function authorizeHomeownerZip(query, zip, hubspotClient, event = {}) {
  const startedAt = Date.now();
  const ip = clientIpFromEvent(event);
  const raw = readHomeownerCreds(query);
  const normalized = normalizeHomeownerInput(raw.email, raw.phoneLast4);

  const finishDenied = async () => {
    await recordFailure(normalized.email || raw.email, ip);
    await ensureMinAuthDelay(startedAt);
    return genericAuthFailure();
  };

  if (await isBlocked(normalized.email || raw.email, ip)) {
    await ensureMinAuthDelay(startedAt);
    return genericAuthFailure();
  }

  if (!normalized.valid) {
    return finishDenied();
  }

  let verified;
  try {
    verified = await verifyHomeownerContact(hubspotClient, normalized.email, normalized.phoneLast4);
  } catch (error) {
    console.error('authorizeHomeownerZip contact check failed:', error.message);
    return authFailure(503, 'Unable to verify access. Please try again.', 'OWNERSHIP_CHECK_FAILED');
  }
  if (!verified.ok) {
    return finishDenied();
  }

  const dealsRes = await hubspotClient.crm.deals.searchApi.doSearch({
    filterGroups: [{
      filters: [
        { propertyName: 'qpo_homeowner_email', operator: 'EQ', value: normalized.email },
        { propertyName: 'qpo_homeowner_zip', operator: 'EQ', value: zip },
      ],
    }],
    properties: ['qpo_homeowner_zip'],
    limit: 1,
  });
  if (!(dealsRes.results || []).length) {
    return finishDenied();
  }
  await clearFailures(normalized.email, ip);
  return { ok: true, via: 'homeowner-session' };
}

async function authenticateArchitectFromEvent(event) {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) {
    return { ok: false, statusCode: 503, error: 'Secure architect sign-in is not configured.', code: 'CLERK_NOT_CONFIGURED' };
  }
  const { createClerkClient } = require('@clerk/backend');
  const clerk = createClerkClient({ secretKey: secret });
  const headers = new Headers();
  for (const [key, value] of Object.entries(event.headers || {})) {
    if (value) headers.set(key.toLowerCase(), String(value));
  }
  const url = event.rawUrl || `https://localhost${event.path || '/'}`;
  const request = new Request(url, { method: event.httpMethod || 'POST', headers });
  const state = await clerk.authenticateRequest(request, { secretKey: secret });
  if (!state.isSignedIn) {
    return { ok: false, statusCode: 401, error: 'Sign in to continue.', code: 'SIGN_IN_REQUIRED' };
  }
  const auth = state.toAuth();
  const userId = auth.userId;
  if (!userId) {
    return { ok: false, statusCode: 401, error: 'Sign in to continue.', code: 'SIGN_IN_REQUIRED' };
  }
  const user = await clerk.users.getUser(userId);
  const primary = user.emailAddresses.find((a) => a.id === user.primaryEmailAddressId);
  const email = primary?.emailAddress?.toLowerCase().trim();
  if (!email) {
    return { ok: false, statusCode: 403, error: 'Verify your email to continue.', code: 'EMAIL_VERIFICATION_REQUIRED' };
  }
  return { ok: true, email, userId };
}

module.exports = {
  signDealAccessToken,
  signLoginTicket,
  buildQpoUrl,
  verifyDealAccessToken,
  verifyLegacyDealAccessToken,
  verifyLoginTicket,
  linkGraceActive,
  linkGraceConfig,
  MAX_GRACE_DURATION_SEC,
  hubspotGateSatisfied,
  signHomeownerAuthCookie,
  authorizeDealRead,
  authorizeHomeownerZip,
  authenticateArchitectFromEvent,
  homeownerOwnsDeal,
  readHomeownerCreds,
  normEmail,
};