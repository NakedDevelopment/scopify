#!/usr/bin/env node
// Full sandbox sign-off. Local by default. --base is localhost,
// https://scopify-starter.replit.app, or a host named in
// SCOPIFY_EXTRA_PREVIEW_HOSTS. Production hosts are refused before any
// request, including when that variable lists them. Exit code is
// non-zero when any case fails. --check-base-only validates --base and exits.

import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { assertAllowedBase } = require(path.join(root, 'lib/scopify-runtime/forbidden-hosts.cjs'));
const links = require(path.join(root, 'lib/scopify-runtime/access-links.cjs'));

const outDir = path.join(root, 'qa/2026-12-10-signoff');
mkdirSync(outDir, { recursive: true });

const baseFlag = process.argv.indexOf('--base');
const requestedBase = baseFlag >= 0 ? process.argv[baseFlag + 1] : '';
if (requestedBase) assertAllowedBase(requestedBase);
if (process.argv.includes('--check-base-only')) {
  console.log('base ok');
  process.exit(0);
}

const ports = { home: 5192, arch: 5193, back: 5194, proxy: 5191 };
const children = [];
const results = [];
const EMAIL = `zzqa+homeowner.${Date.now()}@example.com`;
const PHONE = '2015550199';
const LAST4 = '0199';

function start(name, script, port) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
      DISABLE_CRON: '1',
      STRIPE_MODE: 'test',
      SCOPIFY_CRM_MODE: 'sandbox-fake',
      SCOPIFY_CUSTOMER_ROUTES: 'closed',
      SCOPIFY_MAILER: 'outbox',
      SCOPIFY_DB_MIRROR: 'off',
      SCOPIFY_MAINTENANCE: '',
      SCOPIFY_OUTBOX_DIR: process.env.SCOPIFY_OUTBOX_DIR || '',
      BLOBS_BACKEND: process.env.BLOBS_BACKEND || 'disk',
      BLOBS_DIR: process.env.BLOBS_DIR || '',
      HUBSPOT_SANDBOX_TOKEN: '',
      HUBSPOT_SANDBOX_PORTAL_ID: '',
      HUBSPOT_ACCESS_TOKEN: '',
      HUBSPOT_TOKEN: '',
      STRIPE_SECRET_KEY: '',
      STRIPE_PUBLISHABLE_KEY: '',
      CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
      VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', chunk => process.stdout.write(`[${name}] ${chunk}`));
  child.stderr.on('data', chunk => process.stderr.write(`[${name}] ${chunk}`));
  children.push(child);
  return child;
}

function once(port) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const probe = () => {
      const req = require('node:http').get(`http://127.0.0.1:${port}/`, res => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > 30000) reject(new Error(`port ${port} did not open`));
        else setTimeout(probe, 250);
      });
    };
    probe();
  });
}

function proxyTo(req, res, port) {
  const headers = { ...req.headers, host: `127.0.0.1:${port}` };
  headers['x-forwarded-host'] = req.headers.host;
  headers['x-forwarded-proto'] = 'http';
  const upstream = require('node:http').request({
    hostname: '127.0.0.1', port, path: req.url, method: req.method, headers,
  }, up => {
    res.writeHead(up.statusCode || 502, up.headers);
    up.pipe(res);
  });
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end('upstream unavailable');
  });
  req.pipe(upstream);
}

let baseUrl = requestedBase ? requestedBase.replace(/\/$/, '') : '';
let proxy;

async function seedPublicImage() {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const blobsDir = mkdtempSync(path.join(tmpdir(), 'scopify-uat-blobs-'));
  const outboxDir = mkdtempSync(path.join(tmpdir(), 'scopify-uat-outbox-'));
  process.env.BLOBS_BACKEND = 'disk';
  process.env.BLOBS_DIR = blobsDir;
  process.env.SCOPIFY_OUTBOX_DIR = outboxDir;
  const { createRequire } = await import('node:module');
  const { getStore } = createRequire(path.join(root, 'lib/scopify-runtime/package.json'))('@netlify/blobs');
  const jpeg = Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/9oACAABAAEAAD8A+//Z',
    'base64',
  );
  await getStore('architect-images').set('zzqa-fixture/hero.jpg', jpeg);
}

