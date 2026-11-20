const crypto = require('node:crypto');

const DEFAULT_LINK_TTL_SEC = 90 * 24 * 60 * 60;

function linkSecret() {
  return process.env.QPO_LINK_SECRET || '';
}

function nowSec() {
  return Math.floor(Date.now() / 1000);
}

function signDealAccessToken(dealId, opts = {}) {
  const secret = linkSecret();
  if (!secret || !dealId) return null;
  const exp = opts.exp ?? nowSec() + (opts.ttlSec ?? DEFAULT_LINK_TTL_SEC);
  const payload = `${String(dealId)}.${exp}`;
  const dealSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return { dealExp: String(exp), dealSig };
}

function buildQpoUrl(baseUrl, dealId) {
  const token = signDealAccessToken(dealId);
  const u = new URL(baseUrl);
  u.searchParams.set('dealId', String(dealId));
  if (token) {
    u.searchParams.set('dealExp', token.dealExp);
    u.searchParams.set('dealSig', token.dealSig);
  }
  return u.toString();
}

function verifyDealAccessToken(dealId, dealSig, dealExp) {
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

function linkGraceActive() {
  const until = parseInt(process.env.QPO_LINK_GRACE_UNTIL || '0', 10);
  return Number.isFinite(until) && until > 0 && nowSec() < until;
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

async function authorizeDealRead(query, dealId, hubspotClient) {
  if (!dealId) return authFailure(400, 'Missing dealId', 'DEAL_ID_REQUIRED');

  const dealSig = query.dealSig || query.sig;
  const dealExp = query.dealExp || query.exp;
  if (verifyDealAccessToken(dealId, dealSig, dealExp)) {
    return { ok: true, via: 'link-token' };
  }

  const { email, phoneLast4 } = readHomeownerCreds(query);
  if (email && phoneLast4) {
    try {
      if (await homeownerOwnsDeal(hubspotClient, dealId, email, phoneLast4)) {
        return { ok: true, via: 'homeowner-session' };
      }
    } catch (error) {
      console.error('authorizeDealRead ownership check failed:', error.message);
      return authFailure(503, 'Unable to verify access. Please try again.', 'OWNERSHIP_CHECK_FAILED');
    }
    return authFailure(401, 'Sign in with the email and phone used for this Project Outline.', 'DEAL_ACCESS_DENIED');
  }

  if (linkGraceActive()) {
    return { ok: true, via: 'grace' };
  }

  return authFailure(
    401,
    'Sign in at myScopify or open a current project link from your email.',
    'DEAL_ACCESS_REQUIRED',
  );
}

async function authorizeHomeownerZip(query, zip, hubspotClient) {
  const { email, phoneLast4 } = readHomeownerCreds(query);
  if (!email || !/^\d{4}$/.test(phoneLast4)) {
    return authFailure(401, 'Sign in to view designers for your area.', 'HOMEOWNER_AUTH_REQUIRED');
  }
  const searchRes = await hubspotClient.crm.contacts.searchApi.doSearch({
    filterGroups: [{ filters: [{ propertyName: 'email', operator: 'EQ', value: email }] }],
    properties: ['phone'],
    limit: 1,
  });
  const contact = searchRes.results?.[0];
  if (!contact) return authFailure(401, 'No account found for that email.', 'DEAL_ACCESS_DENIED');
  const storedPhone = String(contact.properties?.phone || '').replace(/\D/g, '');
  if (storedPhone.slice(-4) !== phoneLast4) {
    return authFailure(401, 'Phone verification failed.', 'DEAL_ACCESS_DENIED');
  }
  const dealsRes = await hubspotClient.crm.deals.searchApi.doSearch({
    filterGroups: [{
      filters: [
        { propertyName: 'qpo_homeowner_email', operator: 'EQ', value: email },
        { propertyName: 'qpo_homeowner_zip', operator: 'EQ', value: zip },
      ],
    }],
    properties: ['qpo_homeowner_zip'],
    limit: 1,
  });
  if (!(dealsRes.results || []).length) {
    return authFailure(403, 'No project found for this ZIP on your account.', 'ZIP_MISMATCH');
  }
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
  buildQpoUrl,
  verifyDealAccessToken,
  linkGraceActive,
  authorizeDealRead,
  authorizeHomeownerZip,
  authenticateArchitectFromEvent,
  homeownerOwnsDeal,
  readHomeownerCreds,
};