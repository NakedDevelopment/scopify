import { chromium } from 'playwright';
import fs from 'node:fs';

const homeowner = process.env.HOMEOWNER_URL || 'http://127.0.0.1:4173';
const backend = process.env.BACKEND_URL || 'http://127.0.0.1:4174';
const outDir = '/opt/cursor/artifacts';
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const failures = [];
function check(name, ok, detail) {
  if (!ok) failures.push(`${name}: ${detail}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

await page.goto(`${homeowner}/sandbox-booking.html`, { waitUntil: 'networkidle' });
await page.waitForSelector('#who');
const who = await page.locator('#who').innerText();
check('signed in as ZZQA', /ZZQA TestHomeowner/.test(who) && /zzqa\+homeowner@example\.com/.test(who), who);
await page.screenshot({ path: `${outDir}/sandbox-booking-form.png`, fullPage: true });

await page.fill('#card', '4000 0000 0000 0002');
await page.click('#place-hold');
await page.waitForFunction(() => document.querySelector('#form-error').textContent.includes('4242'));
const declined = await page.locator('#form-error').innerText();
check('non-4242 card refused', /4242 4242 4242 4242/.test(declined), declined);

await page.fill('#card', '4242 4242 4242 4242');
await page.click('#place-hold');
await page.waitForSelector('#hold-status[data-status="authorized"]');
const hold = await page.locator('#hold-status').innerText();
check('hold authorized for $199', /authorized/.test(hold) && /\$199\.00/.test(hold) && /4242/.test(hold), hold);
const detail = await page.locator('#hold-detail').innerText();
check('manual capture and fake mode', /manual/i.test(detail) && /fake/.test(detail), detail);
await page.screenshot({ path: `${outDir}/sandbox-booking-hold.png`, fullPage: true });

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
await mobile.goto(`${homeowner}/sandbox-booking.html`, { waitUntil: 'networkidle' });
await mobile.waitForSelector('#hold-status[data-status="authorized"]');
await mobile.screenshot({ path: `${outDir}/sandbox-booking-hold-mobile.png`, fullPage: true });
await mobile.close();

await page.click('#room-link');
await page.waitForSelector('#room-mode');
const roomMode = await page.locator('#room-mode').innerText();
const roomHold = await page.locator('#hold-status').innerText();
const placeholder = await page.locator('#placeholder').innerText();
check('consultation room opened', /sandbox-fake/i.test(roomMode), roomMode);
check('room shows hold', /authorized/.test(roomHold) && /\$199\.00/.test(roomHold), roomHold);
check('placeholder room copy', /placeholder/i.test(placeholder) && /Daily/i.test(placeholder), placeholder);
await page.screenshot({ path: `${outDir}/sandbox-consultation-room.png`, fullPage: true });

await page.goto(`${backend}/backend/`, { waitUntil: 'networkidle' });
const payments = (await page.locator('#payments-mode').innerText()).trim();
const video = (await page.locator('#video-mode').innerText()).trim();
check('payments mode fake', payments === 'fake', payments);
check('video mode fake', video === 'fake', video);
await page.screenshot({ path: `${outDir}/backend-status-modes.png`, fullPage: true });

await browser.close();
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
