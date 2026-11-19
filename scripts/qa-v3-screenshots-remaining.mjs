import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/scopify3-design/qa-screenshots');
const LIVE = 'https://scopify-starter.replit.app';
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '375', width: 375, height: 812 },
];
const pages = [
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
  ['live/calc-generating', '/?v3fixture=1&calcStep=5&submitting=1'],
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, p] of pages) {
  await page.goto(LIVE + p, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForTimeout(1500);
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.screenshot({ path: path.join(OUT, `${name}-${vp.name}.png`), fullPage: true });
  }
  console.log('ok', name);
}
await browser.close();