#!/usr/bin/env node
// Local UAT for the outbox, public images, and dry-run jobs.
// Sandbox-fake, ZZQA only. Refuses any request to a production host.
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const runtimeRequire = createRequire(path.join(root, 'lib/scopify-runtime/package.json'));
const shotsDir = path.join(root, 'qa/2026-12-10-mail-cron-images');
const artifactDir = '/opt/cursor/artifacts';
mkdirSync(shotsDir, { recursive: true });
mkdirSync(artifactDir, { recursive: true });

const blobsDir = path.join(root, '.data/uat-blobs');
process.env.BLOBS_BACKEND = 'disk';
process.env.BLOBS_DIR = blobsDir;
const { getStore } = runtimeRequire('@netlify/blobs');
const { signHeader } = runtimeRequire('./internal-auth.cjs');
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/9oACAABAAEAAD8A+//Z',
  'base64',
);
await getStore('architect-images').set('zzqa-fixture/hero.jpg', JPEG);

const env = {
  ...process.env,
  SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
  DISABLE_CRON: '1',
  STRIPE_MODE: 'test',
  SCOPIFY_CRM_MODE: 'sandbox-fake',
  SCOPIFY_MAILER: 'outbox',
  SCOPIFY_OUTBOX_DIR: path.join(root, '.data/uat-outbox'),
  SCHEDULER_OWNER: '',
  BLOBS_BACKEND: 'disk',
  BLOBS_DIR: blobsDir,
  HUBSPOT_SANDBOX_TOKEN: '',
  HUBSPOT_SANDBOX_PORTAL_ID: '',
  HUBSPOT_ACCESS_TOKEN: '',
  HUBSPOT_TOKEN: '',
};

function blockedHost(value) {
  try {
    const host = new URL(value, 'http://127.0.0.1').hostname;
    return /(^|\.)scopifyapp\.com$|(^|\.)sweebearchitecture\.com$|(^|\.)netlify\.app$|(^|\.)netlify\.com$/i.test(host);
  } catch {
    return false;
  }
}
function start(name, script, port) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: {
      ...env,
      PORT: String(port),
      CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
      VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_bG9jYWwuc2NvcGlmeS50ZXN0JA',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => process.stdout.write(`[${name}] ${chunk}`));
  child.stderr.on('data', (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  return child;
}

function once(port) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const probe = () => {
      const req = runtimeRequire('node:http').get(`http://127.0.0.1:${port}/healthz`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve();
        else if (Date.now() - started > 20000) reject(new Error(`port ${port} unhealthy`));
        else setTimeout(probe, 200);
      });
      req.on('error', () => {
        if (Date.now() - started > 20000) reject(new Error(`port ${port} did not open`));
        else setTimeout(probe, 200);
      });
    };
    probe();
  });
}

function proxy(home, architect, backend) {
  const targets = [
    ['/architect', architect],
    ['/backend', backend],
    ['/api', backend],
    ['/img', backend],
    ['/.netlify/functions', backend],
  ];
  return createServer((req, res) => {
    if (blockedHost(req.url || '')) {
      res.writeHead(403);
      res.end('refused');
      return;
    }
    const hit = targets.find(([prefix]) => (req.url || '').startsWith(prefix));
    const target = hit ? hit[1] : home;
    const upstream = runtimeRequire('node:http').request({
      hostname: '127.0.0.1', port: target, path: req.url, method: req.method, headers: req.headers,
    }, (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) { res.writeHead(502); res.end('upstream'); } });
    req.pipe(upstream);
  });
}

const children = [
  start('home', 'artifacts/scopify-homeowner/server.mjs', 24881),
  start('arch', 'artifacts/scopify-architect/server.mjs', 24882),
  start('api', 'artifacts/api-server/server.mjs', 24883),
];
const gate = proxy(24881, 24882, 24883);
await new Promise((resolve) => gate.listen(24880, '127.0.0.1', resolve));
await Promise.all([once(24881), once(24882), once(24883)]);

const failures = [];
const admin = signHeader('admin', 'console');
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: 1280, height: 900 },
  extraHTTPHeaders: { 'x-scopify-internal': admin },
});
page.on('request', (request) => {
  if (blockedHost(request.url())) failures.push(new Error(`refused live host ${request.url()}`));
});
await page.route('**/*', (route) => {
  if (blockedHost(route.request().url())) return route.abort();
  return route.continue();
});

async function shot(name) {
  const file = path.join(shotsDir, name);
  await page.screenshot({ path: file, fullPage: true });
  const copy = path.join(artifactDir, `mail-cron-images-${name}`);
  spawnSync('cp', [file, copy]);
  console.log('screenshot', file);
}

const ScopifyData = runtimeRequire('./sites/backend/netlify/functions/scopify-data-additions.js');
const room = ScopifyData.activities.COOKING.rooms.find((item) => item.id === 'kitchen');
const selections = room.starterBasket.map((item) => ({ tier: item.tier, id: item.id, qty: Number(item.qty) || 1 }));

