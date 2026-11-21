#!/usr/bin/env node
/**
 * QA: side-by-side screenshots of production vs Prototype v2 HTML at the same width.
 * Usage:
 *   node scripts/capture-prototype-parity.mjs <screen> [prodBase] [protoPort] [outDir]
 *
 * Screens: landing, flow:0 … flow:5, calc, results, send, status:*, book, notnow
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';

const screen = process.argv[2] || 'landing';
const prodBase = (process.argv[3] || 'http://127.0.0.1:3000').replace(/\/$/, '');
const protoPort = parseInt(process.argv[4] || '8765', 10);
const outDir = process.argv[5] || '/opt/cursor/artifacts/scopify-prototype-v2-parity';

const protoDir = '/cursor/stores/bot/scopify-starter-design-1120/source/prototype-v2';
const protoFile = 'Scopify Prototype v2.html';

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
];

const prodRoutes = {
  landing: '/',
  'flow:0': '/?v3fixture=1&calcStep=2',
  'flow:1': '/?v3fixture=1&calcStep=3',
  'flow:2': '/?v3fixture=1&calcStep=4',
  'flow:3': '/?v3fixture=1&calcStep=5',
  'flow:4': '/?v3fixture=1&calcStep=6',
  'flow:5': '/?v3fixture=1&calcStep=7',
  calc: '/?v3fixture=1&calcStep=7&submitting=1',
  results: '/qpo.html?v3fixture=1',
  send: '/send.html?v3fixture=1',
  'status:sent': '/proto-post-fixture.html?v3fixture=1&screen=status:sent',
  'status:acc': '/proto-post-fixture.html?v3fixture=1&screen=status:acc',
  'status:booked': '/proto-post-fixture.html?v3fixture=1&screen=status:booked',
  book: '/proto-post-fixture.html?v3fixture=1&screen=book',
  notnow: '/proto-post-fixture.html?v3fixture=1&screen=notnow',
  'mail:ready': '/proto-post-fixture.html?v3fixture=1&screen=mail:ready',
  'mail:accepted': '/proto-post-fixture.html?v3fixture=1&screen=mail:accepted',
  'mail:reminder': '/proto-post-fixture.html?v3fixture=1&screen=mail:reminder',
  'mail:draft': '/proto-post-fixture.html?v3fixture=1&screen=mail:draft',
  'mail:final': '/proto-post-fixture.html?v3fixture=1&screen=mail:final',
  'mail:newlead': '/proto-post-fixture.html?v3fixture=1&screen=mail:newlead',
};

function startProtoServer() {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-m', 'http.server', String(protoPort), '--bind', '127.0.0.1'], {
      cwd: protoDir,
      stdio: 'ignore',
    });
    child.on('error', reject);
    setTimeout(() => resolve(child), 800);
  });
}

async function jumpProto(page, scr) {
  await page.goto(`http://127.0.0.1:${protoPort}/${encodeURIComponent(protoFile)}`, {
    waitUntil: 'networkidle',
    timeout: 60000,
  });
  if (scr === 'landing') return;
  await page.evaluate((s) => {
    if (typeof jumpTo === 'function') jumpTo(s);
  }, scr);
  await page.waitForTimeout(600);
}

const server = await startProtoServer();
await mkdir(outDir, { recursive: true });

try {
  const browser = await chromium.launch({ headless: true });
  for (const vp of widths) {
    const protoPage = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    await jumpProto(protoPage, screen);
    const protoPath = path.join(outDir, `${screen}-prototype-${vp.name}.png`);
    await protoPage.screenshot({ path: protoPath, fullPage: true });

    const prodPage = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const route = prodRoutes[screen] || '/';
    await prodPage.goto(prodBase + route, { waitUntil: 'networkidle', timeout: 90000 });
    if (screen === 'flow:0') {
      await prodPage.waitForTimeout(400);
    } else {
      await prodPage.waitForTimeout(800);
    }
    const prodPath = path.join(outDir, `${screen}-production-${vp.name}.png`);
    await prodPage.screenshot({ path: prodPath, fullPage: true });
    console.log('wrote', screen, vp.name, '\n ', prodPath, '\n ', protoPath);
    await protoPage.close();
    await prodPage.close();
  }
  await browser.close();
} finally {
  server.kill();
}