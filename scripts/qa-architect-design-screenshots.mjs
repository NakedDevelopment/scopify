#!/usr/bin/env node
/**
 * Architect OS QA — built app vs Prototype v2 HTML at the same viewport width.
 * Usage: PORT=3000 BASE_PATH=/ node scripts/qa-architect-design-screenshots.mjs
 * Optional: PROTOTYPE=http://127.0.0.1:8765/Scopify%20Prototype%20v2.html
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join("/opt/cursor/artifacts", "architect-design");
const PROTOTYPE_DIR =
  "/cursor/stores/bot/scopify-starter-design-1120/source/prototype-v2";
const PORT = process.env.PORT || "3000";
const BASE = process.env.BASE_PATH ?? "/";
const hostBase = `http://127.0.0.1:${PORT}${BASE === "/" ? "" : BASE.replace(/\/$/, "")}`;

const VIEWPORTS = [
  { suffix: "1440", width: 1440, height: 900 },
  { suffix: "390", width: 390, height: 844 },
];

const BUILT_SCREENS = [
  { name: "architect-overview", url: `${hostBase}/user-portal?v3fixture=1` },
  { name: "architect-inbox", url: `${hostBase}/user-portal?v3fixture=1`, nav: "Inbox" },
  { name: "architect-consult", url: `${hostBase}/user-portal?v3fixture=1`, nav: "Consultations" },
  { name: "architect-clients", url: `${hostBase}/user-portal?v3fixture=1`, nav: "Clients" },
  { name: "architect-practice-firm", url: `${hostBase}/user-portal?v3fixture=1&ptab=firm`, nav: "Practice" },
  { name: "architect-archive", url: `${hostBase}/user-portal?v3fixture=1`, nav: "Archive" },
  { name: "architect-qpo-detail-l1", url: `${hostBase}/user-portal/deal/L1?v3fixture=1` },
  { name: "architect-qpo-detail-l2", url: `${hostBase}/user-portal/deal/L2?v3fixture=1` },
  { name: "architect-qpo-detail-l3", url: `${hostBase}/user-portal/deal/L3?v3fixture=1` },
  { name: "architect-qpo-detail-l4", url: `${hostBase}/user-portal/deal/L4?v3fixture=1` },
  { name: "architect-qpo-detail-l5", url: `${hostBase}/user-portal/deal/L5?v3fixture=1` },
  { name: "architect-qpo-detail-l6", url: `${hostBase}/user-portal/deal/L6?v3fixture=1` },
  { name: "architect-qpo-detail-l7", url: `${hostBase}/user-portal/deal/L7?v3fixture=1` },
  { name: "architect-qpo-detail-l8", url: `${hostBase}/user-portal/deal/L8?v3fixture=1` },
  { name: "architect-room-l4", url: `${hostBase}/user-portal/room/L4?v3fixture=1` },
  { name: "architect-sign-in", url: `${hostBase}/sign-in` },
];

const PROTO_JUMPS = [
  { name: "prototype-overview", jump: "os:overview" },
  { name: "prototype-inbox", jump: "os:inbox" },
  { name: "prototype-consult", jump: "os:consult" },
  { name: "prototype-clients", jump: "os:clients" },
  { name: "prototype-archive", jump: "os:archive" },
  { name: "prototype-practice-firm", jump: "os:practice:firm" },
  { name: "prototype-lead-l1", jump: "os-lead:L1" },
  { name: "prototype-lead-l2", jump: "os-lead:L2" },
  { name: "prototype-lead-l3", jump: "os-lead:L3" },
  { name: "prototype-lead-l4", jump: "os-lead:L4" },
  { name: "prototype-lead-l5", jump: "os-lead:L5" },
  { name: "prototype-lead-l6", jump: "os-lead:L6" },
  { name: "prototype-lead-l7", jump: "os-lead:L7" },
  { name: "prototype-lead-l8", jump: "os-lead:L8" },
  { name: "prototype-room", jump: "os-room" },
  { name: "prototype-sign-in", jump: "os-signin" },
];

async function shot(page, fileBase) {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(OUT, `${fileBase}-${vp.suffix}.png`),
      fullPage: true,
    });
  }
}

function startStaticServer(dir, port) {
  const server = createServer(async (req, res) => {
    const rel = decodeURIComponent((req.url || "/").split("?")[0]).replace(/^\//, "") || "Scopify Prototype v2.html";
    try {
      const body = await readFile(path.join(dir, rel));
      const ext = path.extname(rel);
      const type =
        ext === ".html"
          ? "text/html"
          : ext === ".css"
            ? "text/css"
            : ext === ".js"
              ? "text/javascript"
              : "application/octet-stream";
      res.writeHead(200, { "Content-Type": type });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  return new Promise((resolve) => {
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function jumpPrototype(page, protoUrl, jumpKey) {
  await page.goto(protoUrl, { waitUntil: "domcontentloaded", timeout: 120000 });
  await page.evaluate((k) => {
    if (typeof jumpTo === "function") jumpTo(k);
  }, jumpKey);
  await page.waitForTimeout(900);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const protoPort = 8765;
  const protoUrl = process.env.PROTOTYPE || `http://127.0.0.1:${protoPort}/Scopify%20Prototype%20v2.html`;
  const server = process.env.PROTOTYPE ? null : await startStaticServer(PROTOTYPE_DIR, protoPort);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  for (const s of BUILT_SCREENS) {
    await page.goto(s.url, { waitUntil: "networkidle", timeout: 120000 });
    if (s.nav) {
      await page.getByRole("button", { name: s.nav }).first().click({ timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(400);
    }
    await shot(page, s.name);
  }

  for (const s of PROTO_JUMPS) {
    await jumpPrototype(page, protoUrl, s.jump);
    await shot(page, s.name);
  }

  await browser.close();
  if (server) server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});