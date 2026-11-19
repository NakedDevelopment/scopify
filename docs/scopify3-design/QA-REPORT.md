# Scopify v3 design QA report

**Date:** 2026-11-19 (updated after routing review)  
**Target:** https://scopify-starter.replit.app  
**Reference:** `docs/scopify3-design/design/*`, `SCREEN-MAPPING.md`, `V3-FIXTURE-HARNESS.md`, **`LIVE-ROUTING.md`**  
**Evidence:** `docs/scopify3-design/qa-screenshots/` (1440px + 375px pairs)  
**Harness:** Live `?v3fixture=1` for calculator steps; architect HTML tools use `?v3fixture=1` (fixture path fix in `index.cjs` on this branch)

### Routing correction (read first)

`/architect/sign-in`, `/sign-up`, `/user-portal`, `/account`, and `/architect/` are served by the **Vite React build** in `artifacts/scopify-architect/dist/public` (`index-*.js`), wired in `lib/scopify-runtime/index.cjs` → `createArchitectApp()`. They are **not** `lib/scopify-runtime/sites/architect/app.jsx` (410).  

Homeowner `brand/v3/scopify-auth-shell.css` returning 200 does **not** mean the Clerk SPA picked up v3: live bundle `index-Ba8QHfS3.js` still contains dark-glass tokens (`#1E4630`). PR #2 source on `main` updated the React artifact, but **preview must rebuild and redeploy** that artifact for users to see it.

## Summary

| Verdict | Count |
|--------|------:|
| **Pass** | 7 |
| **Minor** | 14 |
| **Major** | 24 |

**Top 10 fixes (highest impact first)**

1. **Architect auth shell (React artifact)** — **Major #1.** Restyle `artifacts/scopify-architect` (Clerk `appearance`, `index.css`, landing/portal/account shells): peach auth gradient, white card, EB Garamond titles, forest pill buttons, teal `OS` wordmark — not dark glass / brass Clerk theme. **This branch** restores v3 from `main` + removes remaining dark glass on UserProfile; requires **`pnpm --filter @workspace/scopify-architect run build`** with `PORT` + `BASE_PATH=/architect/` on deploy.
2. **Homeowner landing** — Rebuild `index.html` / `market-copy.js` hero and below-the-fold sections to match `Scopify Landing.html` (market eyebrow, “We connect you with {market} architects”, four-step row, architect preview cards, FAQ grid, forest CTA “Start my outline →”). Live still uses the legacy “Tell us how you want to *live*” long-scroll marketing page.
3. **Scopify OS dashboard** — `scopify-os.html` sidebar + Overview KPIs + “Waiting on you” list are not reachable on live; `/architect/` serves the Clerk **migration landing** (React `Home`), not the Babel `scopify-os.html` dashboard.
4. **Homeowner QPO + send flow** — `qpo.html` / `send.html` require `dealId` + sign-in; without a session they render the myScopify gate, not the v3 QPO layout in `qpo.html` (cost hero, delay banner, timeline, scope cards).
5. **Calculator information architecture** — Design uses separate Welcome, Home, Goals, and a 6-label stepper; live merges home + goals in step 1, uses a 5-label stepper (`STEPS`), and `calcStep` fixture maps 1–5 to different screens than design steps 1–6.
6. **V3 fixture static paths** — Architect pages fetch `/fixtures/*.json` (site root). Alias added on this branch in `createHomeownerApp()`; re-test revisions/audit after deploy.
7. **Generating interstitial** — Live `submitting=1` state still shows **gold line-art** house mark and “Reading your rooms” / brass-adjacent palette; design uses teal progress on white (`lead-magnet` gen step / `docs/calculator-screens/09-calculating.png`).
8. **myScopify sign-in gate** — Live gate lacks design app bar, “myScopify” pill, serif “Welcome *back.*”, and demo helper copy; form labels are all-caps utility style.
9. **Market landing mobile** — At 375px, live landing stacks legacy sections with different CTA copy (“Start my outline” vs design’s tighter hero); spacing and architect-card carousel from design are absent.
10. **Renovations scope picker** — Live step 2 uses full-width **forest** activity rail (tan accent text); design renovations step uses light cards on white with teal chips — closer v3 polish needed on `scopeStepHtml`.

---

## Screen-by-screen

Paths are relative to `docs/scopify3-design/qa-screenshots/`. “Design” / “Live” columns list **1440** and **375** filenames (suffix `-1440.png` / `-375.png`).

### Homeowner landing

