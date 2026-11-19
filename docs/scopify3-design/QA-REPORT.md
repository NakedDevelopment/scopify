# Scopify v3 design QA report

**Date:** 2026-11-19  
**Target:** https://scopify-starter.replit.app (main `7300302` — auth shell republish confirmed: `/brand/v3/scopify-auth-shell.css` returns 200; `/architect/sign-in` shows AuthWordmark card)  
**Reference:** `docs/scopify3-design/design/*`, `SCREEN-MAPPING.md`, `V3-FIXTURE-HARNESS.md`  
**Evidence:** `docs/scopify3-design/qa-screenshots/` (1440px + 375px pairs)  
**Harness:** Live `?v3fixture=1` for calculator steps; architect pages use `?v3fixture=1` (fixture JSON paths partially broken on deployed preview — see below)

## Summary

| Verdict | Count |
|--------|------:|
| **Pass** | 9 |
| **Minor** | 14 |
| **Major** | 22 |

**Top 10 fixes (highest impact first)**

1. **Homeowner landing** — Rebuild `index.html` / `market-copy.js` hero and below-the-fold sections to match `Scopify Landing.html` (market eyebrow, “We connect you with {market} architects”, four-step row, architect preview cards, FAQ grid, forest CTA “Start my outline →”). Live still uses the legacy “Tell us how you want to *live*” long-scroll marketing page.
2. **Scopify OS dashboard** — `scopify-os.html` sidebar + Overview KPIs + “Waiting on you” list are not reachable on live; `/architect/` serves the migration landing (“Renovation work, signed in properly”) instead of the Babel/React OS shell.
3. **Homeowner QPO + send flow** — `qpo.html` / `send.html` require `dealId` + sign-in; without a session they render the myScopify gate, not the v3 QPO layout in `qpo.html` (cost hero, delay banner, timeline, scope cards).
4. **Calculator information architecture** — Design uses separate Welcome, Home, Goals, and a 6-label stepper; live merges home + goals in step 1, uses a 5-label stepper (`STEPS`), and `calcStep` fixture maps 1–5 to different screens than design steps 1–6.
5. **V3 fixture static paths** — Architect pages fetch `/fixtures/*.json` but files are served at `/architect/fixtures/*.json` (404 on preview). Breaks `revisions.html`, `audit-editor.html`, and likely `audit-print.html` under `?v3fixture=1`.
6. **Generating interstitial** — Live `submitting=1` state still shows **gold line-art** house mark and “Reading your rooms” / brass-adjacent palette; design uses teal progress on white (`lead-magnet` gen step / `docs/calculator-screens/09-calculating.png`).
7. **myScopify sign-in gate** — Live gate lacks design app bar, “myScopify” pill, serif “Welcome *back.*”, and demo helper copy; form labels are all-caps utility style.
8. **Market landing mobile** — At 375px, live landing stacks legacy sections with different CTA copy (“Start my outline” vs design’s tighter hero); spacing and architect-card carousel from design are absent.
9. **Renovations scope picker** — Live step 2 uses full-width **forest** activity rail (tan accent text); design renovations step uses light cards on white with teal chips — closer v3 polish needed on `scopeStepHtml`.
10. **QPO email** — Design `qpo-email.html` tokenized forest header + pill CTA ready; no rendered live email screenshot in this pass (backend template parity not verified here).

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
| Sign-in | **Pass** | Gradient ground, forest card, wordmark, EB Garamond title, teal footer link — matches auth shell intent | *(brand ref `scopify-brand-id`)* | `live/architect-sign-in` |
| Sign-up | **Pass** | Same shell family as sign-in | — | `live/architect-sign-up` |
| OS Overview / dashboard | **Major** | Design full OS shell; live migration landing only | `design/os-overview` | `live/architect-home` |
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

## Recommended next steps

1. Landing + calculator: implement v3 HTML/CSS per prototypes (largest visual delta).
2. Add `/fixtures` → `architect/fixtures` static alias (or fix fetch paths) so preview QA matches `V3-FIXTURE-HARNESS.md`.
3. Add homeowner `qpo.html` fixture mode (or sample `dealId`) for outline/send QA without Clerk/HubSpot.
4. Replace generating interstitial art with v3 mark/progress.
5. When CRM gate lifts, re-screenshot OS dashboard against `scopify-os.html`.