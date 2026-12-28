'use strict';

const { describe, test, beforeEach } = require('node:test'); // pragma: allowlist secret
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const funnel = require('./funnel-experiment.cjs');
const config = require('./funnel-test1.config.cjs'); // pragma: allowlist secret

beforeEach(() => {
  funnel.resetMemoryStore();
  delete process.env.DATABASE_URL;
});

function reqWith({ cookie = '', query = {} } = {}) {
  return { headers: { cookie }, query };
}

describe('funnel test 1 assignment', () => { // pragma: allowlist secret
  test('10,000 simulated assignments split within 2% of 50/50', () => { // pragma: allowlist secret
    let control = 0;
    for (let i = 0; i < 10000; i++) {
      if (funnel.assignArmRandom() === 'control') control += 1;
    }
    const share = control / 10000;
    assert.ok(Math.abs(share - 0.5) <= 0.02, `control share ${share}`);
  });

  test('the same visitor keeps the same arm across reloads', () => { // pragma: allowlist secret
    const first = funnel.resolveAssignment(reqWith(), { assignIfMissing: true, random: () => 0.1 });
    assert.equal(first.arm, 'control');
    const cookie = funnel.assignmentCookies(first).map((row) => row.split(';')[0]).join('; ');
    const second = funnel.resolveAssignment(reqWith({ cookie }), { assignIfMissing: true, random: () => 0.9 });
    assert.equal(second.arm, 'control');
    assert.equal(second.visitorId, first.visitorId);
  });

  test('?variant= forces an arm and flags the visit qa', () => { // pragma: allowlist secret
    const forced = funnel.resolveAssignment(reqWith({ query: { variant: 'challenger' } }));
    assert.equal(forced.arm, 'challenger');
    assert.equal(forced.qa, true);
  });
});

describe('funnel test 1 events and leads', () => { // pragma: allowlist secret
  test('records events without PII fields', async () => { // pragma: allowlist secret
    const assignment = { visitorId: 'a'.repeat(32), arm: 'control', qa: false, utm: { utm_source: 'qa' } };
    const row = funnel.sanitizeEvent({ event: 'visit' }, assignment);
    await funnel.recordEvent(row);
    const stored = await funnel.loadEvents();
    assert.equal(stored.length, 1);
    assert.equal(stored[0].event, 'visit');
    assert.equal(stored[0].arm, 'control');
    assert.equal(stored[0].utm_source, 'qa');
    const blob = JSON.stringify(stored[0]);
    assert.equal(/email|phone|mobile|fullName|zipCode/i.test(blob), false); // pragma: allowlist secret
    assert.throws(() => funnel.sanitizeEvent({ event: 'visit', email: 'zzqa@example.com' }, assignment), /PII/);
  });

  test('UTMs land on the sandbox lead record', async () => { // pragma: allowlist secret
    const assignment = {
      visitorId: 'b'.repeat(32),
      arm: 'challenger',
      qa: true,
      utm: {
        utm_source: 'newsletter',
        utm_medium: 'email',
        utm_campaign: 'test1', // pragma: allowlist secret
        utm_content: 'hero',
        utm_term: 'outline',
      },
    };
    const lead = await funnel.recordLead({
      fullName: 'ZZQA Homeowner',
      zip: '07042',
      email: 'zzqa+funnel@example.com',
      mobile: '2015550199',
    }, assignment);
    assert.equal(lead.crm, 'sandbox-local');
    assert.equal(lead.utm_source, 'newsletter');
    assert.equal(lead.utm_medium, 'email');
    assert.equal(lead.utm_campaign, 'test1'); // pragma: allowlist secret
    assert.equal(lead.utm_content, 'hero');
    assert.equal(lead.utm_term, 'outline');
    const events = await funnel.loadEvents();
    assert.equal(events.length, 0);
  });
});

