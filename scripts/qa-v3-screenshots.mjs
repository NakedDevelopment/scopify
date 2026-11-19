#!/usr/bin/env node
/**
 * QA screenshot capture for Scopify v3 design comparison.
 * Usage: node scripts/qa-v3-screenshots.mjs [--design-port=8765]
 */
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs/scopify3-design/qa-screenshots');
const LIVE = 'https://scopify-starter.replit.app';
const designPort = parseInt(process.argv.find((a) => a.startsWith('--design-port='))?.split('=')[1] || '8765', 10);
const DESIGN = `http://127.0.0.1:${designPort}`;

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '375', width: 375, height: 812 },
];

const FIXTURE_DATA = {
  firstName: 'Jordan',
  lastName: 'Example',
  email: 'fixture@example.com',
  phone: '(555) 555-0199',
  zip: '07042',
  bedrooms: 3,
  bathsFull: 2,
  bathsHalf: 1,
  homeType: '2story',
  foundation: 'full-basement',
  goalTags: ['open-concept-living', 'working-kitchen'],
  spaces: [
    {
      uid: 'fix1',
      roomId: 'kitchen',
      mode: 'renovation',
      floor: '1st',
      intensity: 'Good Update / Reconfigure',
      finish: 'Good',
      builtIn: true,
      roomUpgrades: [],
      note: '',
    },
  ],
  upgrades: [{ uid: 'fixu1', id: 'exterior-paint', qty: 1, floor: 'exterior', note: '' }],
};

async function shot(page, relPath, url, opts = {}) {
  const dir = path.dirname(path.join(OUT, relPath));
  await mkdir(dir, { recursive: true });
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  if (opts.waitMs) await page.waitForTimeout(opts.waitMs);
  if (opts.setup) await opts.setup(page);
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(400);
    const file = relPath.replace(/\.png$/, '') + `-${vp.name}.png`;
    await page.screenshot({ path: path.join(OUT, file), fullPage: opts.fullPage !== false });
  }
}

async function designCalcStep(page, step) {
  await page.addInitScript(
    ({ step, data }) => {
      localStorage.setItem('scopify-calc-v4', JSON.stringify({ step, data }));
    },
    { step, data: FIXTURE_DATA },
  );
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const designPages = [
    ['design/landing', `${DESIGN}/Scopify%20Landing.html`],
    ['design/qpo', `${DESIGN}/qpo.html`],
    ['design/qpo-email', `${DESIGN}/qpo-email.html`],
    ['design/brand-id', `${DESIGN}/scopify-brand-id.html`],
    ['design/os-overview', `${DESIGN}/scopify-os.html`],
  ];

  for (const [name, url] of designPages) {
    await shot(page, `${name}.png`, url, { waitMs: 2000 });
  }

  const calcSteps = [
    [1, 'home'],
    [2, 'goals'],
    [3, 'reno'],
    [4, 'add'],
    [5, 'upgrades'],
    [6, 'contact'],
    [7, 'generating'],
  ];
  for (const [step, label] of calcSteps) {
    await shot(page, `design/calc-${label}.png`, `${DESIGN}/lead-magnet.html`, {
      setup: async (p) => designCalcStep(p, step),
      waitMs: 2500,
    });
  }
  await shot(page, `design/calc-results.png`, `${DESIGN}/lead-magnet.html`, {
    setup: async (p) => designCalcStep(p, 8),
    waitMs: 2500,
  });

  // myScopify design states
  await shot(page, `design/myscopify-signin.png`, `${DESIGN}/myscopify.html`);
  await shot(page, `design/myscopify-projects.png`, `${DESIGN}/myscopify.html#home`, {
    setup: async (p) => {
      await p.evaluate(() => {
        localStorage.setItem(
          'scopify-my-v1',
          JSON.stringify({ session: true, tab: 'projects', comments: {}, signed: false, sig: '' }),
        );
      });
    },
  });
  for (const tab of ['properties', 'profile']) {
    await shot(page, `design/myscopify-${tab}.png`, `${DESIGN}/myscopify.html#home`, {
      setup: async (p) => {
        await p.evaluate((t) => {
          localStorage.setItem(
            'scopify-my-v1',
            JSON.stringify({ session: true, tab: t, comments: {}, signed: false, sig: '' }),
          );
        }, tab);
      },
    });
  }
  await shot(page, `design/myscopify-contract.png`, `${DESIGN}/myscopify.html#contract`, {
    setup: async (p) => {
      await p.evaluate(() => {
        localStorage.setItem(
          'scopify-my-v1',
          JSON.stringify({ session: true, tab: 'projects', comments: { 0: 'Please clarify phase billing.' }, signed: false, sig: '' }),
        );
      });
    },
  });
  await shot(page, `design/myscopify-consult.png`, `${DESIGN}/myscopify.html#room`, {
    setup: async (p) => {
      await p.evaluate(() => {
        localStorage.setItem(
          'scopify-my-v1',
          JSON.stringify({ session: true, tab: 'projects', comments: {}, signed: false, sig: '', joined: true }),
        );
        localStorage.setItem(
          'scopify-qpo-state-v1',
          JSON.stringify({ sentTo: ['a'], booking: { label: 'Thu Nov 20 · 2:00 PM ET' } }),
        );
      });
    },
  });

  const markets = ['', 'boston', 'new-jersey', 'philadelphia', 'denver', 'los-angeles'];
  for (const m of markets) {
    const slug = m || 'home';
    const pathPart = m ? `/${m}` : '/';
    await shot(page, `live/landing-${slug}.png`, `${LIVE}${pathPart}`, { waitMs: 1500 });
  }

  for (let s = 1; s <= 5; s++) {
    await shot(page, `live/calc-step-${s}.png`, `${LIVE}/?v3fixture=1&calcStep=${s}`, { waitMs: 800 });
  }
  await shot(page, `live/calc-generating.png`, `${LIVE}/?v3fixture=1&calcStep=5&submitting=1`, { waitMs: 800 });

  const liveStatic = [
    ['live/qpo', '/qpo.html'],
    ['live/send', '/send.html'],
    ['live/success', '/success.html'],
    ['live/nj-success', '/nj-success.html'],
    ['live/myscopify', '/myscopify'],
    ['live/contract', '/contract.html'],
    ['live/consult-wrapup', '/consult-wrapup.html'],
    ['live/architect-sign-in', '/architect/sign-in'],
    ['live/architect-sign-up', '/architect/sign-up'],
    ['live/architect-home', '/architect/'],
    ['live/qpo-detail', '/architect/qpo-detail.html?v3fixture=1'],
    ['live/revisions', '/architect/revisions.html?v3fixture=1&dealId=fixture'],
    ['live/audit-editor', '/architect/audit-editor.html?v3fixture=1&dealId=fixture'],
    ['live/audit-print', '/architect/audit-print.html?v3fixture=1'],
    ['live/architect-terms', '/architect/architect-terms.html'],
    ['live/privacy', '/privacy-policy'],
    ['live/terms', '/terms-and-conditions'],
  ];
  for (const [name, p] of liveStatic) {
    await shot(page, `${name}.png`, `${LIVE}${p}`, { waitMs: 1200 });
  }

  await browser.close();
  console.log('Screenshots written to', OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});