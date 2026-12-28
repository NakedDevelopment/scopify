#!/usr/bin/env node
// Funnel Test 1 UAT against a local sandbox. ZZQA data only. // pragma: allowlist secret
// Refuses production hosts. Does not publish.

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { assertAllowedBase } = require(path.join(root, 'lib/scopify-runtime/forbidden-hosts.cjs'));

const outDir = process.env.FUNNEL_UAT_DIR || '/opt/cursor/artifacts/funnel-test1'; // pragma: allowlist secret
mkdirSync(outDir, { recursive: true });

const ports = { home: 52847, back: 58080, proxy: 55000 };
const children = [];
const results = [];

function start(name, script, port) {
  const child = spawn(process.execPath, [script], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      SCOPIFY_EXTERNAL_ACTIONS: 'disabled', // pragma: allowlist secret
      DISABLE_CRON: '1',
      STRIPE_MODE: 'test', // pragma: allowlist secret
      SCOPIFY_CRM_MODE: 'sandbox-fake',
      SCOPIFY_CUSTOMER_ROUTES: 'closed',
      SCOPIFY_MAILER: 'outbox',
      HUBSPOT_SANDBOX_TOKEN: '',
      HUBSPOT_ACCESS_TOKEN: '',
      HUBSPOT_TOKEN: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (chunk) => process.stdout.write(`[${name}] ${chunk}`));
  child.stderr.on('data', (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  children.push(child);
}

function waitFor(url) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      fetch(url).then(() => resolve()).catch(() => {
        if (Date.now() - started > 30000) reject(new Error(`timeout ${url}`));
        else setTimeout(tick, 200);
      });
    };
    tick();
  });
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

function record(id, title, status, detail, shots) {
  results.push({ id, title, status, detail, shots });
  console.log(`${status.toUpperCase()} ${id} ${title} — ${detail}`);
}

async function tick(page, selector) {
  const box = page.locator(selector);
  await box.waitFor({ state: 'visible', timeout: 10000 });
  if (!(await box.isChecked())) await box.click();
}