describe('funnel test 1 scoreboard guardrail', () => { // pragma: allowlist secret
  function seedArm(arm, visitors, gates) {
    const rows = [];
    for (let i = 0; i < visitors; i++) {
      rows.push({
        arm, event: 'visit', visitorId: `${arm}-v-${i}`, qa: false,
        utm_source: null, timestamp: new Date().toISOString(),
      });
    }
    for (let i = 0; i < gates; i++) {
      rows.push({
        arm, event: 'gate_submit', visitorId: `${arm}-v-${i}`, qa: false,
        utm_source: null, timestamp: new Date().toISOString(),
      });
    }
    funnel.seedMemoryEvents(rows);
  }

  test('shows Not enough data yet when counts are below the guardrail', async () => { // pragma: allowlist secret
    seedArm('control', 40, 8);
    seedArm('challenger', 40, 20);
    const data = await funnel.scoreboardData({ includeQa: false });
    assert.equal(data.guardrail.status, 'not-enough');
    assert.equal(data.guardrail.message, 'Not enough data yet');
    assert.equal(data.guardrail.winner, null);
    assert.equal(data.arms.control.costPerLead, null);
  });

  test('declares a winner only after counts and a significant z-test', async () => { // pragma: allowlist secret
    seedArm('control', 200, 20);
    seedArm('challenger', 200, 80);
    const data = await funnel.scoreboardData({ includeQa: false });
    assert.equal(data.guardrail.status, 'winner');
    assert.equal(data.guardrail.winner, 'challenger');
    assert.ok(data.guardrail.pValue < 0.05);
  });

  test('QA visits are excluded unless includeQa is set', async () => { // pragma: allowlist secret
    funnel.seedMemoryEvents([
      { arm: 'control', event: 'visit', visitorId: 'qa1', qa: true },
      { arm: 'control', event: 'visit', visitorId: 'live1', qa: false },
    ]);
    const hidden = await funnel.scoreboardData({ includeQa: false });
    const shown = await funnel.scoreboardData({ includeQa: true });
    assert.equal(hidden.arms.control.visitors, 1);
    assert.equal(shown.arms.control.visitors, 2);
  });
});

describe('funnel test 1 config and landing copy', () => { // pragma: allowlist secret
  test('each arm reads gate placement, fields, proof band, and geo eyebrow from config', () => { // pragma: allowlist secret
    assert.equal(config.arms.control.gatePlacement, 'screen1');
    assert.equal(config.arms.challenger.gatePlacement, 'step8');
    assert.deepEqual(config.arms.control.gateFields, ['fullName', 'zip', 'email', 'mobile']);
    assert.equal(config.arms.control.proofBand, false);
    assert.equal(config.arms.challenger.proofBand, true);
    assert.equal(config.arms.control.geoEyebrow, false);
    assert.equal(config.host.zipLabels.join(','), '070,074,075,076,078,079');
  });

  test('challenger proof band reuses Landing B testimonials and the 07043 caption', () => { // pragma: allowlist secret
    const html = fs.readFileSync(path.join(__dirname, 'sites/homeowner/index.html'), 'utf8');
    assert.match(html, /n: 'Lisa G\.'/);
    assert.match(html, /n: 'Katie I\.'/);
    assert.match(html, /n: 'Mary M\.'/);
    const captions = html.match(/A sample outline for a [^<]+ ZIP 07043, priced room by room\./g) || [];
    assert.equal(captions.length, 2);
    assert.equal(captions[0], captions[1]);
    assert.match(html, /Start your project with /);
    assert.match(html, /Powered by <b>Scopify/);
  });
});

describe('funnel test 1 http routes', () => { // pragma: allowlist secret
  test('traffic link sets a sticky arm cookie and the entry page is white-label', async () => { // pragma: allowlist secret
    const { createHomeownerApp } = require('./index.cjs');
    const app = await createHomeownerApp();
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address();
    try {
      const go = await fetch(`http://127.0.0.1:${port}/go/sweebe?variant=control&utm_source=qa&utm_medium=test`, { redirect: 'manual' }); // pragma: allowlist secret
      assert.equal(go.status, 302);
      const cookies = go.headers.getSetCookie ? go.headers.getSetCookie() : [go.headers.get('set-cookie')];
      const cookieHeader = cookies.map((row) => String(row).split(';')[0]).join('; ');
      assert.match(cookieHeader, /sft1_arm=control/);
      const page = await fetch(`http://127.0.0.1:${port}/wl/sweebe?variant=control`, { headers: { cookie: cookieHeader } });
      const html = await page.text();
      assert.equal(page.status, 200);
      assert.match(html, /SCOPIFY_FUNNEL/);
      assert.match(html, /scopify.sweebearchitecture.com/);
      const home = await fetch(`http://127.0.0.1:${port}/`);
      const homeHtml = await home.text();
      assert.equal(homeHtml.includes('window.SCOPIFY_FUNNEL='), false);
      assert.match(homeHtml, /Start with your goals|Tell us how you want to live/);
      const score = await fetch(`http://127.0.0.1:${port}/scoreboard`);
      assert.equal(score.status, 200);
      assert.match(await score.text(), /noindex/);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