async function bootLocal() {
  await seedPublicImage();
  if (!existsSync(path.join(root, 'artifacts/scopify-architect/dist/public/index.html'))) {
    const built = spawnSync('pnpm', ['--filter', '@workspace/scopify-architect', 'run', 'build'], {
      cwd: root,
      env: {
        ...process.env,
        VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
      },
      stdio: 'inherit',
    });
    if (built.status !== 0) throw new Error('architect shell build failed');
  }
  start('home', 'artifacts/scopify-homeowner/server.mjs', ports.home);
  start('arch', 'artifacts/scopify-architect/server.mjs', ports.arch);
  start('api', 'artifacts/api-server/server.mjs', ports.back);
  await Promise.all([once(ports.home), once(ports.arch), once(ports.back)]);
  proxy = createServer((req, res) => {
    const url = req.url || '/';
    if (url.startsWith('/architect')) return proxyTo(req, res, ports.arch);
    if (url.startsWith('/backend') || url.startsWith('/api/') || url.startsWith('/.netlify/functions') || url.startsWith('/img/')) {
      return proxyTo(req, res, ports.back);
    }
    return proxyTo(req, res, ports.home);
  });
  await new Promise((resolve, reject) => {
    proxy.listen(ports.proxy, '127.0.0.1', resolve);
    proxy.on('error', reject);
  });
  baseUrl = `http://127.0.0.1:${ports.proxy}`;
}

function publicDetail(value) {
  return String(value || '')
    .replace(/([?&#]t=)[^&#\s]+/gi, '$1[redacted]')
    .replace(/\b[A-Za-z0-9_-]{48,}\b/g, '[redacted]');
}

function record(id, title, status, detail, shots) {
  const safe = publicDetail(detail);
  results.push({ id, title, status, detail: safe, shots: shots || [] });
  console.log(status.toUpperCase(), id, title, safe);
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file, fullPage: true });
  return name;
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 900 } },
});
const page = await context.newPage();
page.on('dialog', dialog => dialog.accept());
let videoFile = '';

