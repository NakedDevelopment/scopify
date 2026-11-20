const test = require('node:test');
const assert = require('node:assert/strict');
const {
  signDealAccessToken,
  verifyDealAccessToken,
  verifyLegacyDealAccessToken,
  linkGraceActive,
  linkGraceConfig,
  authorizeDealRead,
  hubspotGateSatisfied,
  signLoginTicket,
  verifyLoginTicket,
  MAX_GRACE_DURATION_SEC,
  homeownerOwnsDeal,
} = require('./deal-access.cjs');
const { createHubspotMock } = require('./hubspot-mock.cjs');
const { clientIpFromEvent } = require('./homeowner-auth-limit.cjs');

test('deal access token is bound to deal id and email', () => {
  const old = process.env.QPO_LINK_SECRET;
  process.env.QPO_LINK_SECRET = 'test-secret-for-deal-links';
  try {
    const email = 'owner@example.com';
    const { dealSig, dealExp } = signDealAccessToken('373074787006', { email, exp: 9_999_999_999 });
    assert.ok(verifyDealAccessToken('373074787006', dealSig, dealExp, email));
    assert.equal(verifyDealAccessToken('373074787006', dealSig, dealExp, 'other@example.com'), false);
    assert.equal(verifyDealAccessToken('other', dealSig, dealExp, email), false);
  } finally {
    if (old === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = old;
  }
});

test('login ticket verifies email and phone last four', () => {
  const old = process.env.QPO_LINK_SECRET;
  process.env.QPO_LINK_SECRET = 'login-ticket-secret';
  try {
    const { loginSig, loginExp } = signLoginTicket('owner@example.com', '0199', { exp: 9_999_999_999 });
    assert.ok(verifyLoginTicket('owner@example.com', '0199', loginSig, loginExp));
    assert.equal(verifyLoginTicket('owner@example.com', '9999', loginSig, loginExp), false);
  } finally {
    if (old === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = old;
  }
});

test('hubspotGateSatisfied accepts login ticket before HubSpot', () => {
  const old = process.env.QPO_LINK_SECRET;
  process.env.QPO_LINK_SECRET = 'gate-secret';
  try {
    const ticket = signLoginTicket('a@b.com', '1234', { exp: 9_999_999_999 });
    const gate = hubspotGateSatisfied({}, {
      email: 'a@b.com',
      phoneLast4: '1234',
      loginSig: ticket.loginSig,
      loginExp: ticket.loginExp,
    }, {});
    assert.equal(gate.ok, true);
    assert.equal(hubspotGateSatisfied({}, { email: 'a@b.com', phoneLast4: '1234' }, {}).ok, false);
  } finally {
    if (old === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = old;
  }
});

test('authorizeDealRead rejects token with mismatched email', async () => {
  const oldSecret = process.env.QPO_LINK_SECRET;
  process.env.QPO_LINK_SECRET = 'mismatch-secret';
  delete process.env.QPO_LINK_GRACE_UNTIL;
  try {
    const email = 'owner@example.com';
    const { dealSig, dealExp } = signDealAccessToken('99', { email, exp: 9_999_999_999 });
    const denied = await authorizeDealRead({
      dealSig,
      dealExp,
      email: 'attacker@example.com',
      phoneLast4: '1234',
    }, '99', createHubspotMock(), {});
    assert.equal(denied.ok, false);
    assert.equal(denied.code, 'SIGN_IN_FAILED');
  } finally {
    if (oldSecret === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = oldSecret;
  }
});

test('authorizeDealRead grace does not allow bare dealId', async () => {
  const oldSecret = process.env.QPO_LINK_SECRET;
  const oldGrace = process.env.QPO_LINK_GRACE_UNTIL;
  const oldFrom = process.env.QPO_LINK_GRACE_FROM;
  process.env.QPO_LINK_SECRET = 'grace-secret';
  const now = Math.floor(Date.now() / 1000);
  process.env.QPO_LINK_GRACE_FROM = String(now);
  process.env.QPO_LINK_GRACE_UNTIL = String(now + 3600);
  try {
    const denied = await authorizeDealRead({ dealId: '1' }, '1', createHubspotMock(), {});
    assert.equal(denied.ok, false);
    assert.equal(linkGraceActive(), true);
  } finally {
    if (oldSecret === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = oldSecret;
    if (oldGrace === undefined) delete process.env.QPO_LINK_GRACE_UNTIL;
    else process.env.QPO_LINK_GRACE_UNTIL = oldGrace;
    if (oldFrom === undefined) delete process.env.QPO_LINK_GRACE_FROM;
    else process.env.QPO_LINK_GRACE_FROM = oldFrom;
  }
});

test('legacy token allowed only under grace with matching ownership', async () => {
  const oldSecret = process.env.QPO_LINK_SECRET;
  const oldGrace = process.env.QPO_LINK_GRACE_UNTIL;
  const oldFrom = process.env.QPO_LINK_GRACE_FROM;
  process.env.QPO_LINK_SECRET = 'legacy-grace';
  const now = Math.floor(Date.now() / 1000);
  process.env.QPO_LINK_GRACE_FROM = String(now);
  process.env.QPO_LINK_GRACE_UNTIL = String(now + 3600);
  try {
    const dealId = '55';
    const exp = String(9_999_999_999);
    const crypto = require('node:crypto');
    const payload = `${dealId}.${exp}`;
    const dealSig = crypto.createHmac('sha256', process.env.QPO_LINK_SECRET).update(payload).digest('base64url');
    const hub = createHubspotMock({
      deals: {
        55: { qpo_homeowner_email: 'owner@example.com', qpo_homeowner_phone: '5550000199' },
      },
    });
    const ok = await authorizeDealRead({
      dealSig,
      dealExp: exp,
      email: 'owner@example.com',
      phoneLast4: '0199',
    }, dealId, hub, {});
    assert.equal(ok.ok, true);
    assert.equal(ok.via, 'grace-legacy-token');
    assert.ok(verifyLegacyDealAccessToken(dealId, dealSig, exp));
  } finally {
    if (oldSecret === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = oldSecret;
    if (oldGrace === undefined) delete process.env.QPO_LINK_GRACE_UNTIL;
    else process.env.QPO_LINK_GRACE_UNTIL = oldGrace;
    if (oldFrom === undefined) delete process.env.QPO_LINK_GRACE_FROM;
    else process.env.QPO_LINK_GRACE_FROM = oldFrom;
  }
});

test('grace window longer than seven days is disabled', () => {
  const oldUntil = process.env.QPO_LINK_GRACE_UNTIL;
  const oldFrom = process.env.QPO_LINK_GRACE_FROM;
  const now = Math.floor(Date.now() / 1000);
  process.env.QPO_LINK_GRACE_FROM = String(now);
  process.env.QPO_LINK_GRACE_UNTIL = String(now + MAX_GRACE_DURATION_SEC + 60);
  try {
    assert.equal(linkGraceConfig().active, false);
  } finally {
    if (oldUntil === undefined) delete process.env.QPO_LINK_GRACE_UNTIL;
    else process.env.QPO_LINK_GRACE_UNTIL = oldUntil;
    if (oldFrom === undefined) delete process.env.QPO_LINK_GRACE_FROM;
    else process.env.QPO_LINK_GRACE_FROM = oldFrom;
  }
});

test('homeownerOwnsDeal blocks revise when phone last4 does not match deal', async () => {
  const hub = createHubspotMock({
    deals: {
      9: { qpo_homeowner_email: 'owner@example.com', qpo_homeowner_phone: '5550001234' },
    },
  });
  assert.equal(await homeownerOwnsDeal(hub, '9', 'owner@example.com', '1234'), true);
  assert.equal(await homeownerOwnsDeal(hub, '9', 'owner@example.com', '9999'), false);
});

test('clientIpFromEvent prefers platform headers over spoofed XFF', () => {
  const ip = clientIpFromEvent({
    headers: {
      'x-forwarded-for': '1.2.3.4, 198.51.100.9',
      'client-ip': '203.0.113.10',
    },
  });
  assert.equal(ip, '203.0.113.10');
  const fallback = clientIpFromEvent({
    headers: { 'x-forwarded-for': '10.0.0.1, 198.51.100.44' },
  });
  assert.equal(fallback, '198.51.100.44');
});