#!/usr/bin/env node
// Browser UAT for sandbox-fake payments and video.
// Refuses production hosts. Does not print secrets.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const require = createRequire(path.join(root, 'lib/scopify-runtime/package.json'));
const { assertUrlAllowed } = require(path.join(root, 'lib/scopify-runtime/blocked-hosts.cjs'));
const Stripe = require('stripe');

const port = Number(process.env.UAT_PORT || 18111);
const base = process.env.UAT_BASE || `http://127.0.0.1:${port}`;
const outDir = path.join(root, 'qa/2026-12-10-payments-video');
fs.mkdirSync(outDir, { recursive: true });

assertUrlAllowed(base);
const stripeWebhookSecret = `whsec_${crypto.randomBytes(16).toString('hex')}`;
const dailyWebhookSecret = crypto.randomBytes(24).toString('base64');
const stripeHelper = new Stripe('sk_test_webhook_verifier_only', { maxNetworkRetries: 0, timeout: 1000 });

function fail(message) {
  console.error(message);
  process.exitCode = 1;
  throw new Error(message);
}

function startBackend() {
  const child = spawn(process.execPath, ['artifacts/api-server/server.mjs'], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      PORT: String(port),
      SCOPIFY_EXTERNAL_ACTIONS: 'disabled',
      DISABLE_CRON: '1',
      STRIPE_MODE: 'test',
      SCOPIFY_CRM_MODE: 'sandbox-fake',
      STRIPE_WEBHOOK_SECRET: stripeWebhookSecret,
      DAILY_WEBHOOK_SECRET: dailyWebhookSecret,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = fs.createWriteStream(path.join(outDir, 'server.log'));
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  return child;
}

function get(urlPath) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, base);
    assertUrlAllowed(url.href);
    http.get(url, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

function post(urlPath, raw, headers) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, base);
    assertUrlAllowed(url.href);
    const req = http.request(url, { method: 'POST', headers: { ...headers, 'content-length': Buffer.byteLength(raw) } }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end(raw);
  });
}

