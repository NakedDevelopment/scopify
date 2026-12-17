#!/usr/bin/env node
// Playwright walk of the sandbox QPO: calculator → Generate → outline →
// send → simulated accept → myScopify. Uses the local proxy (default
// http://127.0.0.1:4175). Does not call the live HubSpot portal.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.UAT_BASE || 'http://127.0.0.1:4175';
const EMAIL = `zzqa+homeowner.${Date.now()}@example.com`;
const PHONE = '2015550199';
const LAST4 = '0199';

function artifactsDir() {
  if (process.env.UAT_ARTIFACTS_DIR) return process.env.UAT_ARTIFACTS_DIR;
  const preferred = '/opt/cursor/artifacts';
  try {
    fs.mkdirSync(preferred, { recursive: true });
    const probe = path.join(preferred, `.write-probe-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return preferred;
  } catch {
    return '/tmp/scopify-uat-sandbox-qpo';
  }
}
const OUT = artifactsDir();
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on('dialog', dialog => dialog.accept());
const notes = [];

async function shot(name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage: true });
  notes.push(file);
  console.log('screenshot', file);
}

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Start now with your goals/ }).first().click();
  await page.fill('#firstName', 'ZZQA');
  await page.fill('#lastName', 'TestHomeowner');
  await page.fill('#zipCode', '07042');
  await page.locator('[data-tag="open-concept-living"]').click();
  await page.locator('[data-tag="working-kitchen"]').click();
  await shot('01-calculator-home.png');
  await page.getByRole('button', { name: /Continue to renovations/ }).click();
  await page.getByRole('tab', { name: 'Cooking', exact: true }).click();
  await page.locator('[data-add="kitchen"][data-mode="renovation"]').click();
  await shot('03-calculator-kitchen.png');

  const bandResponse = page.waitForResponse(response => response.url().includes('/section-band') && response.request().method() === 'POST');
  await page.getByRole('button', { name: /That’s all my renovations|That's all my renovations/ }).click();
  const band = await bandResponse;
  const bandBody = await band.json();
  notes.push(`section-band HTTP ${band.status()} ${JSON.stringify(bandBody)}`);
  console.log('section-band', band.status(), bandBody);
  if (band.status() !== 200 || !bandBody.success || !bandBody.band || bandBody.band === '$0') {
    throw new Error('Renovations band did not lock through section-band');
  }
  await page.getByText(bandBody.band, { exact: true }).waitFor({ timeout: 10000 });
  await shot('03b-renovations-band.png');

  await page.getByRole('button', { name: /Continue to additions/ }).click();
  await page.getByRole('button', { name: /No additions/ }).click();
  await page.getByText('$0', { exact: true }).first().waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: /Continue to upgrades/ }).click();
  await page.getByRole('button', { name: /No whole-house work/ }).click();
  await page.getByRole('button', { name: /Continue to review/ }).click();
  await page.getByRole('button', { name: /Show me the number/ }).click();
  await page.fill('#creds-email', EMAIL);
  await page.fill('#creds-cell', PHONE);
  await shot('04-calculator-credentials.png');
  const qpoLoaded = page.waitForResponse((response) => (
    response.url().includes('/get-qpo') && response.request().method() === 'GET' && response.ok()
  ));
  await page.locator('[data-creds-go="1"]').click();
  await page.waitForURL(/qpo\.html\?t=/, { timeout: 20000 });
  const qpoBody = await (await qpoLoaded).json();
  const dealId = qpoBody && qpoBody.dealId;
  if (!dealId) throw new Error('Signed QPO loaded without a dealId in the get-qpo response');
  await page.waitForSelector('.total-card', { timeout: 20000 });
  const range = await page.locator('.total-card').allTextContents();
  const outline = await page.locator('body').innerText();
  notes.push('range: ' + range.join(' | '));
  console.log('range', range);
  await shot('05-qpo-range.png');
  if (!/07042/.test(outline) || !/low end/i.test(outline) || !range.length) {
    throw new Error('QPO did not show the ZIP and a construction range');
  }

  await page.locator('#btn-find-architects').click();
  await page.waitForSelector('.architect-card-v2', { timeout: 20000 });
  const firms = await page.locator('.architect-card-v2').allTextContents();
  notes.push('architect cards: ' + firms.length);
  console.log('architects', firms.map(text => text.replace(/\s+/g, ' ').slice(0, 140)));
  await shot('05b-send-architects.png');
  if (firms.length < 1) throw new Error('Send page showed no matched architects');
  await page.locator('.architect-card-v2').first().click();
  await page.locator('#btn-send-all').click();
  await page.fill('#street-address', '1 ZZQA Test Lane');
  await page.fill('#city', 'Montclair');
  await page.locator('#hq-floors [data-val="2"]').click();
  await page.locator('#hq-shape [data-val="story"]').click();
  await page.locator('#hq-foundation [data-val="fullBasement"]').click();
  await shot('06-send-address.png');
  await page.locator('#btn-confirm-send').click();
  await page.locator('.snd-go').click({ timeout: 20000 });
  await page.waitForURL(/qpo\.html\?t=/, { timeout: 20000 });
  await shot('07-qpo-after-send.png');

  const accepted = await page.evaluate(async (id) => {
    const response = await fetch('/backend/.netlify/functions/sandbox-accept-qpo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sourceDealId: id }),
    });
    return { status: response.status, body: await response.json() };
  }, dealId);
  console.log('accept', accepted.status, accepted.body.status);
  if (accepted.status !== 200) throw new Error('sandbox accept failed ' + JSON.stringify(accepted));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#scope-lock-note', { timeout: 20000 });
  const note = await page.locator('#scope-lock-note').innerText();
  const subtitle = await page.locator('#arch-section-subtitle').innerText().catch(() => '');
  notes.push('accept copy: ' + note + ' / ' + subtitle);
  console.log('accepted copy', note, subtitle);
  await shot('08-qpo-accepted.png');
  if (!/accepted/i.test(note + subtitle)) throw new Error('accepted copy missing');

  await page.goto(BASE + '/myscopify');
  // The outline control is a signed <a class="btn">, not a <button>. A stored
  // session hides #email, so waiting only on a button or the gate never sees
  // the loaded project list.
  const projectLink = page.locator('#paneProjects a, #paneProjects button').filter({ hasText: /^View Project Outline$/ }).first();
  await page.waitForFunction(() => {
    const shown = (el) => el && el.offsetParent !== null;
    const ready = [...document.querySelectorAll('#paneProjects a, #paneProjects button')].some((el) => (
      shown(el) && /^View Project Outline$/.test((el.textContent || '').trim())
    ));
    return ready || shown(document.querySelector('#email'));
  }, { timeout: 30000 });
  if (!await projectLink.isVisible()) {
    await page.fill('#email', EMAIL);
    await page.fill('#last4', LAST4);
    await page.locator('#gateBtn').click();
  }
  await projectLink.waitFor({ state: 'visible', timeout: 20000 });
  const outlineHref = await projectLink.getAttribute('href');
  if (!outlineHref || !/[?&]t=/.test(outlineHref)) {
    throw new Error('myScopify outline link is not a signed ?t= link: ' + outlineHref);
  }
  const projects = await page.locator('#paneProjects').innerText();
  console.log('myscopify', projects.replace(/\s+/g, ' ').slice(0, 300));
  notes.push('myscopify: ' + projects.replace(/\s+/g, ' ').slice(0, 240));
  await shot('09-myscopify.png');
  if (!/07042|ZZQA|outline/i.test(projects)) throw new Error('myScopify did not show the outline');

  const unknown = await browser.newContext();
  const other = await unknown.newPage();
  await other.goto(BASE + '/myscopify');
  await other.fill('#email', 'zzqa.missing@example.com');
  await other.fill('#last4', '0199');
  await other.locator('#gateBtn').click();
  await other.waitForSelector('#gateErr', { timeout: 10000 });
  const err = await other.locator('#gateErr').innerText();
  console.log('unknown', err);
  notes.push('unknown login: ' + err);
  await other.screenshot({ path: path.join(OUT, '10-myscopify-not-found.png'), fullPage: true });
  if (!/no account found/i.test(err)) throw new Error('unknown identity was not a clear not-found');
  await unknown.close();

  fs.writeFileSync(path.join(OUT, 'uat-notes.txt'), notes.join('\n') + '\n');
  console.log('UAT_OK');
} catch (error) {
  await shot('99-uat-failure.png').catch(() => {});
  console.error('UAT_FAIL', error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