async function walkChallenger(page) {
  await page.getByRole('button', { name: /Start with your goals/ }).click();
  await page.waitForSelector('[data-goal]', { timeout: 10000 });
  await tick(page, '[data-goal="open-concept-living"]');
  await tick(page, '[data-goal="working-kitchen"]');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await page.waitForSelector('[data-ptype="renovation"]', { timeout: 10000 });
  await tick(page, '[data-ptype="renovation"]');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await page.waitForSelector('[data-rpick="COOKING|Kitchen"]', { timeout: 10000 });
  await tick(page, '[data-rpick="COOKING|Kitchen"]');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await page.waitForSelector('#zipCode', { timeout: 15000 });
  await page.fill('#zipCode', '07042');
  await page.getByRole('button', { name: /^Continue/ }).click();
  await page.waitForSelector('#budgetRange', { timeout: 20000 });
  await page.waitForFunction(() => {
    const btn = document.querySelector('[data-budgetcheck]');
    return btn && !btn.disabled; // pragma: allowlist secret
  }, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.locator('#budgetRange').evaluate((el) => {
    el.value = '400000';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.locator('[data-budgetcheck]').click();
  await page.getByRole('button', { name: /Fine-tune|Bring it|Find where/ }).click();
  for (let i = 0; i < 24; i++) {
    if (await page.getByRole('button', { name: /Show me the number/ }).count()) break;
    const looks = page.getByRole('button', { name: /Looks good/ });
    if (await looks.count()) {
      await looks.first().click();
      await page.waitForTimeout(250);
      continue;
    }
    const reveal = page.locator('button[data-reveal]:not([disabled])'); // pragma: allowlist secret
    if (await reveal.count()) {
      await reveal.first().click();
      await page.waitForTimeout(900);
      continue;
    }
    const cont = page.getByRole('button', { name: /^Continue/ });
    if (await cont.count() && await cont.first().isEnabled()) {
      await cont.first().click();
      await page.waitForTimeout(400);
      continue;
    }
    await page.waitForTimeout(400);
  }
  await page.waitForSelector('text=Show me the number', { timeout: 15000 });
  const floors = page.locator('[data-hq="numStories"][data-val="2"]');
  if (await floors.count()) await floors.click();
  const shape = page.locator('[data-hq="houseShape"][data-val="story"]');
  if (await shape.count()) await shape.click();
  const found = page.locator('[data-hq="foundationType"][data-val="fullBasement"]');
  if (await found.count()) await found.click();
  const walk = page.locator('[data-hq="walkOutBasement"][data-val="no"]');
  if (await walk.count()) await walk.click();
}

async function run() {
  start('home', path.join(root, 'artifacts/scopify-homeowner/server.mjs'), ports.home);
  start('back', path.join(root, 'artifacts/api-server/server.mjs'), ports.back);
  await waitFor(`http://127.0.0.1:${ports.home}/healthz`);
  await waitFor(`http://127.0.0.1:${ports.back}/backend/healthz`);
  const proxy = createServer((req, res) => {
    const targetPort = (req.url || '').startsWith('/backend') || (req.url || '').startsWith('/api') || (req.url || '').startsWith('/.netlify/functions')
      ? ports.back
      : ports.home;
    const headers = { ...req.headers, host: `127.0.0.1:${targetPort}` };
    headers['x-forwarded-host'] = req.headers.host;
    headers['x-forwarded-proto'] = 'http';
    const upstream = require('node:http').request({
      hostname: '127.0.0.1', port: targetPort, path: req.url, method: req.method, headers,
    }, (up) => {
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    });
    upstream.on('error', () => { res.statusCode = 502; res.end('proxy error'); });
    req.pipe(upstream);
  });
  await new Promise((resolve) => proxy.listen(ports.proxy, '127.0.0.1', resolve));
  children.push({ kill: () => proxy.close() });
  const home = `http://127.0.0.1:${ports.proxy}`;
  assertAllowedBase(home);

  const browser = await chromium.launch();
  try {
    for (const width of [1440, 375]) {
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      const page = await context.newPage();
      const tag = String(width);

      await page.goto(home + '/go/sweebe?utm_source=qa&utm_medium=uat&utm_campaign=test1&utm_content=hero&utm_term=outline', { waitUntil: 'networkidle' }); // pragma: allowlist secret
      const firstArm = await page.evaluate(() => window.SCOPIFY_FUNNEL && window.SCOPIFY_FUNNEL.arm);
      const brand = await page.getByText('Sweebe Architecture').count();
      const powered = await page.getByText(/Powered by Scopify/).count();
      const firmLink = await page.locator('a[href*="sweebearchitecture.com"]').count();
      await page.reload({ waitUntil: 'networkidle' });
      const secondArm = await page.evaluate(() => window.SCOPIFY_FUNNEL && window.SCOPIFY_FUNNEL.arm);
      const u1shots = [await shot(page, `u1-assign-${tag}.png`)];
      record(`U1-${tag}`, 'Traffic link assigns and sticks', firstArm && firstArm === secondArm && brand && powered && firmLink ? 'pass' : 'fail', `${firstArm} -> ${secondArm}; brand=${brand} powered=${powered} link=${firmLink}`, u1shots);

      await page.goto(home + '/wl/sweebe?variant=control', { waitUntil: 'networkidle' });
      const gateVisible = await page.locator('#wl-name').count();
      const startDisabled = await page.locator('#wl-start').isDisabled(); // pragma: allowlist secret
      await page.click('#wl-start', { force: true }).catch(() => {});
      const stillLanding = await page.locator('#wl-name').count();
      await page.fill('#wl-name', 'ZZQA Homeowner');
      await page.fill('#wl-zip', '07042');
      await page.fill('#wl-email', `zzqa+control.${width}@example.com`);
      await page.fill('#wl-cell', '2015550199');
      const enabled = await page.locator('#wl-start').isEnabled();
      await page.click('#wl-start');
      await page.waitForSelector('.goals-h1, [data-goal], [data-tag]', { timeout: 10000 });
      const u2shots = [await shot(page, `u2-control-${tag}.png`)];
      record(`U2-${tag}`, 'Forced control gate then wizard', gateVisible && startDisabled && stillLanding && enabled ? 'pass' : 'fail', 'gate blocked until ZZQA fields, then wizard opened', u2shots); // pragma: allowlist secret

      await context.clearCookies();
      await page.goto(home + '/wl/sweebe?variant=challenger&utm_source=qa&utm_medium=uat&utm_campaign=test1&utm_content=hero&utm_term=outline', { waitUntil: 'networkidle' }); // pragma: allowlist secret
      const proof = await page.locator('#wl-proof').count();
      const lisa = await page.getByText('Lisa G.').count();
      const sample = await page.getByText(/ZIP 07043/).count();
      const u4c = [await shot(page, `u4-challenger-${tag}.png`)];
      try {
        await walkChallenger(page);
      } catch (error) {
        await shot(page, `u3-walk-fail-${tag}.png`);
        throw new Error((error && error.message) + ' | page: ' + (await page.locator('body').innerText()).slice(0, 400));
      }
      const noContact = (await page.locator('#wl-name').count()) === 0 && (await page.locator('#creds-email').count()) === 0;
      await page.getByRole('button', { name: /Show me the number/ }).click();
      await page.waitForSelector('#wl-name', { timeout: 10000 });
      const u3mid = await shot(page, `u3-gate-${tag}.png`);
      await page.fill('#wl-name', 'ZZQA Homeowner');
      await page.fill('#wl-zip', '07042');
      await page.fill('#wl-email', `zzqa+challenger.${width}@example.com`);
      await page.fill('#wl-cell', '2015550199');
      await page.click('[data-wl-gate]');
      let utm = {};
      for (let i = 0; i < 10; i++) {
        utm = await page.evaluate(async () => {
          const r = await fetch('/funnel/lead-utm.json', { credentials: 'same-origin' });
          return r.json();
        });
        if (utm && utm.ok) break;
        await page.waitForTimeout(400);
      }
      const u3shots = [u3mid, await shot(page, `u3-after-${tag}.png`)];
      record(`U3-${tag}`, 'Challenger walk, gate at review, submit', noContact ? 'pass' : 'fail', 'walked without contact; gate opened at Show me the number', u3shots);
      record(`U4-${tag}`, 'Proof band on challenger', proof && lisa && sample ? 'pass' : 'fail', `proof=${proof} lisa=${lisa} sample=${sample}`, u4c);
      record(`U5-${tag}`, 'UTMs on sandbox lead', utm.utm_source === 'qa' && utm.utm_campaign === 'test1' && utm.utm_medium === 'uat' && utm.utm_content === 'hero' && utm.utm_term === 'outline' ? 'pass' : 'fail', JSON.stringify(utm), []); // pragma: allowlist secret

      await page.goto(home + '/wl/sweebe?variant=control', { waitUntil: 'networkidle' });
      const controlProof = await page.locator('#wl-proof').count();
      const controlLisa = await page.getByText('Lisa G.').count();
      const u4k = [await shot(page, `u4-control-${tag}.png`)];
      record(`U4c-${tag}`, 'Proof band absent on control', controlProof === 0 && controlLisa === 0 ? 'pass' : 'fail', `proof=${controlProof}`, u4k);

      await context.close();
    }

    const board = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await board.goto(home + '/scoreboard', { waitUntil: 'networkidle' });
    const text = await board.locator('body').innerText();
    await board.locator('#includeQa').check();
    await board.waitForTimeout(400);
    const qaText = await board.locator('body').innerText();
    const qaJson = await board.evaluate(async () => {
      const r = await fetch('/funnel/scoreboard.json?includeQa=1');
      return r.json();
    });
    const u6 = [await shot(board, 'u6-scoreboard-1440.png')];
    await board.setViewportSize({ width: 375, height: 812 });
    u6.push(await shot(board, 'u6-scoreboard-375.png'));
    const qaEvents = qaJson.arms.control.gateSubmits + qaJson.arms.challenger.gateSubmits;
    record('U6', 'Scoreboard events and guardrail', /Not enough data yet/.test(text) && /Visitors/.test(text) && /QA included/.test(qaText) && qaEvents >= 2 ? 'pass' : 'fail', `qaGates=${qaEvents}; ${text.slice(0, 180)}`, u6); // pragma: allowlist secret

    const homePage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const checks = [];
    for (const route of ['/', '/?lp=a', '/boston', '/measure.js']) {
      const res = await homePage.goto(home + route, { waitUntil: 'domcontentloaded' });
      const body = await res.text();
      const leaked = body.includes('window.SCOPIFY_FUNNEL=');
      checks.push(`${route}:${res.status()}:${leaked ? 'funnel-leak' : 'ok'}`);
      if (route !== '/measure.js') await shot(homePage, `u7-${route.replace(/[^a-z0-9]+/gi, '_') || 'root'}-1440.png`);
    }
    await homePage.setViewportSize({ width: 375, height: 812 });
    await homePage.goto(home + '/', { waitUntil: 'domcontentloaded' });
    await shot(homePage, 'u7-root-375.png');
    record('U7', 'Existing routes unchanged', checks.every((row) => row.includes(':200:ok') || row.includes('measure.js:200:ok')) ? 'pass' : 'fail', checks.join(' '), []);
  } finally {
    await browser.close();
    for (const child of children) child.kill('SIGTERM');
  }

  writeFileSync(path.join(outDir, 'uat-results.json'), JSON.stringify(results, null, 2));
  const failed = results.filter((row) => row.status !== 'pass');
  if (failed.length) {
    console.error('FAILED', failed.map((row) => row.id).join(', '));
    process.exit(1);
  }
}

run().catch((error) => {
  console.error(error);
  for (const child of children) child.kill('SIGTERM');
  process.exit(1);
});
