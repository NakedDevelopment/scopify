#!/usr/bin/env node
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium } from 'playwright';

const execFileAsync = promisify(execFile);

const base = process.argv[2] || 'http://127.0.0.1:3000';
const outDir = process.argv[3] || '/opt/cursor/artifacts/scopify-starter-design-1120/calculator-step1';
const designTarget =
  process.argv[4] ||
  '/cursor/stores/bot/scopify-starter-design-1120/4-calculator-step1-design-target.png';

const widths = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true });

for (const vp of widths) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
  const url = base.replace(/\/$/, '') + '/?start=1';
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
  await page.locator('[data-go="2"]').first().click();
  await page.waitForSelector('.running-total', { timeout: 15000 });
  await page.waitForTimeout(600);
  const file = `calculator-step1-home-${vp.name}.png`;
  await page.screenshot({ path: path.join(outDir, file), fullPage: true });
  console.log('wrote', file);
  await page.close();
}

await browser.close();

const sidePath = path.join(outDir, 'calculator-step1-side-by-side-1440.png');
const built = path.join(outDir, 'calculator-step1-home-1440.png');
try {
  await execFileAsync('python3', [
    '-c',
    [
      'from PIL import Image',
      `a=Image.open("${designTarget}").convert("RGB")`,
      `b=Image.open("${built}").convert("RGB")`,
      'def crop_top(im):',
      '    w,h2=im.size',
      '    th=min(h2,1100)',
      '    c=im.crop((0,0,w,th))',
      '    nh=int(th*720/w)',
      '    return c.resize((720,nh), Image.Resampling.LANCZOS)',
      'ta,tb=crop_top(a),crop_top(b)',
      'out=Image.new("RGB",(1440,max(ta.height,tb.height)))',
      'out.paste(ta,(0,0))',
      'out.paste(tb,(720,0))',
      `out.save("${sidePath}")`,
    ].join('\n'),
  ]);
  console.log('wrote calculator-step1-side-by-side-1440.png');
} catch (e) {
  console.warn('side-by-side skipped:', e.message);
}