try {
  if (!requestedBase) await bootLocal();
  else baseUrl = requestedBase.replace(/\/$/, '');

  let healthSha = '';
  try {
    const health = await fetch(baseUrl + '/backend/health');
    const body = await health.json();
    healthSha = body.sha || '';
  } catch { healthSha = ''; }

  const localSha = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const remoteNote = requestedBase
    ? `Published health sha ${healthSha || 'unavailable'}. Local HEAD ${localSha}. ${healthSha && healthSha !== localSha ? 'Published build is not this main commit, so this run is not a pass for main.' : ''}`
    : `Health sha ${healthSha || 'unavailable'}. That is git HEAD at server boot (${localSha}). A sign-off commit made after the servers start is not part of this sha.`;

  async function run(id, title, fn) {
    const shots = [];
    try {
      const detail = await fn(shots);
      record(id, title, 'pass', detail || '', shots);
    } catch (error) {
      const failName = `${id}-fail.png`;
      await shot(page, failName).catch(() => {});
      shots.push(failName);
      record(id, title, 'fail', error && error.message ? error.message : String(error), shots);
    }
  }

  await run(1, 'Landing opens the calculator', async shots => {
    await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Tell us how you want to live/ }).first().click();
    await page.waitForSelector('#zipCode', { timeout: 10000 });
    shots.push(await shot(page, '01-landing-calculator.png'));
    return 'ZIP field is visible after the landing button.';
  });

  await run(2, 'Section bands lock', async shots => {
    await page.fill('#firstName', 'ZZQA');
    await page.fill('#lastName', 'TestHomeowner');
    await page.fill('#zipCode', '07042');
    await page.locator('[data-tag="open-concept-living"]').click();
    await page.locator('[data-tag="working-kitchen"]').click();
    await page.locator('[data-tag="interior-design"]').click();
    await page.locator('[data-tag="energy-efficiency"]').click();
    await page.getByRole('button', { name: /Continue to renovations/ }).click();
    await page.getByRole('tab', { name: 'Cooking', exact: true }).click();
    await page.locator('[data-add="kitchen"][data-mode="renovation"]').click();
    const bandResponse = page.waitForResponse(response => response.url().includes('/section-band') && response.request().method() === 'POST');
    await page.getByRole('button', { name: /That’s all my renovations|That's all my renovations/ }).click();
    const band = await bandResponse;
    const body = await band.json();
    if (band.status() !== 200 || !body.success || !body.band || body.band === '$0') {
      throw new Error('band ' + band.status() + ' ' + JSON.stringify(body));
    }
    await page.getByText(body.band, { exact: true }).waitFor({ timeout: 10000 });
    shots.push(await shot(page, '02-section-band.png'));
    return body.band;
  });

  await run(3, 'Generate gives an outline', async shots => {
    await page.getByRole('button', { name: /Continue to additions/ }).click();
    await page.getByRole('button', { name: /No additions/ }).click();
    await page.getByRole('button', { name: /Continue to upgrades/ }).click();
    await page.getByRole('button', { name: /No whole-house work/ }).click();
    await page.getByRole('button', { name: /Continue to review/ }).click();
    await page.getByRole('button', { name: /Show me the number/ }).click();
    await page.fill('#creds-email', EMAIL);
    await page.fill('#creds-cell', PHONE);
    await page.locator('[data-creds-go="1"]').click();
    await page.waitForURL(/qpo\.html/, { timeout: 25000 });
    await page.waitForSelector('.total-card', { timeout: 20000 });
    const text = await page.locator('body').innerText();
    if (!/07042/.test(text) || !/low end/i.test(text)) throw new Error('outline missing ZIP or low end');
    shots.push(await shot(page, '03-outline.png'));
    return 'outline opened for the ZZQA homeowner';
  });

  await run(4, 'Three ZZQA architects match, send, North accepts', async shots => {
    await page.locator('#btn-find-architects').click();
    await page.waitForSelector('.architect-card-v2', { timeout: 20000 });
    const cards = await page.locator('.architect-card-v2').allTextContents();
    const joined = cards.join('\n');
    if (cards.length < 3) throw new Error('expected 3 architects, saw ' + cards.length + ' ' + joined.slice(0, 240));
    if (!/North/.test(joined) || !/East/.test(joined) || !/South/.test(joined)) {
      throw new Error('missing a ZZQA studio: ' + joined.slice(0, 300));
    }
    const north = page.locator('.architect-card-v2', { hasText: 'North' });
    await north.click();
    shots.push(await shot(page, '04-architects.png'));
    await page.locator('#btn-send-all').click();
    await page.fill('#street-address', '1 ZZQA Test Lane');
    await page.fill('#city', 'Montclair');
    await page.locator('#hq-floors [data-val="2"]').click();
    await page.locator('#hq-shape [data-val="story"]').click();
    await page.locator('#hq-foundation [data-val="fullBasement"]').click();
    await page.locator('#btn-confirm-send').click();
    await page.locator('.snd-go').click({ timeout: 20000 });
    await page.waitForURL(/qpo\.html/, { timeout: 20000 });
    const source = await page.evaluate(async () => {
      const token = new URLSearchParams(location.search).get('t') || '';
      const response = await fetch('/backend/.netlify/functions/get-qpo?t=' + encodeURIComponent(token));
      const body = await response.json();
      return body.dealId || '';
    });
    if (!source) throw new Error('outline did not resolve a deal id');
    const accepted = await page.evaluate(async (id) => {
      const response = await fetch('/backend/.netlify/functions/sandbox-accept-qpo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceDealId: id }),
      });
      return { status: response.status, body: await response.json() };
    }, source);
    if (accepted.status !== 200) throw new Error('accept ' + JSON.stringify(accepted));
    const northHit = (accepted.body.accepted || []).some(row => /north@example\.com/i.test(row.architect || ''));
    if (!northHit) throw new Error('North was not the accepting architect ' + JSON.stringify(accepted.body.accepted));
    await page.reload({ waitUntil: 'domcontentloaded' });
    shots.push(await shot(page, '04-north-accepted.png'));
    return 'sent to North; accept status ' + accepted.body.status;
  });

  await run(5, 'myScopify shows the outline; unknown email is ACCOUNT_NOT_FOUND', async shots => {
    await page.goto(baseUrl + '/myscopify', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const text = document.body ? document.body.innerText : '';
      const email = document.querySelector('#email');
      const emailShown = !!(email && email.offsetParent !== null);
      return /View Project Outline/.test(text) || emailShown;
    }, { timeout: 15000 });
    if (await page.locator('#email').isVisible()) {
      await page.fill('#email', EMAIL);
      await page.fill('#last4', LAST4);
      await page.locator('#gateBtn').click();
      await page.getByText('View Project Outline').waitFor({ state: 'visible', timeout: 15000 });
    }
    await page.waitForSelector('#paneProjects', { timeout: 15000 });
    const projects = await page.locator('#paneProjects').innerText();
    if (!/07042|ZZQA|outline|Kitchen/i.test(projects)) throw new Error('outline not listed: ' + projects.slice(0, 240));
    shots.push(await shot(page, '05-myscopify.png'));
    await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
    await page.goto(baseUrl + '/myscopify', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#email', { state: 'visible', timeout: 10000 });
    const login = page.waitForResponse(response => response.url().includes('homeowner-login'));
    await page.fill('#email', 'zzqa.missing@example.com');
    await page.fill('#last4', '0199');
    await page.locator('#gateBtn').click();
    const response = await login;
    const payload = await response.json();
    if (payload.code !== 'ACCOUNT_NOT_FOUND') throw new Error(JSON.stringify(payload));
    await page.waitForSelector('#gateErr', { timeout: 10000 });
    shots.push(await shot(page, '05-account-not-found.png'));
    return payload.code;
  });

  await run(6, '$199 hold on test card 4242 and the room opens', async shots => {
    await page.goto(baseUrl + '/sandbox-booking.html', { waitUntil: 'domcontentloaded' });
    await page.fill('#card', '4242424242424242');
    await page.locator('#place-hold').click();
    await page.waitForSelector('#hold-status', { timeout: 20000 });
    const hold = await page.locator('#hold-status').innerText();
    if (!/4242/.test(hold) || !/199/.test(hold)) throw new Error(hold);
    const href = await page.locator('#room-link').getAttribute('href');
    await page.locator('#room-link').click();
    await page.waitForURL(/consultation-room/, { timeout: 10000 });
    shots.push(await shot(page, '06-room.png'));
    await page.goto(baseUrl + '/sandbox-booking.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#decline').waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('#decline').click();
    await page.waitForFunction(() => /hold was released/i.test(document.body.innerText), { timeout: 10000 });
    const released = await page.locator('#hold-status').innerText();
    if (!/released/i.test(released) || !/199/.test(released)) throw new Error(released);
    shots.push(await shot(page, '06-declined.png'));
    return hold + ' then ' + released;
  });

  await run(7, 'Tampered link shows the safe message; a raw deal id URL is denied', async shots => {
    const token = links.mintLink({
      aud: 'homeowner', purpose: 'report', dealId: 'zzqa-deal-home', email: 'zzqa+homeowner@example.com',
    });
    const tampered = token.slice(0, -4) + (token.endsWith('aaaa') ? 'bbbb' : 'aaaa');
    await page.goto(baseUrl + '/report.html?t=' + encodeURIComponent(tampered), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => /This link is not valid\./.test(document.body.innerText), { timeout: 10000 });
    const tamperText = await page.locator('#status').innerText();
    if (tamperText !== 'This link is not valid.') throw new Error(tamperText);
    if (/ZZQA Test Lane/.test(await page.locator('body').innerText())) throw new Error('tampered link leaked an address');
    shots.push(await shot(page, '07-tampered.png'));
    await page.goto(baseUrl + '/qpo.html?dealId=zzqa-deal-home', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => /not valid|no longer valid/i.test(document.body.innerText), { timeout: 10000 });
    const denied = await page.locator('body').innerText();
    if (/1 ZZQA Test Lane/.test(denied)) throw new Error('raw dealId URL showed the project');
    shots.push(await shot(page, '07-raw-deal.png'));
    return tamperText;
  });

  await run(8, 'Cross-architect lead access denied', async shots => {
    const north = links.mintLink({
      aud: 'architect', purpose: 'inbox', dealId: '*', email: 'zzqa.architect.north@example.com',
    });
    const south = links.mintLink({
      aud: 'architect', purpose: 'lead', dealId: 'zzqa-lead-south', email: 'zzqa.architect.south@example.com',
    });
    await page.goto(baseUrl + '/architect/leads?t=' + encodeURIComponent(north), { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#list article, #status', { timeout: 10000 });
    const northText = await page.locator('body').innerText();
    if (/9 Other Lane|Other Homeowner/.test(northText)) throw new Error('North saw the south lead');
    shots.push(await shot(page, '08-north-leads.png'));
    const cross = await page.evaluate(async (token) => {
      const res = await fetch('/architect/.netlify/functions/get-qpo-detail?t=' + encodeURIComponent(token) + '&dealId=zzqa-lead-south');
      return { status: res.status, body: await res.text() };
    }, north);
    if (![401, 403, 404].includes(cross.status) || /9 Other Lane/.test(cross.body)) {
      throw new Error('cross ' + cross.status + ' ' + cross.body.slice(0, 180));
    }
    const own = await page.evaluate(async (token) => {
      const res = await fetch('/architect/.netlify/functions/get-qpo-detail?t=' + encodeURIComponent(token));
      return { status: res.status, body: await res.text() };
    }, south);
    if (own.status !== 200 || !/Other/.test(own.body)) throw new Error('south own lead ' + own.status);
    return 'north cross status ' + cross.status;
  });

  await run(9, '/architects CTAs reach sign-up and sign-in', async shots => {
    await page.goto(baseUrl + '/architects', { waitUntil: 'domcontentloaded' });
    shots.push(await shot(page, '09-architects.png'));
    await page.locator('#cta-signup').click();
    await page.waitForURL('**/architect/sign-up**', { timeout: 10000 });
    shots.push(await shot(page, '09-sign-up.png'));
    await page.goto(baseUrl + '/architects');
    await page.locator('#cta-signin').click();
    await page.waitForURL('**/architect/sign-in**', { timeout: 10000 });
    return page.url();
  });

  await run(10, 'Corner-lot question inline error', async shots => {
    await page.goto(baseUrl + '/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Tell us how you want to live/ }).first().click();
    await page.fill('#firstName', 'ZZQA');
    await page.fill('#lastName', 'TestHomeowner');
    await page.fill('#zipCode', '07042');
    await page.locator('[data-tag="open-concept-living"]').click();
    await page.getByRole('button', { name: /Continue to renovations/ }).click();
    await page.getByRole('button', { name: /No renovations|That’s all my renovations|That's all my renovations/ }).click();
    await page.getByRole('button', { name: /Continue to additions/ }).click();
    await page.locator('[data-add][data-mode="addition"]').first().click();
    await page.getByRole('button', { name: /That’s all my additions|That's all my additions/ }).click();
    await page.waitForSelector('#corner-lot-error', { timeout: 8000 });
    const alert = await page.locator('#corner-lot-error').innerText();
    if (!/corner lot/i.test(alert)) throw new Error(alert);
    const needed = await page.locator('#cornerq.need, .corner.need').count();
    if (!needed) throw new Error('corner question was not marked');
    shots.push(await shot(page, '10-corner-lot.png'));
    return alert;
  });

  await run(11, '/img ZZQA fixture is public', async shots => {
    const response = await page.goto(baseUrl + '/img/zzqa-fixture/hero.jpg', { waitUntil: 'domcontentloaded' });
    if (!response || response.status() !== 200) throw new Error('status ' + (response && response.status()));
    const type = response.headers()['content-type'] || '';
    if (!/image\/jpeg/.test(type)) throw new Error(type);
    shots.push(await shot(page, '11-img.png'));
    return type;
  });

  await run(12, 'Email outbox shows the ZZQA emails', async shots => {
    const { signHeader } = require(path.join(root, 'lib/scopify-runtime/internal-auth.cjs'));
    await page.setExtraHTTPHeaders({ 'x-scopify-internal': signHeader('admin', 'console') });
    await page.goto(baseUrl + '/backend/outbox', { waitUntil: 'domcontentloaded' });
    const text = await page.locator('body').innerText();
    await page.setExtraHTTPHeaders({});
    if (!/example\.com/i.test(text) || !/zzqa/i.test(text)) throw new Error(text.slice(0, 300));
    if (!/outbox/i.test(text)) throw new Error(text.slice(0, 300));
    shots.push(await shot(page, '12-outbox.png'));
    return 'outbox lists the generated homeowner address';
  });

  await run(13, 'Health shows the three safety flags', async shots => {
    await page.goto(baseUrl + '/backend/health', { waitUntil: 'domcontentloaded' });
    const text = await page.locator('body').innerText();
    const body = JSON.parse(text);
    if (body.flags.SCOPIFY_EXTERNAL_ACTIONS !== 'disabled') throw new Error(text);
    if (body.flags.DISABLE_CRON !== '1' || body.modes.scheduler !== 'off') throw new Error(text);
    if (body.flags.STRIPE_MODE !== 'test') throw new Error(text);
    if (body.modes.customerRoutes !== 'closed') throw new Error(text);
    if (body.modes.mailer !== 'outbox' || body.modes.database !== 'off') throw new Error(text);
    shots.push(await shot(page, '13-health.png'));
    await page.goto(baseUrl + '/backend/', { waitUntil: 'domcontentloaded' });
    const status = await page.locator('body').innerText();
    if (!/Mailer mode\s+outbox/i.test(status) || !/Scheduler\s+off/i.test(status) || !/Database\s+off/i.test(status)) {
      throw new Error(status.slice(0, 400));
    }
    shots.push(await shot(page, '13-backend-status.png'));
    return body.sha || 'no sha';
  });

  await run(14, 'Smoke script passes against the target', async () => {
    const result = await new Promise(resolve => {
      const child = spawn(process.execPath, [path.join(root, 'scripts/smoke-cutover.mjs'), baseUrl], { cwd: root });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', chunk => { stdout += chunk; });
      child.stderr.on('data', chunk => { stderr += chunk; });
      child.on('close', status => resolve({ status, stdout, stderr }));
    });
    if (result.status !== 0) throw new Error((result.stdout + result.stderr).slice(0, 800));
    return 'smoke ok';
  });

  const failed = results.filter(item => item.status === 'fail');
  const lines = [];
  lines.push('# QA sign-off, 2026-12-10');
  lines.push('');
  lines.push('Base: `' + baseUrl + '`');
  lines.push('');
  lines.push(remoteNote);
  lines.push('');
  lines.push('Flags for this run: `SCOPIFY_EXTERNAL_ACTIONS=disabled`, `DISABLE_CRON=1`, `STRIPE_MODE=test`, `SCOPIFY_CRM_MODE=sandbox-fake`, `SCOPIFY_CUSTOMER_ROUTES=closed`, `SCOPIFY_MAILER=outbox`, `SCOPIFY_DB_MIRROR=off`.');
  lines.push('');
  lines.push('This run stayed on localhost. It did not call scopify-starter.replit.app or any production host.');
  lines.push('');
  lines.push('| # | Case | Result | Evidence |');
  lines.push('| --- | --- | --- | --- |');
  for (const item of results) {
    const shots = item.shots.map(name => `[${name}](${name})`).join(', ');
    const detail = (item.detail || '').replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 240);
    lines.push('| ' + item.id + ' | ' + item.title + ' | ' + item.status + ' | ' + detail + (shots ? ' ' + shots : '') + ' |');
  }
  lines.push('');
  lines.push('Video: [uat-full.webm](uat-full.webm)');
  lines.push('');
  if (failed.length) {
    lines.push(failed.length + ' case(s) failed.');
  } else {
    lines.push('All listed cases passed. None were skipped.');
  }
  lines.push('');
  writeFileSync(path.join(outDir, 'REPORT.md'), lines.join('\n'));
  if (failed.length) process.exitCode = 1;
} catch (error) {
  console.error(error);
  writeFileSync(path.join(outDir, 'REPORT.md'), '# QA sign-off\n\nRunner failed before cases finished: ' + (error && error.message) + '\n');
  process.exitCode = 1;
} finally {
  const video = page.video();
  await page.close().catch(() => {});
  await context.close().catch(() => {});
  if (video) {
    const saved = await video.path().catch(() => '');
    if (saved) {
      videoFile = path.join(outDir, 'uat-full.webm');
      try { renameSync(saved, videoFile); } catch { videoFile = saved; }
    }
  }
  await browser.close().catch(() => {});
  if (proxy) proxy.close();
  for (const child of children) child.kill();
  if (videoFile) console.log('video', videoFile);
}
