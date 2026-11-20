#!/usr/bin/env node
/**
 * Architect portal design QA — 1440 and 390 vs bot design targets.
 * Usage: PORT=3000 BASE_PATH=/ node scripts/qa-architect-design-screenshots.mjs
 */
import { chromium } from "playwright";
import { mkdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join("/opt/cursor/artifacts", "architect-design");
const DESIGN = "/cursor/stores/bot/scopify-starter-design-1120";
const PORT = process.env.PORT || "3000";
const BASE = process.env.BASE_PATH ?? "/";
const hostBase = `http://127.0.0.1:${PORT}${BASE === "/" ? "" : BASE.replace(/\/$/, "")}`;

const VIEWPORTS = [
  { suffix: "1440", width: 1440, height: 900 },
  { suffix: "390", width: 390, height: 844 },
];

const SCREENS = [
  { name: "architect-sign-in", path: "/sign-in", design: null },
  { name: "architect-sign-up", path: "/sign-up", design: null },
  { name: "architect-overview", path: "/user-portal?v3fixture=1", design: "3-architect-design-target.png" },
  { name: "architect-inbox", path: "/user-portal?v3fixture=1#inbox", design: null },
  {
    name: "architect-qpo-detail",
    path: "/user-portal/deal/L-james?v3fixture=1",
    design: "3-architect-design-target.png",
  },
];

async function shot(page, fileBase, url) {
  await page.goto(url, { waitUntil: "networkidle", timeout: 120000 });
  await page.waitForTimeout(800);
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(OUT, `${fileBase}-${vp.suffix}.png`),
      fullPage: true,
    });
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  for (const d of ["3-architect-design-target.png"]) {
    try {
      await copyFile(
        path.join(DESIGN, d),
        path.join(OUT, `design-target-${d}`),
      );
    } catch {
      /* optional */
    }
  }

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await shot(page, "architect-overview", `${hostBase}/user-portal?v3fixture=1`);
  await page.evaluate(() => {
    document.querySelectorAll(".sc-os-nav").forEach((btn) => {
      if (btn.textContent?.includes("QPO inbox")) (btn).click();
    });
  });
  await page.waitForTimeout(400);
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.screenshot({ path: path.join(OUT, `architect-inbox-${vp.suffix}.png`), fullPage: true });
  }

  for (const nav of [
    { label: "Consultations", file: "architect-consult" },
    { label: "Clients", file: "architect-clients" },
    { label: "My Practice", file: "architect-practice" },
    { label: "Archive", file: "architect-archive" },
  ]) {
    await page.goto(`${hostBase}/user-portal?v3fixture=1`, { waitUntil: "networkidle" });
    await page.evaluate((label) => {
      document.querySelectorAll(".sc-os-nav").forEach((btn) => {
        if (btn.textContent?.includes(label)) (btn).click();
      });
    }, nav.label);
    await page.waitForTimeout(500);
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.screenshot({ path: path.join(OUT, `${nav.file}-${vp.suffix}.png`), fullPage: true });
    }
  }

  for (const s of SCREENS) {
    if (s.name === "architect-overview" || s.name === "architect-inbox") continue;
    await shot(page, s.name, `${hostBase}${s.path}`);
  }

  await browser.close();
  console.log("Wrote screenshots to", OUT);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});