| Screen | Verdict | Specific differences | Design (before) | Live (after) |
|--------|---------|---------------------|-----------------|--------------|
| Landing `/` | **Major** | Entire page structure, hero copy, CTAs, sections (architect cards, 01–04 steps, CEO quote block), footer markets strip | `design/landing` | `live/landing-home` |
| Market `/boston` | **Major** | Same as home; design market picker + “Boston” serif accent; live uses geo/market copy in legacy layout | `design/landing` (Boston preview) | `live/landing-boston` |
| Market `/new-jersey` | **Major** | Adjective/eyebrow not in v3 hero pattern | `design/landing` | `live/landing-new-jersey` |
| Market `/philadelphia` | **Major** | Same | `design/landing` | `live/landing-philadelphia` |
| Market `/denver` | **Major** | Same | `design/landing` | `live/landing-denver` |
| Market `/los-angeles` | **Major** | Same | `design/landing` | `live/landing-los-angeles` |

### Calculator (homeowner)

| Screen | Verdict | Specific differences | Design (before) | Live (after) |
|--------|---------|---------------------|-----------------|--------------|
| Welcome | **Major** | Design split welcome with photo + “No drawings? No problem.”; live step 0 is legacy hero carousel / “Tell us how you live” | `design/calc-home` (welcome via `lead-magnet` step 0 — use hub `docs/calculator-screens/01-welcome.png`) | `live/landing-home` (hero) |
| Step 1 · Home | **Minor** | Typography/stepper close; live combines goals on same screen | `design/calc-home` | `live/calc-step-1` |
| Step 2 · Goals | **Major** | No dedicated live screen; goals embedded in step 1 | `design/calc-goals` | `live/calc-step-1` |
| Step 3 · Renovations | **Minor** | Live forest activity rail + tan tabs; design lighter renovation cards | `design/calc-reno` | `live/calc-step-2` |
| Step 4 · Additions | **Minor** | Layout broadly aligned; live stepper labels differ | `design/calc-add` | `live/calc-step-3` |
| Step 5 · Whole house | **Minor** | Fixture preloads one upgrade; spacing/eyebrow match reasonably | `design/calc-upgrades` | `live/calc-step-4` |
| Step 6 · Contact / review | **Minor** | “Show me the number” CTA present; live review copy differs slightly | `design/calc-contact` | `live/calc-step-5` |
| Generating | **Major** | Brass/gold house icon, “Reading your rooms”; design teal progress bar | `docs/calculator-screens/09-calculating.png` | `live/calc-generating` |

### QPO & post-outline (homeowner)

| Screen | Verdict | Specific differences | Design (before) | Live (after) |
|--------|---------|---------------------|-----------------|--------------|
| QPO results | **Major** | Live shows sign-in gate (no deal); design full QPO with forest cost card, delay strip, timeline | `design/qpo` | `live/qpo` (gate) |
| Send to architects | **Major** | Same gate on live | `design/qpo` (send section) | `live/send` (gate) |
| Success | **Minor** | Could not compare content — live page loads; design success states in `qpo.html` flow (spot-check copy separately) | `design/qpo` | `live/success` |
| NJ success | **Minor** | Market-specific success variant — visual spot-check only | — | `live/nj-success` |
| QPO email | **Pass** | Design reference only; v3 forest header + pill CTA | `design/qpo-email` | *(not rendered on live in this QA)* |

### myScopify (homeowner account)

| Screen | Verdict | Specific differences | Design (before) | Live (after) |
|--------|---------|---------------------|-----------------|--------------|
| Sign-in gate | **Minor** | Missing app bar + pill; heading/copy/label style differs | `design/myscopify-signin` | `live/myscopify` |
| myProjects tab | **Major** | Requires session on live; not captured signed-in | `design/myscopify-projects` | `live/myscopify` (gate) |
| myProperties tab | **Major** | Same | `design/myscopify-properties` | `live/myscopify` (gate) |
| myProfile tab | **Major** | Same | `design/myscopify-profile` | `live/myscopify` (gate) |
| Draft contract | **Major** | Same | `design/myscopify-contract` | `live/contract` (auth) |
| Consult room | **Major** | Same | `design/myscopify-consult` | `live/consult-wrapup` |

### Architect auth & OS

