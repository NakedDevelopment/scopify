#!/usr/bin/env node
/**
 * Architect OS QA — built app vs Prototype v2 HTML at 1440 + 390.
 */
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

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
  { name: "architect-sign-in", url: `${hostBase}/sign-in` },
  { name: "architect-overview", url: `${hostBase}/user-portal?v3fixture=1` },
  { name: "architect-inbox", url: `${hostBase}/user-portal?v3fixture=1`, nav: "QPO inbox" },
  { name: "architect-consult", url: `${hostBase}/user-portal?v3fixture=1`, nav: "Consultations" },
  { name: "architect-clients", url: `${hostBase}/user-portal?v3fixture=1`, nav: "Clients" },
  { name: "architect-archive", url: `${hostBase}/user-portal?v3fixture=1`, nav: "Archive" },
  { name: "architect-practice-firm", url: `${hostBase}/user-portal?v3fixture=1&ptab=firm`, nav: "My Practice" },
  { name: "architect-practice-avail", url: `${hostBase}/user-portal?v3fixture=1&ptab=avail`, nav: "My Practice" },
  { name: "architect-practice-portfolio", url: `${hostBase}/user-portal?v3fixture=1&ptab=portfolio`, nav: "My Practice" },
  { name: "architect-practice-contract", url: `${hostBase}/user-portal?v3fixture=1&ptab=contract`, nav: "My Practice" },
  { name: "architect-practice-account", url: `${hostBase}/user-portal?v3fixture=1&ptab=account`, nav: "My Practice" },
  { name: "architect-addcard", url: `${hostBase}/user-portal?v3fixture=1&addcard=1`, nav: "QPO inbox" },
  { name: "architect-room-l4", url: `${hostBase}/user-portal/room/L4?v3fixture=1` },
  ...["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"].map((id) => ({
    name: `architect-qpo-detail-${id.toLowerCase()}`,
    url: `${hostBase}/user-portal/deal/${id}?v3fixture=1`,
  })),
];

const PROTO_JUMPS = [
  { name: "prototype-sign-in", jump: "os-signin" },
  { name: "prototype-overview", jump: "os:overview" },
  { name: "prototype-inbox", jump: "os:inbox" },
  { name: "prototype-consult", jump: "os:consult" },
  { name: "prototype-clients", jump: "os:clients" },
  { name: "prototype-archive", jump: "os:archive" },
  { name: "prototype-practice-firm", jump: "os:practice:firm" },
  { name: "prototype-practice-avail", jump: "os:practice:avail" },
  { name: "prototype-practice-portfolio", jump: "os:practice:portfolio" },
  { name: "prototype-practice-contract", jump: "os:practice:contract" },
  { name: "prototype-practice-account", jump: "os:practice:account" },
  { name: "prototype-addcard", jump: "os:addcard" },
  { name: "prototype-room", jump: "os-room" },
  ...["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8"].map((id) => ({
    name: `prototype-lead-${id.toLowerCase()}`,
    jump: `os-lead:${id}`,
  })),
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
  if (jumpKey === "os:addcard" || jumpKey.includes("addcard")) {
    await page.waitForTimeout(400);
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const protoPort = 8765;
  const protoUrl = `http://127.0.0.1:${protoPort}/Scopify%20Prototype%20v2.html`;
  const server = await startStaticServer(PROTOTYPE_DIR, protoPort);

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  for (const s of BUILT_SCREENS) {
    await page.goto(s.url, { waitUntil: "networkidle", timeout: 120000 });
    if (s.nav) {
      await page.getByRole("button", { name: s.nav }).first().click({ timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
    }
    await shot(page, s.name);
  }

  for (const s of PROTO_JUMPS) {
    await jumpPrototype(page, protoUrl, s.jump);
    await shot(page, s.name);
  }

  await browser.close();
  server.close();
  console.log(`Wrote ${BUILT_SCREENS.length + PROTO_JUMPS.length} screen pairs to ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});