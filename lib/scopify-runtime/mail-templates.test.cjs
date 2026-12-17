const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.SCOPIFY_EXTERNAL_ACTIONS = 'disabled';
process.env.DISABLE_CRON = '1';
process.env.STRIPE_MODE = 'test';
process.env.SCOPIFY_LINK_SECRET = 'zzqa-snapshot-link-secret';

const { renderTemplate, listTemplateNames } = require('./sites/backend/netlify/functions/send-notification.js');
const { homeownerPath } = require('./access-links.cjs');

const DEAL = 'zzqa-deal-9001';
const CLONE = 'zzqa-clone-9002';
const EMAIL = 'zzqa+homeowner@example.com';
const ARCHITECT_EMAIL = 'zzqa.architect.north@example.com';
const snapDir = path.join(__dirname, 'mail-snapshots');

function normalize(html) {
  return html
    .replace(/([?&])t=[^"'&\s]+/g, '$1t=SIGNED')
    .replace(/(t%3D)[^"'&\s%]+/gi, '$1SIGNED');
}

function recordLinks(html) {
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map(match => match[1]);
  const found = [];
  for (const href of hrefs) {
    let decoded = href;
    try { decoded = decodeURIComponent(href); } catch { decoded = href; }
    const candidates = [href];
    const embedded = decoded.match(/https:\/\/(?:app|os|beta)\.scopifyapp\.com[^\s"'<>]*/g) || [];
    candidates.push(...embedded);
    for (const url of candidates) {
      if (!/https:\/\/(?:app|os|beta)\.scopifyapp\.com/.test(url)) continue;
      found.push(url);
    }
  }
  return found;
}

test('every transactional template snapshot uses signed record links', () => {
  const contractUrl = `https://app.scopifyapp.com${homeownerPath('contract', { dealId: CLONE, email: EMAIL })}`;
  const data = {
    firstName: 'ZZQA',
    architectFirstName: 'ZZQA',
    architectName: 'ZZQA North',
    architectFirm: 'ZZQA North Studio',
    homeownerName: 'ZZQA TestHomeowner',
    homeownerAddress: '1 ZZQA Test Lane, Montclair, NJ',
    homeownerPhone: '5555550199',
    qpoDealId: DEAL,
    cloneDealId: CLONE,
    zip: '07042',
    last4: '0199',
    otherArchitectCount: 2,
    remainingCount: 1,
    expiresAt: '2026-06-20T18:00:00.000Z',
    expiryLabel: 'Saturday, Jun 20 at 2pm ET',
    hoursLeft: 12,
    consultDate: 'Monday, Jun 15',
    consultTime: '2:00pm',
    consultType: 'video',
    dateLabel: 'Monday, Jun 15',
    timeLabel: '2:00pm',
    timeZone: 'America/New_York',
    startAt: '2026-06-15T18:00:00.000Z',
    endAt: '2026-06-15T19:00:00.000Z',
    retainer: '$2,500',
    note: 'Please keep the original stair.',
    commentBody: 'Can the kitchen stay where it is?',
    reason: 'Timing',
    hadContract: false,
    fitSentence: 'ZZQA North Studio takes on renovation projects in your budget range.',
    roundsUsed: 1,
    maxIssues: 3,
    cosignerName: '',
    nameCorrected: false,
    paymentUrl: 'https://pay.example.com/zzqa-retainer',
    contractUrl,
    joinUrl: 'https://example.com/zzqa-room',
    holdFailed: false,
    holdCharged: false,
    canStillChange: true,
    secondChanceUntil: 'Friday, Jun 19',
    creditApplies: false,
    feeApplies: false,
    auto: false,
    light: 'yellow',
    trigger: 'window',
    finalNotice: false,
    awaitingArchitect: false,
    commentsOutstanding: 1,
    onsiteHeldAt: '2026-06-10T18:00:00.000Z',
    preparingExpiresAt: '2026-06-18T18:00:00.000Z',
  };
  const names = listTemplateNames();
  assert.ok(names.length >= 60, `expected the transactional set, got ${names.length}`);
  if (process.env.UPDATE_SNAPSHOTS === '1') fs.mkdirSync(snapDir, { recursive: true });
  for (const name of names) {
    const built = renderTemplate(name, data);
    assert.equal(typeof built.subject, 'string', name);
    assert.equal(typeof built.html, 'string', name);
    const links = recordLinks(built.html);
    assert.ok(links.length > 0, `${name} has no record link`);
    for (const url of links) {
      const pathOnly = url.split('?')[0];
      if (/\/brand\//.test(pathOnly) || /\.(png|jpe?g|webp|gif|svg)$/i.test(pathOnly)) continue;
      assert.match(url, /[?&]t=/, `${name} record link is not signed: ${url}`);
      assert.equal(url.includes(DEAL), false, `${name} raw deal id in ${url}`);
      assert.equal(url.includes(CLONE), false, `${name} raw clone id in ${url}`);
      assert.equal(url.toLowerCase().includes(EMAIL), false, `${name} email in ${url}`);
      assert.equal(url.toLowerCase().includes(ARCHITECT_EMAIL), false, `${name} architect email in ${url}`);
    }
    const hrefs = [...built.html.matchAll(/href="([^"]*)"/g)].map(match => match[1]);
    for (const href of hrefs) {
      const lower = href.toLowerCase();
      assert.equal(lower.includes(EMAIL.toLowerCase()), false, `${name} homeowner email in href ${href}`);
      assert.equal(lower.includes(ARCHITECT_EMAIL.toLowerCase()), false, `${name} architect email in href ${href}`);
    }
    const file = path.join(snapDir, `${name}.snap.html`);
    const body = `Subject: ${built.subject}\n\n${normalize(built.html)}\n`;
    if (process.env.UPDATE_SNAPSHOTS === '1') fs.writeFileSync(file, body);
    assert.equal(fs.existsSync(file), true, `missing snapshot ${name}`);
    assert.equal(fs.readFileSync(file, 'utf8'), body, `snapshot drifted for ${name}`);
  }
});
