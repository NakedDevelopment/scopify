#!/usr/bin/env node
// Quick Playwright check: homeowner pages must not show Google-tag comment text.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = 52861;
const leaks = [
  'GA4 (28 Oct 2026)',
  'the funnel before Generate',
  'pragma: allowlist secret',
];

const child = spawn(process.execPath, [path.join(root, 'artifacts/scopify-homeowner/server.mjs')], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    SCOPIFY_EXTERNAL_ACTIONS: 'disabled', // pragma: allowlist secret
    DISABLE_CRON: '1',
    STRIPE_MODE: 'test', // pragma: allowlist secret
    SCOPIFY_CRM_MODE: 'sandbox-fake',
    SCOPIFY_CUSTOMER_ROUTES: 'closed',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

function waitFor() {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      fetch(`http://127.0.0.1:${port}/healthz`).then(() => resolve()).catch(() => {
        if (Date.now() - started > 20000) reject(new Error('homeowner did not start'));
        else setTimeout(tick, 200);
      });
    };
    tick();
  });
}

try {
  await waitFor();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const routes = ['/', '/wl/sweebe?variant=control', '/wl/sweebe?variant=challenger'];
  for (const route of routes) {
    await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: 'networkidle' });
    const text = await page.locator('body').innerText();
    for (const leak of leaks) {
      if (text.includes(leak)) {
        throw new Error(`${route} shows comment text: ${leak}`);
      }
    }
    console.log(`PASS ${route}`);
  }
  await browser.close();
} finally {
  child.kill('SIGTERM');
}
