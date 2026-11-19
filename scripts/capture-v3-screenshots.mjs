#!/usr/bin/env node
/**
 * Capture mapped Scopify screens at 1440px and 375px.
 * Usage: node scripts/capture-v3-screenshots.mjs <baseUrl> <outDir>
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const base = process.argv[2] || "http://127.0.0.1:8787";
const outDir = process.argv[3] || "/opt/cursor/artifacts/scopify-v3-screenshots/after";

const routes = [
  { id: "landing", path: "/" },
  { id: "calculator-step-1", path: "/?v3fixture=1&calcStep=1" },
  { id: "calculator-step-2", path: "/?v3fixture=1&calcStep=2" },
  { id: "calculator-step-3", path: "/?v3fixture=1&calcStep=3" },
  { id: "calculator-step-4", path: "/?v3fixture=1&calcStep=4" },
  { id: "calculator-step-5", path: "/?v3fixture=1&calcStep=5" },
  { id: "calculator-submitting", path: "/?v3fixture=1&submitting=1" },
  { id: "qpo", path: "/qpo.html" },
  { id: "myscopify", path: "/myscopify.html" },
  { id: "myscopify-gate", path: "/myscopify.html" },
  { id: "nj-success", path: "/nj-success.html" },
  { id: "send", path: "/send.html" },
  { id: "success", path: "/success.html" },
  { id: "contract", path: "/contract.html" },
  { id: "consult-wrapup", path: "/consult-wrapup.html" },
  { id: "market-boston", path: "/boston" },
];

const architectRoutes = [
  { id: "architect-login", path: "/" },
  { id: "architect-qpo-detail", path: "/qpo-detail.html?v3fixture=1" },
  { id: "architect-revisions", path: "/revisions.html?v3fixture=1&dealId=fixture" },
  { id: "architect-audit-editor", path: "/audit-editor.html?v3fixture=1&dealId=fixture" },
  { id: "architect-audit-print", path: "/audit-print.html?v3fixture=1" },
];

const clerkRoutes = [
  { id: "clerk-sign-in", path: "/architect/sign-in" },
  { id: "clerk-sign-up", path: "/architect/sign-up" },
];
const architectBeforeRoutes = [
  { id: "architect-qpo-detail", path: "/qpo-detail.html?dealId=999" },
  { id: "architect-revisions", path: "/revisions.html?dealId=999" },
  { id: "architect-audit-editor", path: "/audit-editor.html?dealId=999" },
  { id: "architect-audit-print", path: "/audit-print.html?dealId=999&n=1" },
];

const widths = [
  { name: "1440", width: 1440, height: 900 },
  { name: "375", width: 375, height: 812 },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch({ headless: true });
const manifest = [];

const mode = process.argv[4] || "";
const allRoutes =
  mode === "architect" ? architectRoutes :
  mode === "architect-before" ? architectBeforeRoutes :
  mode === "clerk" ? clerkRoutes :
  routes;

for (const route of allRoutes) {
  for (const vp of widths) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    const url = base.replace(/\/$/, "") + route.path;
    try {
      await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
      await page.waitForTimeout(800);
      const file = `${route.id}-${vp.name}.png`;
      const filePath = path.join(outDir, file);
      await page.screenshot({ path: filePath, fullPage: true });
      manifest.push({ route: route.id, width: vp.name, file, url });
    } catch (err) {
      manifest.push({ route: route.id, width: vp.name, error: String(err), url });
    }
    await page.close();
  }
}

await writeFile(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2));
await browser.close();
console.log(`Wrote ${manifest.length} entries to ${outDir}`);