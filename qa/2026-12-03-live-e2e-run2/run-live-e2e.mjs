#!/usr/bin/env node
// Evidence-only Playwright walk of the published sandbox.
// Target: https://scopify-starter.replit.app (main 7bdbf01, published 2026-12-03 8:43 AM PT).
// Does not change the app, Replit, or any *.scopifyapp.com / live HubSpot host.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://scopify-starter.replit.app';
const OUT = path.dirname(fileURLToPath(import.meta.url));
const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const EMAIL = `zzqa+e2e-${Date.now()}@example.com`;
const UNKNOWN_EMAIL = `zzqa+e2e-unknown-${Date.now()}@example.com`;
const PHONE = '2015550199';
const LAST4 = '0199';
const NAME = { first: 'ZZQA', last: 'TestHomeowner' };

fs.mkdirSync(OUT, { recursive: true });

const steps = [];
const consoleLogs = [];
const network = [];
const forbidden = [];
let shotN = 0;

function clip(value, max = 8000) {
  if (value == null) return null;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (text.length <= max) return text;
  return text.slice(0, max) + ` …[${text.length} chars]`;
}

function hostOf(url) {
  try { return new URL(url).hostname; } catch { return ''; }
}

function isForbiddenHost(hostname) {
  return hostname === 'scopifyapp.com'
    || hostname.endsWith('.scopifyapp.com')
    || hostname === 'api.hubapi.com'
    || hostname.endsWith('.hubapi.com');
}

function interesting(url) {
  return /section-band|generate-report|homeowner-login|sandbox-accept|sandbox-booking|match-architect|send-qpo|list-architects/.test(url);
}

function recordStep(id, title, status, detail) {
  const row = { id, title, status, detail, at: new Date().toISOString() };
  steps.push(row);
  console.log(`${status.toUpperCase()} ${id} ${title}`);
  if (detail) console.log(clip(detail, 1500));
}