async function waitForHealth() {
  const deadline = Date.now() + 20000;
  let last = '';
  while (Date.now() < deadline) {
    try {
      const res = await get('/backend/healthz');
      if (res.status === 200 && res.body.includes('"payments":"fake"')) return res;
      last = `${res.status}`;
    } catch (error) {
      last = error.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  fail(`backend did not become ready (${last})`);
}

function assertNoSecrets(body, label) {
  if (body.includes('sk_') || body.includes('whsec_') || body.includes('DAILY_') || body.includes(stripeWebhookSecret) || body.includes(dailyWebhookSecret)) {
    fail(`${label} included a secret prefix`);
  }
}

const child = startBackend();
let browser;
try {
  await waitForHealth();
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto(`${base}/sandbox-booking.html`, { waitUntil: 'domcontentloaded' });
  await page.fill('#card', '4242 4242 4242 4242');
  await page.click('#place-hold');
  await page.waitForSelector('#hold-status');
  const authorized = await page.locator('#hold-status').innerText();
  if (authorized !== 'Hold status: authorized — $199.00 on Visa •••• 4242') {
    fail(`U1 hold text was: ${authorized}`);
  }
  await page.screenshot({ path: path.join(outDir, 'u1-hold-authorized.png'), fullPage: true });

  const roomHref = await page.locator('#room-link').getAttribute('href');
  if (!roomHref || !roomHref.startsWith('/consultation-room.html?room=')) fail('U1 room link missing');
  await page.goto(new URL(roomHref, base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#placeholder');
  const placeholder = await page.locator('#placeholder').innerText();
  if (!placeholder.includes('placeholder is the sandbox consultation room')) fail(`U1 room text was: ${placeholder}`);
  await page.screenshot({ path: path.join(outDir, 'u1-consultation-room.png'), fullPage: true });

  await page.goto(`${base}/sandbox-booking.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#decline', { state: 'visible' });
  await page.click('#decline');
  await page.waitForFunction(() => {
    const node = document.querySelector('#release-message');
    return node && /hold was released/i.test(node.textContent || '');
  });
  const released = await page.locator('#hold-status').innerText();
  const releaseMessage = await page.locator('#release-message').innerText();
  if (!released.startsWith('Hold status: released — $199.00 on Visa •••• 4242')) fail(`U3 hold text was: ${released}`);
  if (releaseMessage !== 'The $199 hold was released. The authorization was canceled and nothing was captured.') {
    fail(`U3 message was: ${releaseMessage}`);
  }
  await page.screenshot({ path: path.join(outDir, 'u3-hold-released.png'), fullPage: true });

  await page.fill('#card', '4242 4242 4242 4242');
  await page.click('#place-hold');
  await page.waitForFunction(() => {
    const node = document.querySelector('#hold-status');
    return node && node.dataset.status === 'authorized';
  });

  const status = JSON.parse((await get('/api/sandbox-booking/status')).body);
  const paymentIntentId = status.hold && status.hold.paymentIntentId;
  if (!paymentIntentId) fail('U2 missing payment intent');

  function stripeEvent(id, type, object) {
    return JSON.stringify({
      id,
      object: 'event',
      type,
      livemode: false,
      data: { object },
    });
  }
  async function postSigned(raw) {
    const header = stripeHelper.webhooks.generateTestHeaderString({ payload: raw, secret: stripeWebhookSecret });
    const res = await post('/.netlify/functions/stripe-webhook', raw, {
      'content-type': 'application/json',
      'stripe-signature': header,
    });
    if (res.status !== 200) fail(`U2 webhook HTTP ${res.status}`);
    assertNoSecrets(res.body, 'U2 webhook');
    return JSON.parse(res.body);
  }

  const capturable = await postSigned(stripeEvent('evt_uat_capturable', 'payment_intent.amount_capturable_updated', {
    id: paymentIntentId,
    object: 'payment_intent',
    amount: 19900,
    currency: 'usd',
    status: 'requires_capture',
    livemode: false,
    metadata: { dealId: 'zzqa-test-deal', purpose: 'consultation-hold' },
  }));
  if (capturable.deal.holdStatus !== 'authorized') fail('U2 capturable did not leave the hold authorized');

  const succeeded = await postSigned(stripeEvent('evt_uat_succeeded', 'payment_intent.succeeded', {
    id: paymentIntentId,
    object: 'payment_intent',
    amount: 19900,
    currency: 'usd',
    status: 'succeeded',
    livemode: false,
    metadata: { dealId: 'zzqa-test-deal', purpose: 'consultation-hold' },
  }));
  if (succeeded.deal.qpoStatus !== 'accepted' || succeeded.deal.holdStatus !== 'captured') {
    fail('U2 succeeded did not accept the deal');
  }
  if (succeeded.deal.consultFeeStatus !== 'charged' || succeeded.deal.consultFeeCents !== 39900) {
    fail('U2 consult fee was not recorded');
  }

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const hold = document.querySelector('#hold-status');
    const side = document.querySelector('#architect-side');
    return hold && hold.dataset.status === 'captured' && side && /consultation accepted/i.test(side.textContent || '');
  });
  const captured = await page.locator('#hold-status').innerText();
  if (captured !== 'Hold status: captured — $199.00 on Visa •••• 4242') fail(`U2 hold text was: ${captured}`);
  await page.screenshot({ path: path.join(outDir, 'u2-hold-captured.png'), fullPage: true });

  const backendPage = await page.goto(`${base}/backend/`, { waitUntil: 'domcontentloaded' });
  const html = await backendPage.text();
  assertNoSecrets(html, 'U4 /backend/');
  const payments = await page.locator('#payments-mode').innerText();
  const video = await page.locator('#video-mode').innerText();
  const stripeFlag = await page.locator('#stripe-webhook-configured').innerText();
  const dailyFlag = await page.locator('#daily-webhook-configured').innerText();
  if (payments !== 'fake' || video !== 'fake' || stripeFlag !== 'yes' || dailyFlag !== 'yes') {
    fail(`U4 modes payments=${payments} video=${video} stripe=${stripeFlag} daily=${dailyFlag}`);
  }
  await page.screenshot({ path: path.join(outDir, 'u4-backend-modes.png'), fullPage: true });

  const health = await get('/backend/healthz');
  assertNoSecrets(health.body, 'U4 health');
  console.log('UAT pass');
  console.log('screenshots', outDir);
} catch (error) {
  console.error(error && error.message ? error.message : error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  child.kill('SIGTERM');
}

if (process.exitCode) process.exit(process.exitCode);
