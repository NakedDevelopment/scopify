const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_MAILER = 'outbox';
process.env.SCOPIFY_OUTBOX_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'scopify-outbox-'));
process.env.SCOPIFY_CRM_MODE = 'sandbox-fake';
delete process.env.HUBSPOT_SANDBOX_TOKEN;

const { sendMail, clearOutbox, listMessages, getReasons, setConnector, findDirectSends, repoRoots, scanSource } = require('./mailer.cjs');
const { resetSandboxStore } = require('./sandbox-store.cjs');

describe('mailer', { concurrency: 1 }, () => {
test('ZZQA generate-report, send and accept stores outbox messages and does not call the connector', async () => {
  clearOutbox();
  resetSandboxStore();
  const hubspot = require('./hubspot.cjs');
  const client = new hubspot.Client({});
  for (const id of ['zzqa-deal-home', 'zzqa-lead-north']) {
    await client.crm.deals.basicApi.update(id, {
      properties: { qpo_homeowner_email: 'zzqa+parked@example.com', qpo_homeowner_zip: '00000' },
    });
  }
  let calls = 0;
  setConnector(() => { calls += 1; throw new Error('connector invoked'); });
  const ScopifyData = require('./sites/backend/netlify/functions/scopify-data-additions.js');
  const room = ScopifyData.activities.COOKING.rooms.find(item => item.id === 'kitchen');
  const generate = require('./sites/backend/netlify/functions/generate-report.js');
  const email = 'zzqa+homeowner@example.com';
  const generated = await generate.handler({
    httpMethod: 'POST',
    headers: { origin: 'http://127.0.0.1' },
    body: JSON.stringify({
      schemaVersion: 2,
      email,
      formData: {
        schemaVersion: 2,
        fullName: 'ZZQA TestHomeowner',
        email,
        zipCode: '07042',
        cellPhone: '5555550199',
        goalTags: ['open-concept-living', 'working-kitchen'],
        spaces: [{
          uid: 's1', activity: 'COOKING', roomId: 'kitchen', mode: 'renovation',
          floor: '1st', finish: 'Good', intensity: 'Full Gut / From Scratch',
          selections: room.starterBasket.map(item => ({ tier: item.tier, id: item.id, qty: Number(item.qty) || 1 })),
        }],
        upgrades: [],
      },
    }),
  });
  const generatedBody = JSON.parse(generated.body);
  assert.equal(generated.statusCode, 200, generated.body);
  const match = require('./sites/backend/netlify/functions/match-architects.js');
  const linkToken = new URL(generatedBody.qpoUrl, 'http://127.0.0.1').searchParams.get('t');
  const matched = await match.handler({
    httpMethod: 'GET',
    headers: { origin: 'http://127.0.0.1' },
    queryStringParameters: { dealId: generatedBody.dealId, zip: '07042', email, t: linkToken },
  });
  const matchedBody = JSON.parse(matched.body);
  assert.equal(matched.statusCode, 200, matched.body);
  const send = require('./sites/backend/netlify/functions/send-qpo.js');
  const sent = await send.handler({
    httpMethod: 'POST',
    headers: { origin: 'http://127.0.0.1' },
    body: JSON.stringify({
      dealId: generatedBody.dealId,
      address: '1 ZZQA Test Lane',
      city: 'Montclair',
      architects: matchedBody.architects.slice(0, 1).map(architect => ({ id: architect.id })),
    }),
  });
  assert.equal(sent.statusCode, 200, sent.body);
  const accept = require('./sites/backend/netlify/functions/sandbox-accept-qpo.js');
  const accepted = await accept.handler({
    httpMethod: 'POST',
    headers: {},
    body: JSON.stringify({ sourceDealId: generatedBody.dealId }),
  });
  assert.equal(accepted.statusCode, 200, accepted.body);
  const templates = listMessages().map(row => row.template).sort();
  assert.ok(templates.includes('homeowner-welcome'), templates.join(','));
  assert.ok(templates.includes('architect-new-qpo'), templates.join(','));
  assert.ok(templates.includes('homeowner-accepted'), templates.join(','));
  assert.equal(calls, 0);
  const welcome = listMessages().find(row => row.template === 'homeowner-welcome');
  assert.match(welcome.html, /[?&]t=/);
  assert.equal(welcome.html.includes(`dealId=${generatedBody.dealId}`), false);
});

test('allowlist-send blocks a recipient outside MAIL_ALLOWED_PATTERN and live mode throws', async () => {
  const saved = {
    mailer: process.env.SCOPIFY_MAILER,
    external: process.env.SCOPIFY_EXTERNAL_ACTIONS,
    pattern: process.env.MAIL_ALLOWED_PATTERN,
  };
  let calls = 0;
  setConnector(() => { calls += 1; return { messageId: 'stub' }; });
  process.env.SCOPIFY_MAILER = 'allowlist-send';
  process.env.SCOPIFY_EXTERNAL_ACTIONS = 'enabled';
  process.env.MAIL_ALLOWED_PATTERN = '@example.com';
  const blocked = await sendMail({ to: 'person@gmail.com', subject: 'no', html: '<p>no</p>' });
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.delivered, false);
  assert.equal(calls, 0);
  assert.match(getReasons().at(-1).reason, /MAIL_ALLOWED_PATTERN/);
  const allowed = await sendMail({ to: 'zzqa+homeowner@example.com', subject: 'yes', html: '<p>yes</p>' });
  assert.equal(allowed.delivered, true);
  assert.equal(calls, 1);
  process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
  const closed = await sendMail({ to: 'zzqa+homeowner@example.com', subject: 'closed', html: '<p>no</p>' });
  assert.equal(closed.blocked, true);
  assert.equal(calls, 1);
  process.env.SCOPIFY_MAILER = 'live';
  await assert.rejects(
    () => sendMail({ to: 'zzqa+homeowner@example.com', subject: 'live', html: '<p>no</p>' }),
    /not enabled in this build/,
  );
  process.env.SCOPIFY_MAILER = saved.mailer;
  process.env.SCOPIFY_EXTERNAL_ACTIONS = saved.external;
  if (saved.pattern === undefined) delete process.env.MAIL_ALLOWED_PATTERN;
  else process.env.MAIL_ALLOWED_PATTERN = saved.pattern;
  setConnector(null);
});

test('no file outside the mailer sends directly, and a planted send is reported', () => {
  const hits = findDirectSends(repoRoots());
  assert.deepEqual(hits, [], hits.map(hit => `${hit.file}:${hit.line} ${hit.text}`).join('\n'));
  const planted = scanSource('lib/planted-send.js', 'return transporter.' + 'sendMail({ to: "a@b.c" })');
  assert.equal(planted.length, 1);
  assert.equal(planted[0].line, 1);
});
});