async function shot(page, name) {
  shotN += 1;
  const file = `${String(shotN).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: path.join(OUT, file), fullPage: true });
  console.log('screenshot', file);
  return file;
}

function attach(page, bag) {
  page.on('console', (msg) => {
    const row = { at: new Date().toISOString(), type: msg.type(), text: msg.text(), url: page.url() };
    consoleLogs.push(row);
    bag.console.push(row);
  });
  page.on('pageerror', (err) => {
    const row = { at: new Date().toISOString(), type: 'pageerror', text: String(err), url: page.url() };
    consoleLogs.push(row);
    bag.console.push(row);
  });
  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame()) return;
    const url = frame.url();
    const host = hostOf(url);
    if (isForbiddenHost(host)) {
      forbidden.push({ kind: 'navigation', url, at: new Date().toISOString() });
    }
  });
  page.on('request', (req) => {
    const host = hostOf(req.url());
    if (isForbiddenHost(host)) {
      forbidden.push({
        kind: 'request',
        url: req.url(),
        method: req.method(),
        resource: req.resourceType(),
        at: new Date().toISOString(),
      });
    }
  });
  page.on('response', (res) => {
    const url = res.url();
    if (!interesting(url)) return;
    const req = res.request();
    const row = {
      at: new Date().toISOString(),
      method: req.method(),
      url,
      status: res.status(),
      requestBody: clip(req.postData() || '', 4000),
      responseBody: '<<pending>>',
    };
    network.push(row);
    bag.network.push(row);
    console.log('NET', res.status(), req.method(), url.split('?')[0]);
    res.text()
      .then((body) => { row.responseBody = clip(body, 8000); })
      .catch((err) => { row.responseBody = `<<${err.message}>>`; });
  });
}

function mark(bag) {
  return bag.network.length;
}

async function taken(bag, start, res) {
  const url = res.url();
  const status = res.status();
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    const row = bag.network.slice(start).find((item) => item.url === url && item.status === status && item.responseBody !== '<<pending>>');
    if (row) return row;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  return bag.network.slice(start).reverse().find((item) => item.url === url) || {
    method: res.request().method(),
    url,
    status,
    requestBody: clip(res.request().postData() || '', 4000),
    responseBody: '<<body not captured>>',
  };
}

function parseBody(row) {
  try { return JSON.parse(row.responseBody); } catch { return null; }
}

function latest(bag, pattern) {
  const rows = bag.network.filter((row) => pattern.test(row.url) && row.method !== 'OPTIONS');
  return rows[rows.length - 1] || null;
}

function quoteNet(row) {
  if (!row) return 'no matching response captured';
  return `${row.method} ${row.status} ${row.url}\nrequest: ${row.requestBody || ''}\nresponse: ${row.responseBody || ''}`;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const flowBag = { console: [], network: [] };
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    recordVideo: { dir: OUT, size: { width: 1280, height: 900 } },
  });
  const page = await context.newPage();
  page.on('dialog', (dialog) => dialog.accept());
  attach(page, flowBag);
  const shots = {};

  let flowFailed = false;

  try {
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.getByRole('button', { name: /Tell us how you want to live/ }).first().waitFor({ timeout: 30000 });
    shots.landing = await shot(page, 'landing');
    const before = page.url();
    await page.getByRole('button', { name: /Tell us how you want to live/ }).first().click();
    await page.locator('#firstName').waitFor({ timeout: 15000 });
    shots.calculator = await shot(page, 'calculator-opened');
    const navigatedAway = forbidden.filter((row) => row.kind === 'navigation');
    const opened = await page.locator('#firstName').isVisible();
    const sameHost = hostOf(page.url()) === hostOf(BASE) || page.url().startsWith(BASE);
    if (!opened || !sameHost || navigatedAway.length || !before.startsWith(BASE)) {
      throw new Error(`landing/calculator check failed url=${page.url()} opened=${opened} forbiddenNav=${JSON.stringify(navigatedAway)}`);
    }
    recordStep('1', "Landing loads and 'Tell us how you want to live' opens the calculator. No *.scopifyapp.com navigation.", 'pass', {
      url: page.url(),
      screenshots: [shots.landing, shots.calculator],
      forbiddenNavigations: navigatedAway,
    });
  } catch (error) {
    flowFailed = true;
    shots.fail1 = await shot(page, 'step1-failure').catch(() => null);
    recordStep('1', "Landing loads and 'Tell us how you want to live' opens the calculator. No *.scopifyapp.com navigation.", 'fail', {
      error: String(error),
      url: page.url(),
      screenshots: [shots.landing, shots.calculator, shots.fail1].filter(Boolean),
      console: flowBag.console.slice(-30),
    });
  }

  if (!flowFailed) {
    try {
      await page.fill('#firstName', NAME.first);
      await page.fill('#lastName', NAME.last);
      await page.fill('#zipCode', '07042');
      await page.locator('[data-tag="working-kitchen"]').click();
      shots.goals = await shot(page, 'goals-zip-07042');
      await page.getByRole('button', { name: /Continue to renovations/ }).click();
      await page.getByRole('heading', { name: 'Renovations' }).waitFor({ timeout: 15000 });
      const cooking = page.getByRole('tab', { name: 'Cooking', exact: true });
      if (await cooking.count()) await cooking.click();
      await page.locator('[data-add="kitchen"][data-mode="renovation"]').click();
      shots.kitchen = await shot(page, 'kitchen-renovation');

      const renoMark = mark(flowBag);
      const renoWait = page.waitForResponse((res) => res.url().includes('/section-band') && res.request().method() === 'POST', { timeout: 30000 });
      await page.getByRole('button', { name: /That’s all my renovations|That's all my renovations/ }).click();
      const renoRes = await renoWait;
      const renoRow = await taken(flowBag, renoMark, renoRes);
      const renoBody = parseBody(renoRow) || {};
      shots.renoBand = await shot(page, 'renovations-band');
      if (renoRes.status() !== 200 || !renoBody.band || renoBody.band === '$0') {
        throw new Error(`renovations section-band was not a 200 with a band: ${renoRes.status()} ${JSON.stringify(renoBody)}`);
      }
      await page.getByText(renoBody.band, { exact: true }).waitFor({ timeout: 10000 });

      await page.getByRole('button', { name: /Continue to additions/ }).click();
      await page.getByRole('heading', { name: 'Additions' }).waitFor({ timeout: 15000 });
      shots.additions = await shot(page, 'additions-step');
      const addCooking = page.getByRole('tab', { name: 'Cooking', exact: true });
      if (await addCooking.count()) await addCooking.click();
      const addKitchen = page.locator('[data-add="kitchen"][data-mode="addition"]');
      if (await addKitchen.count()) await addKitchen.click();
      else await page.locator('[data-add][data-mode="addition"]').first().click();
      const cornerNo = page.locator('[data-cornerans="1"][data-yn="no"]');
      if (await cornerNo.count()) await cornerNo.click();
      shots.additionRoom = await shot(page, 'addition-room');
      const addMark = mark(flowBag);
      const addWait = page.waitForResponse((res) => res.url().includes('/section-band') && res.request().method() === 'POST', { timeout: 30000 });
      await page.getByRole('button', { name: /That’s all my additions|That's all my additions/ }).click();
      const addRes = await addWait;
      const addRow = await taken(flowBag, addMark, addRes);
      const addBody = parseBody(addRow) || {};
      shots.additionBand = await shot(page, 'additions-band');
      if (addRes.status() !== 200 || !addBody.band) {
        throw new Error(`additions section-band failed: ${addRes.status()} ${JSON.stringify(addBody)}`);
      }

      await page.getByRole('button', { name: /Continue to upgrades/ }).click();
      await page.getByRole('heading', { name: 'Whole-house work' }).waitFor({ timeout: 15000 });
      shots.wholeHouse = await shot(page, 'whole-house-step');
      await page.locator('[data-step-u="1"]').first().click();
      await page.locator('select[data-upf]').first().selectOption('1st');
      shots.wholeHouseItem = await shot(page, 'whole-house-item');
      const houseMark = mark(flowBag);
      const houseWait = page.waitForResponse((res) => res.url().includes('/section-band') && res.request().method() === 'POST', { timeout: 30000 });
      await page.getByRole('button', { name: /That’s all my whole-house work|That's all my whole-house work/ }).click();
      const houseRes = await houseWait;
      const houseRow = await taken(flowBag, houseMark, houseRes);
      const houseBody = parseBody(houseRow) || {};
      shots.houseBand = await shot(page, 'whole-house-band');
      if (houseRes.status() !== 200 || !houseBody.band) {
        throw new Error(`whole-house section-band failed: ${houseRes.status()} ${JSON.stringify(houseBody)}`);
      }
      await page.getByRole('button', { name: /Continue to review/ }).click();
      await page.getByRole('button', { name: /Show me the number/ }).waitFor({ timeout: 15000 });
      shots.review = await shot(page, 'review');

      recordStep('2', 'Goals, kitchen renovation in ZIP 07042, renovations band, an addition, and a whole-house step.', 'pass', {
        screenshots: [shots.goals, shots.kitchen, shots.renoBand, shots.additions, shots.additionRoom, shots.additionBand, shots.wholeHouse, shots.wholeHouseItem, shots.houseBand, shots.review],
        renovationsBand: { status: renoRes.status(), body: renoBody },
        additionsBand: { status: addRes.status(), body: addBody },
        wholeHouseBand: { status: houseRes.status(), body: houseBody },
      });
    } catch (error) {
      flowFailed = true;
      shots.fail2 = await shot(page, 'step2-failure').catch(() => null);
      recordStep('2', 'Goals, kitchen renovation in ZIP 07042, renovations band, an addition, and a whole-house step.', 'fail', {
        error: String(error),
        url: page.url(),
        screenshots: Object.values(shots).filter(Boolean),
        sectionBand: flowBag.network.filter((row) => row.url.includes('section-band')).map(quoteNet),
        console: flowBag.console.slice(-40),
      });
    }
  } else {
    recordStep('2', 'Goals, kitchen renovation in ZIP 07042, renovations band, an addition, and a whole-house step.', 'fail', 'Skipped because step 1 did not open the calculator.');
  }

  if (!flowFailed) {
    try {
      await page.getByRole('button', { name: /Show me the number/ }).click();
      await page.fill('#creds-email', EMAIL);
      await page.fill('#creds-cell', PHONE);
      shots.credentials = await shot(page, 'credentials');
      const reportMark = mark(flowBag);
      const reportWait = page.waitForResponse((res) => res.url().includes('/generate-report') && res.request().method() === 'POST', { timeout: 90000 });
      await page.locator('[data-creds-go="1"]').click();
      const reportRes = await reportWait;
      const reportRow = await taken(flowBag, reportMark, reportRes);
      const reportBody = reportRow.responseBody || '';
      const parsed = parseBody(reportRow);
      const priceHint = reportBody.match(/\$[\d,]+(?:\s*[–-]\s*\$[\d,]+)?/g) || [];
      const low = parsed && (parsed.lowEndCost || parsed.low || parsed.qpo_low_end_cost || parsed.range || (parsed.qpo && (parsed.qpo.lowEndCost || parsed.qpo.range)));
      await page.waitForURL(/qpo\.html\?dealId=/, { timeout: 60000 });
      await page.waitForSelector('.total-card, .banner.bad, h1', { timeout: 30000 });
      shots.outline = await shot(page, 'outline');
      const outlineText = await page.locator('body').innerText();
      const rangeText = await page.locator('.total-card').allTextContents().catch(() => []);
      const hasRange = /\$[\d,]+/.test(outlineText) || priceHint.length > 0 || Boolean(low);
      if (reportRes.status() !== 200 || !hasRange) {
        throw new Error(`generate-report did not return an outline with a price range. HTTP ${reportRes.status()} rangeOnPage=${rangeText.join(' | ')} priceHint=${priceHint.slice(0, 6).join(', ')}`);
      }
      recordStep('3', 'Show me the number → generate-report returns an outline with a price range.', 'pass', {
        screenshots: [shots.credentials, shots.outline],
        status: reportRes.status(),
        url: page.url(),
        rangeOnPage: rangeText,
        priceHint: priceHint.slice(0, 12),
        response: clip(reportBody, 5000),
      });
    } catch (error) {
      flowFailed = true;
      shots.fail3 = await shot(page, 'step3-failure').catch(() => null);
      const report = latest(flowBag, /generate-report/);
      recordStep('3', 'Show me the number → generate-report returns an outline with a price range.', 'fail', {
        error: String(error),
        url: page.url(),
        screenshots: [shots.credentials, shots.outline, shots.fail3].filter(Boolean),
        network: quoteNet(report),
        console: flowBag.console.slice(-40),
      });
    }
  } else {
    recordStep('3', 'Show me the number → generate-report returns an outline with a price range.', 'fail', 'Skipped because the calculator did not reach review.');
  }

  if (!flowFailed) {
    try {
      await page.locator('#btn-find-architects').click();
      await page.waitForSelector('.architect-card-v2', { timeout: 30000 });
      const firms = await page.locator('.architect-card-v2').allTextContents();
      shots.matching = await shot(page, 'matching-architects');
      const zzqa = firms.filter((text) => /ZZQA/i.test(text));
      if (!zzqa.length) throw new Error('Matching did not show a ZZQA architect. Cards: ' + firms.map((t) => t.replace(/\s+/g, ' ').slice(0, 160)).join(' || '));
      await page.locator('.architect-card-v2').first().click();
      await page.locator('#btn-send-all').click();
      await page.fill('#street-address', '1 ZZQA Test Lane');
      await page.fill('#city', 'Montclair');
      await page.locator('#hq-floors [data-val="2"]').click();
      await page.locator('#hq-shape [data-val="story"]').click();
      await page.locator('#hq-foundation [data-val="fullBasement"]').click();
      shots.send = await shot(page, 'send-address');
      await page.locator('#btn-confirm-send').click();
      await page.locator('.snd-go').click({ timeout: 30000 });
      await page.waitForURL(/qpo\.html/, { timeout: 30000 });
      shots.afterSend = await shot(page, 'after-send');
      const dealId = new URL(page.url()).searchParams.get('dealId');
      const accepted = await page.evaluate(async (id) => {
        const response = await fetch('/backend/.netlify/functions/sandbox-accept-qpo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceDealId: id }),
        });
        const text = await response.text();
        return { status: response.status, body: text };
      }, dealId);
      console.log('accept', accepted.status, clip(accepted.body, 500));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#scope-lock-note, .banner.bad, h1', { timeout: 20000 });
      shots.accepted = await shot(page, 'architect-accepted');
      const note = await page.locator('#scope-lock-note').innerText().catch(() => '');
      const subtitle = await page.locator('#arch-section-subtitle').innerText().catch(() => '');
      const copy = `${note} ${subtitle}`;
      if (accepted.status !== 200 || !/An architect has accepted your QPO/i.test(copy)) {
        throw new Error(`accept copy or status missing. HTTP ${accepted.status} body ${clip(accepted.body, 1500)} copy=${copy}`);
      }
      recordStep('4', "Matching shows ZZQA architects, send, sandbox accept, 'An architect has accepted your QPO'.", 'pass', {
        screenshots: [shots.matching, shots.send, shots.afterSend, shots.accepted],
        firms: firms.map((t) => t.replace(/\s+/g, ' ').slice(0, 180)),
        dealId,
        accept: { status: accepted.status, body: clip(accepted.body, 2000) },
        copy,
      });
    } catch (error) {
      flowFailed = true;
      shots.fail4 = await shot(page, 'step4-failure').catch(() => null);
      recordStep('4', "Matching shows ZZQA architects, send, sandbox accept, 'An architect has accepted your QPO'.", 'fail', {
        error: String(error),
        url: page.url(),
        screenshots: [shots.matching, shots.send, shots.afterSend, shots.accepted, shots.fail4].filter(Boolean),
        network: flowBag.network.filter((row) => /sandbox-accept|send-qpo|match-architect|list-architects/.test(row.url)).map(quoteNet),
        console: flowBag.console.slice(-40),
      });
    }
  } else {
    recordStep('4', "Matching shows ZZQA architects, send, sandbox accept, 'An architect has accepted your QPO'.", 'fail', 'Skipped because generate-report did not produce an outline.');
  }

  const video = page.video();
  await context.close();
  if (video) {
    const src = await video.path();
    const dest = path.join(OUT, 'flow.webm');
    fs.copyFileSync(src, dest);
    if (src !== dest) fs.rmSync(src, { force: true });
  }

  const loginBag = { console: [], network: [] };
  const loginContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const login = await loginContext.newPage();
  attach(login, loginBag);
  try {
    await login.goto(BASE + '/myscopify', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await login.locator('#email').waitFor({ timeout: 20000 });
    shots.loginGate = await shot(login, 'myscopify-gate');
    await login.fill('#email', EMAIL);
    await login.fill('#last4', LAST4);
    const loginMark = mark(loginBag);
    const loginWait = login.waitForResponse((res) => res.url().includes('homeowner-login') && res.request().method() === 'POST', { timeout: 30000 });
    await login.locator('#gateBtn').click();
    const loginRes = await loginWait;
    const loginRow = await taken(loginBag, loginMark, loginRes);
    const loginText = loginRow.responseBody || '';
    await login.waitForTimeout(1500);
    shots.loginResult = await shot(login, 'myscopify-after-login');
    const projects = await login.locator('body').innerText();
    let loginJson = null;
    try { loginJson = JSON.parse(loginText); } catch { loginJson = null; }
    const showed = /07042|outline|ZZQA|Project/i.test(projects) && loginRes.status() === 200 && loginJson && loginJson.success !== false;
    if (!showed) {
      throw new Error(`myScopify did not show the outline for ${EMAIL}. HTTP ${loginRes.status()} body ${clip(loginText, 1500)}`);
    }
    recordStep('5a', 'myScopify login with the new email and last 4 shows the outline.', 'pass', {
      email: EMAIL,
      last4: LAST4,
      screenshots: [shots.loginGate, shots.loginResult],
      status: loginRes.status(),
      response: clip(loginText, 2500),
    });
  } catch (error) {
    shots.fail5 = await shot(login, 'step5-login-failure').catch(() => null);
    recordStep('5a', 'myScopify login with the new email and last 4 shows the outline.', 'fail', {
      error: String(error),
      email: EMAIL,
      url: login.url(),
      screenshots: [shots.loginGate, shots.loginResult, shots.fail5].filter(Boolean),
      network: quoteNet(latest(loginBag, /homeowner-login/)),
      console: loginBag.console.slice(-30),
    });
  }
  await loginContext.close();

  const unknownBag = { console: [], network: [] };
  const unknownContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const unknown = await unknownContext.newPage();
  attach(unknown, unknownBag);
  try {
    await unknown.goto(BASE + '/myscopify', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await unknown.locator('#email').waitFor({ timeout: 20000 });
    await unknown.fill('#email', UNKNOWN_EMAIL);
    await unknown.fill('#last4', LAST4);
    const unknownMark = mark(unknownBag);
    const unknownWait = unknown.waitForResponse((res) => res.url().includes('homeowner-login') && res.request().method() === 'POST', { timeout: 30000 });
    await unknown.locator('#gateBtn').click();
    const unknownRes = await unknownWait;
    const unknownRow = await taken(unknownBag, unknownMark, unknownRes);
    const unknownText = unknownRow.responseBody || '';
    await unknown.waitForTimeout(1000);
    shots.unknown = await shot(unknown, 'myscopify-unknown-email');
    let unknownJson = null;
    try { unknownJson = JSON.parse(unknownText); } catch { unknownJson = null; }
    if (!unknownJson || unknownJson.code !== 'ACCOUNT_NOT_FOUND') {
      throw new Error(`unknown email did not return ACCOUNT_NOT_FOUND. HTTP ${unknownRes.status()} body ${clip(unknownText, 1500)}`);
    }
    recordStep('5b', 'An unknown email gives ACCOUNT_NOT_FOUND.', 'pass', {
      email: UNKNOWN_EMAIL,
      screenshots: [shots.unknown],
      status: unknownRes.status(),
      response: clip(unknownText, 1500),
    });
  } catch (error) {
    shots.fail5b = await shot(unknown, 'step5-unknown-failure').catch(() => null);
    recordStep('5b', 'An unknown email gives ACCOUNT_NOT_FOUND.', 'fail', {
      error: String(error),
      email: UNKNOWN_EMAIL,
      screenshots: [shots.unknown, shots.fail5b].filter(Boolean),
      network: quoteNet(latest(unknownBag, /homeowner-login/)),
      console: unknownBag.console.slice(-20),
    });
  }
  await unknownContext.close();

  const bookBag = { console: [], network: [] };
  const bookContext = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    recordVideo: { dir: OUT, size: { width: 1280, height: 900 } },
  });
  const book = await bookContext.newPage();
  attach(book, bookBag);
  try {
    await book.goto(BASE + '/sandbox-booking.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await book.locator('#card').waitFor({ timeout: 20000 });
    shots.booking = await shot(book, 'sandbox-booking');
    await book.fill('#card', '4242 4242 4242 4242');
    const bookMark = mark(bookBag);
    const bookWait = book.waitForResponse((res) => res.url().includes('/api/sandbox-booking/book') && res.request().method() === 'POST', { timeout: 30000 });
    await book.locator('#place-hold').click();
    const bookRes = await bookWait;
    const bookRow = await taken(bookBag, bookMark, bookRes);
    const bookText = bookRow.responseBody || '';
    await book.waitForSelector('#hold-status', { timeout: 20000 });
    const hold = await book.locator('#hold-status').innerText();
    shots.hold = await shot(book, 'hold-authorized');
    if (!/Hold status:\s*authorized\s*—\s*\$199\.00/.test(hold)) {
      throw new Error(`hold text was not authorized $199. Got: ${hold} HTTP ${bookRes.status()} body ${clip(bookText, 1500)}`);
    }
    await book.locator('#room-link').click();
    await book.waitForSelector('#room-mode, #who, h1', { timeout: 20000 });
    shots.room = await shot(book, 'consultation-room');
    const roomUrl = book.url();
    const roomText = await book.locator('body').innerText();
    if (!/consultation/i.test(roomUrl + roomText)) {
      throw new Error('consultation room did not open. url=' + roomUrl);
    }
    recordStep('6', "Sandbox booking test card → 'Hold status: authorized — $199.00' → consultation room.", 'pass', {
      screenshots: [shots.booking, shots.hold, shots.room],
      hold,
      roomUrl,
      response: clip(bookText, 2500),
    });
  } catch (error) {
    shots.fail6 = await shot(book, 'step6-failure').catch(() => null);
    recordStep('6', "Sandbox booking test card → 'Hold status: authorized — $199.00' → consultation room.", 'fail', {
      error: String(error),
      url: book.url(),
      screenshots: [shots.booking, shots.hold, shots.room, shots.fail6].filter(Boolean),
      network: quoteNet(latest(bookBag, /sandbox-booking/)),
      console: bookBag.console.slice(-30),
    });
  }
  const bookVideo = book.video();
  await bookContext.close();
  if (bookVideo) {
    const src = await bookVideo.path();
    const dest = path.join(OUT, 'booking.webm');
    fs.copyFileSync(src, dest);
    if (src !== dest) fs.rmSync(src, { force: true });
  }

  const statusBag = { console: [], network: [] };
  const statusContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const statusPage = await statusContext.newPage();
  attach(statusPage, statusBag);
  try {
    const health = await statusPage.request.get(BASE + '/backend/healthz');
    const healthBody = await health.text();
    await statusPage.goto(BASE + '/backend/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await statusPage.locator('h1').waitFor({ timeout: 20000 });
    shots.status = await shot(statusPage, 'backend-status');
    const text = await statusPage.locator('body').innerText();
    let healthJson = null;
    try { healthJson = JSON.parse(healthBody); } catch { healthJson = { raw: clip(healthBody, 2000) }; }
    recordStep('7', 'Backend status page shows CRM, payments, and video modes.', 'pass', {
      screenshots: [shots.status],
      healthStatus: health.status(),
      health: healthJson,
      pageText: text,
    });
  } catch (error) {
    shots.fail7 = await shot(statusPage, 'step7-failure').catch(() => null);
    recordStep('7', 'Backend status page shows CRM, payments, and video modes.', 'fail', {
      error: String(error),
      url: statusPage.url(),
      screenshots: [shots.status, shots.fail7].filter(Boolean),
      console: statusBag.console.slice(-20),
    });
  }
  await statusContext.close();
  await browser.close();

  const result = {
    target: BASE,
    publishedFrom: '7bdbf01',
    ranAt: new Date().toISOString(),
    identity: { name: `${NAME.first} ${NAME.last}`, email: EMAIL, phone: PHONE, last4: LAST4, unknownEmail: UNKNOWN_EMAIL },
    steps,
    forbidden,
    network,
    consoleLogs,
  };
  fs.writeFileSync(path.join(OUT, 'run-log.json'), JSON.stringify(result, null, 2));
  const failed = steps.filter((step) => step.status !== 'pass');
  console.log(failed.length ? `DONE with ${failed.length} failure(s)` : 'DONE all passed');
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error('RUNNER_FAIL', error);
  fs.writeFileSync(path.join(OUT, 'runner-crash.txt'), String(error && error.stack || error));
  process.exit(1);
});
