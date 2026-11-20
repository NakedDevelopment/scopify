const test = require('node:test');
const assert = require('node:assert/strict');
const {
  signDealAccessToken,
  verifyDealAccessToken,
  linkGraceActive,
  authorizeDealRead,
} = require('./deal-access.cjs');

test('deal access token signs and verifies', () => {
  const old = process.env.QPO_LINK_SECRET;
  process.env.QPO_LINK_SECRET = 'test-secret-for-deal-links';
  try {
    const { dealSig, dealExp } = signDealAccessToken('373074787006', { exp: 9_999_999_999 });
    assert.ok(verifyDealAccessToken('373074787006', dealSig, dealExp));
    assert.equal(verifyDealAccessToken('373074787006', dealSig, '1'), false);
    assert.equal(verifyDealAccessToken('other', dealSig, dealExp), false);
  } finally {
    if (old === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = old;
  }
});

test('authorizeDealRead requires creds, token, or grace', async () => {
  const oldSecret = process.env.QPO_LINK_SECRET;
  const oldGrace = process.env.QPO_LINK_GRACE_UNTIL;
  delete process.env.QPO_LINK_SECRET;
  delete process.env.QPO_LINK_GRACE_UNTIL;
  try {
    const denied = await authorizeDealRead({}, '1', null);
    assert.equal(denied.ok, false);
    assert.equal(denied.statusCode, 401);
    assert.equal(denied.code, 'SIGN_IN_FAILED');
    process.env.QPO_LINK_GRACE_UNTIL = String(Math.floor(Date.now() / 1000) + 3600);
    const grace = await authorizeDealRead({}, '1', null);
    assert.equal(grace.ok, true);
    assert.equal(grace.via, 'grace');
  } finally {
    if (oldSecret === undefined) delete process.env.QPO_LINK_SECRET;
    else process.env.QPO_LINK_SECRET = oldSecret;
    if (oldGrace === undefined) delete process.env.QPO_LINK_GRACE_UNTIL;
    else process.env.QPO_LINK_GRACE_UNTIL = oldGrace;
  }
});

test('linkGraceActive respects QPO_LINK_GRACE_UNTIL', () => {
  const old = process.env.QPO_LINK_GRACE_UNTIL;
  try {
    process.env.QPO_LINK_GRACE_UNTIL = String(Math.floor(Date.now() / 1000) + 60);
    assert.equal(linkGraceActive(), true);
    process.env.QPO_LINK_GRACE_UNTIL = '1';
    assert.equal(linkGraceActive(), false);
  } finally {
    if (old === undefined) delete process.env.QPO_LINK_GRACE_UNTIL;
    else process.env.QPO_LINK_GRACE_UNTIL = old;
  }
});