try {
  await page.goto('http://127.0.0.1:24880/', { waitUntil: 'domcontentloaded' });
  const flow = await page.evaluate(async (picked) => {
    const email = 'zzqa+homeowner@example.com';
    const generated = await fetch('/.netlify/functions/generate-report', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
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
            selections: picked,
          }],
          upgrades: [],
        },
      }),
    });
    const generatedBody = await generated.json();
    const token = new URL(generatedBody.qpoUrl, location.origin).searchParams.get('t');
    const matched = await fetch(`/.netlify/functions/match-architects?dealId=${encodeURIComponent(generatedBody.dealId)}&zip=07042&email=${encodeURIComponent(email)}&t=${encodeURIComponent(token || '')}`);
    const matchedBody = await matched.json();
    const sent = await fetch('/.netlify/functions/send-qpo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        dealId: generatedBody.dealId,
        address: '1 ZZQA Test Lane',
        city: 'Montclair',
        architects: (matchedBody.architects || []).slice(0, 1).map((architect) => ({ id: architect.id })),
      }),
    });
    const sentBody = await sent.json();
    const accepted = await fetch('/.netlify/functions/sandbox-accept-qpo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sourceDealId: generatedBody.dealId }),
    });
    const acceptedBody = await accepted.json();
    return {
      generate: generated.status,
      send: sent.status,
      accept: accepted.status,
      sentOk: sentBody.success,
      acceptOk: acceptedBody.success,
    };
  }, selections);
  console.log('flow', flow);
  if (flow.generate !== 200 || flow.send !== 200 || flow.accept !== 200 || !flow.sentOk || !flow.acceptOk) {
    throw new Error(`ZZQA flow failed ${JSON.stringify(flow)}`);
  }

  await page.goto('http://127.0.0.1:24880/backend/outbox', { waitUntil: 'domcontentloaded' });
  const listText = await page.locator('body').innerText();
  if (!/architect-new-qpo/.test(listText) || !/homeowner-accepted/.test(listText)) {
    throw new Error(`outbox missing ZZQA messages: ${listText.slice(0, 400)}`);
  }
  await shot('u1-outbox-list.png');
  await page.locator('#outbox-list a').filter({ hasText: /accepted/i }).first().click();
  await page.waitForSelector('#original-links');
  const original = await page.locator('#original-links').innerText();
  if (!/\?t=/.test(original)) throw new Error('opened message has no signed ?t= link');
  if (/dealId=/.test(original) || /zzqa\+homeowner@example\.com/.test(original.match(/https?:\/\/[^)\s]+/g)?.join(' ') || '')) {
    throw new Error('opened message puts a raw id or email in a URL');
  }
  await shot('u1-outbox-message.png');
  const href = await page.locator('a.signed-link').first().getAttribute('href');
  if (!href || !href.includes('?t=')) throw new Error(`clickable link is not signed: ${href}`);
  await page.goto(new URL(href, 'http://127.0.0.1:24880/').toString(), { waitUntil: 'domcontentloaded' });
  const opened = await page.locator('body').innerText();
  if (page.url().includes('scopifyapp.com')) throw new Error('followed a production host');
  if (!/scopify|project|qpo|outline|architect/i.test(opened)) throw new Error('signed link did not open a Scopify page');
  await shot('u1-signed-link.png');

  await page.goto('http://127.0.0.1:24880/img/zzqa-fixture/hero.jpg', { waitUntil: 'domcontentloaded' });
  const imgStatus = await page.evaluate(async () => {
    const response = await fetch('/img/zzqa-fixture/hero.jpg');
    return { status: response.status, type: response.headers.get('content-type') };
  });
  if (imgStatus.status !== 200 || imgStatus.type !== 'image/jpeg') throw new Error(`image ${JSON.stringify(imgStatus)}`);
  await shot('u2-image.png');
  const missing = await page.evaluate(async () => {
    const response = await fetch('/img/zzqa-missing/hero.jpg');
    return { status: response.status, type: response.headers.get('content-type'), body: await response.json() };
  });
  if (missing.status !== 404 || missing.body.error !== 'Not found') throw new Error(`missing image ${JSON.stringify(missing)}`);
  await page.goto('http://127.0.0.1:24880/img/zzqa-missing/hero.jpg', { waitUntil: 'domcontentloaded' });
  await shot('u2-missing.png');

  for (const name of ['idle-qpo-sweep', 'architect-billing-run', 'consultation-reminder-sweep', 'stage-expiry-sweep']) {
    const result = await page.evaluate(async (job) => {
      const response = await fetch(`/backend/jobs/${job}/run?dryRun=1&view=html`, { method: 'POST' });
      const html = await response.text();
      return { status: response.status, html };
    }, name);
    if (result.status !== 200 || !/Dry run/.test(result.html) || !/Sent: no/.test(result.html)) {
      throw new Error(`job ${name} ${result.status} ${result.html.slice(0, 240)}`);
    }
    await page.setContent(result.html);
    await shot(`u3-${name}.png`);
  }

  await page.goto('http://127.0.0.1:24880/backend/', { waitUntil: 'domcontentloaded' });
  const statusText = await page.locator('body').innerText();
  if (!/Mailer mode\s+outbox/i.test(statusText) || !/Scheduler\s+off/i.test(statusText)) {
    throw new Error(`status page missing modes: ${statusText.slice(0, 500)}`);
  }
  await shot('u4-backend-status.png');
  console.log('UAT_OK');
} catch (error) {
  failures.push(error);
  console.error(error);
  try { await shot('failure.png'); } catch { /* page may be closed */ }
} finally {
  await browser.close();
  gate.close();
  for (const child of children) child.kill('SIGTERM');
}
if (failures.length) process.exit(1);
