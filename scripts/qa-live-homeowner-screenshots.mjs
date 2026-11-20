#!/usr/bin/env node
/**
 * Live homeowner QA on https://scopify-starter.replit.app
 * Credentials: docs/scopify3-design/qa-live/credentials.local.txt (gitignored)
 */
import { chromium } from 'playwright';
import { readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const LIVE = 'https://scopify-starter.replit.app';
const OUT = path.join(ROOT, 'docs/scopify3-design/qa-screenshots/live');
const CREDS = path.join(ROOT, 'docs/scopify3-design/qa-live/credentials.local.txt');
const PRE_ALPHA = 'https://pre-alpha-scopify-backend.netlify.app/.netlify/functions';
const LIVE_BACKEND = `${LIVE}/backend/.netlify/functions`;

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '375', width: 375, height: 812 },
];

function parseCreds(text) {
  const out = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+)=(.+)$/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

async function probeLiveLogin(email, last4) {
  const res = await fetch(`${LIVE_BACKEND}/homeowner-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, phoneLast4: last4 }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function probePreAlphaLogin(email, last4) {
  const res = await fetch(`${PRE_ALPHA}/homeowner-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, phoneLast4: last4 }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function screenshot(page, baseName) {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(OUT, `${baseName}-${vp.name}.png`),
      fullPage: true,
    });
  }
}

async function captureGateFailure(page, email, last4) {
  await page.goto(`${LIVE}/myscopify`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(800);
  await page.locator('#email').fill(email);
  await page.locator('#last4').fill(last4);
  const loginResponses = [];
  page.once('response', (r) => {
    if (r.url().includes('homeowner-login')) {
      loginResponses.push({ status: r.status(), url: r.url() });
    }
  });
  await page.locator('#gateBtn').click();
  await page.waitForTimeout(2500);
  await screenshot(page, 'qa-live-blocker-myscopify-gate');
  return loginResponses;
}

async function captureUnsignedCalc(page) {
  await page.goto(`${LIVE}/?calcStep=1`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForTimeout(1500);
  await screenshot(page, 'qa-live-calculator-step1-unsigned');
}

async function captureQpoGate(page, dealId) {
  await page.goto(`${LIVE}/qpo.html?dealId=${encodeURIComponent(dealId)}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForTimeout(2500);
  await screenshot(page, 'qa-live-blocker-qpo-unsigned');
}

async function main() {
  const creds = parseCreds(readFileSync(CREDS, 'utf8'));
  const email = creds.email;
  const last4 = creds.phone_last4 || String(creds.phone || '').replace(/\D/g, '').slice(-4);
  const dealId = creds.deal_id;
  if (!email || !last4) throw new Error('Missing email or phone_last4 in credentials file');

  mkdirSync(OUT, { recursive: true });

  const liveProbe = await probeLiveLogin(email, last4);
  const alphaProbe = await probePreAlphaLogin(email, last4);

  console.log('Live backend homeowner-login:', liveProbe.status, liveProbe.body?.code || liveProbe.body?.error);
  console.log('Pre-alpha homeowner-login:', alphaProbe.status, alphaProbe.body?.success ? 'success' : alphaProbe.body?.error);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await captureUnsignedCalc(page);
  const gateResponses = await captureGateFailure(page, email, last4);
  if (dealId) await captureQpoGate(page, dealId);

  await browser.close();

  if (liveProbe.status === 410) {
    console.error(
      '\nBLOCKED: Live site rewrites API to',
      LIVE_BACKEND,
      'which returns LEGACY_AUTH_RETIRED for homeowner-login.',
    );
    process.exit(2);
  }
  if (liveProbe.status === 500 && liveProbe.body?.error?.includes('Unable to look up')) {
    console.error(
      '\nBLOCKED: homeowner-login reaches handler but HubSpot lookup failed.',
      'Check https://scopify-starter.replit.app/backend/healthz (customerActions, mode)',
      'and Replit HubSpot connector + SCOPIFY_EXTERNAL_ACTIONS or homeowner HubSpot scope deploy.',
    );
    process.exit(3);
  }
  if (!gateResponses.some((r) => r.status === 200)) {
    console.error('BLOCKED: Browser sign-in did not receive HTTP 200 from homeowner-login.');
    process.exit(2);
  }
  console.log('Live QA screenshots written to', OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});