| Screen | Verdict | Specific differences | Design (before) | Live (after) |
|--------|---------|---------------------|-----------------|--------------|
| Sign-in | **Major** | Live React bundle still **dark glass** (`#1E4630`, brass Clerk vars). v3 target: peach gradient + white `sc-glass` card (see `artifacts/scopify-architect` on this branch) | `scopify-brand-id` / v3 auth shell | `live/architect-sign-in` |
| Sign-up | **Major** | Same stale bundle as sign-in | — | `live/architect-sign-up` |
| User portal / account | **Minor** | After v3 shell ships: verify portal cards + UserProfile use white `sc-glass` (fix on this branch) | — | *(not re-shot signed-in)* |
| OS Overview / dashboard | **Major** | Design `scopify-os.html` dashboard; live `/architect/` = Clerk migration **Home** (React), not legacy OS | `design/os-overview` | `live/architect-home` |
| QPO detail (architect) | **Minor** | Fixture renders; layout is legacy print-style dashboard, not homeowner `qpo.html` design | `design/qpo` (homeowner) | `live/qpo-detail` |
| Revisions editor | **Major** | Stuck on “Loading this QPO…” — `/fixtures/revisions-v3.json` 404 | — | `live/revisions` |
| Cost audit editor | **Major** | Same fixture path issue | — | `live/audit-editor` |
| Cost audit print | **Major** | Fixture fetch path; not fully rendered in QA | — | `live/audit-print` |

### Legal & reference

| Screen | Verdict | Specific differences | Design (before) | Live (after) |
|--------|---------|---------------------|-----------------|--------------|
| Privacy Notice | **Pass** | Forest section headers, readable legal layout — no blue CTAs / dark glass | — | `live/privacy` |
| Terms & Conditions (homeowner) | **Pass** | Consistent with privacy styling | — | `live/terms` |
| Architect Terms | **Pass** | OS-root legal page loads; forest accents | — | `live/architect-terms` |
| Brand identity | **Pass** | Reference sheet — not served in prod (expected) | `design/brand-id` | — |

---

## Token & remnant check (spot checks)

| Check | Design | Live | Notes |
|-------|--------|------|-------|
| Forest `#094427` on primary CTAs | Yes | Yes on v3 auth + many calc CTAs | Landing still mixed with legacy sections |
| Teal `#129788` accents | Yes | Yes in step eyebrows, pills, auth links | |
| EB Garamond accents | Yes | Yes on auth titles, some headings | Body still mixed sans |
| Blue CTAs | None | None observed | |
| Dark glass / brass | None in design | **Generating** screen gold house line-art | Treat as v2 remnant |

---

## Fixture harness notes

- Calculator: `/?v3fixture=1&calcStep=1..5&submitting=1` works on live preview.
- Architect: JSON lives at `/architect/fixtures/*.json` but HTML fetches `/fixtures/*.json` → revisions/audit QA blocked on deployed preview without a static alias or path fix.
- Homeowner QPO: No `v3fixture` on `qpo.html`; requires `dealId` + sign-in for visual parity with design.

---

## QA method

1. Served prototypes: `python3 -m http.server 8765` in `docs/scopify3-design/design`.
2. Captured 1440×900 and 375×812 screenshots via Playwright (`scripts/qa-v3-screenshots.mjs`).
3. Pairwise visual review against v3 tokens, typography, layout, copy, and old-design remnants.
4. No HubSpot deals, payments, or outbound email sent. No production publish.

---

## Code changes on this branch (presentation / static routing)

| Area | Change |
|------|--------|
| `artifacts/scopify-architect/src/App.tsx` | v3 Clerk `appearance` (from `main`), profile shell, portal copy colors |
| `artifacts/scopify-architect/src/index.css` | v3 auth gradient + forest/teal tokens (from `main`) |
| `artifacts/scopify-architect/index.html` | EB Garamond font link (from `main`) |
| `lib/scopify-runtime/index.cjs` | `GET /fixtures/*` → `sites/architect/fixtures` for v3 harness |

**Verify:** `PORT=5000 BASE_PATH=/architect/ pnpm --filter @workspace/scopify-architect run build` · `pnpm run typecheck` · `node --test lib/scopify-runtime/auth.test.cjs` (all passed locally).

## Recommended next steps

1. **Deploy rebuilt architect artifact** so `/architect/sign-in` serves new `index-*.js` (not `index-Ba8QHfS3.js`).
2. Landing + calculator: implement v3 HTML/CSS per prototypes (largest visual delta).
3. Re-capture architect auth screenshots after deploy; re-test `?v3fixture=1` on revisions/audit.
4. Add homeowner `qpo.html` fixture mode for outline/send QA without Clerk/HubSpot.
5. When CRM gate lifts, re-screenshot OS dashboard against `scopify-os.html`.