#!/usr/bin/env node
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

const execFileAsync = promisify(execFile);

const base = process.argv[2] || 'http://127.0.0.1:3000';
const outDir = process.argv[3] || '/opt/cursor/artifacts/scopify-landing-design-1120';
const designHero = process.argv[4] || '/cursor/stores/bot/scopify-starter-design-1120/2-design-target.png';

const routes = [
  { id: 'landing-home', path: '/' },
  { id: 'landing-san-francisco', path: '/san-francisco' },
  { id: 'landing-boston', path: '/boston' },
];

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true });

for (const route of routes) {
  for (const vp of widths) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const url = base.replace(/\/$/, '') + route.path;
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1200);
    const file = `${route.id}-${vp.name}.png`;
    await page.screenshot({ path: path.join(outDir, file), fullPage: true });
    await page.close();
    console.log('wrote', file);
  }
}

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(base.replace(/\/$/, '') + '/san-francisco', { waitUntil: 'networkidle', timeout: 60000 });
await page.waitForTimeout(1200);
const heroOnly = path.join(outDir, 'landing-hero-built-1440.png');
await page.locator('.lp-design-hero').screenshot({ path: heroOnly });
await page.close();
await browser.close();

const sidePath = path.join(outDir, 'hero-side-by-side-1440.png');
const targetCrop = path.join(outDir, '_target-crop.png');
const builtCrop = path.join(outDir, '_built-crop.png');
try {
  await execFileAsync('convert', [
    designHero, '-resize', '720x400^', '-gravity', 'North', '-extent', '720x400',
    targetCrop,
  ]);
  await execFileAsync('convert', [heroOnly, '-resize', '720x400^', '-gravity', 'North', '-extent', '720x400', builtCrop]);
  await execFileAsync('convert', [targetCrop, builtCrop, '+append', sidePath]);
  console.log('wrote hero-side-by-side-1440.png');
} catch (e) {
  console.warn('side-by-side skipped (ImageMagick):', e.message);
}