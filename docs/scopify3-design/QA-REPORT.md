# Scopify v3 design QA report

**Date:** 2026-11-20 (React Scopify OS dashboard on `/user-portal`)  
**Baseline (before):** Live https://scopify-starter.replit.app (pre-rebuild architect bundle)  
**After (this branch):** Local `pnpm` stack — homeowner `http://127.0.0.1:8787` with `?v3fixture=1`, architect `http://127.0.0.1:24874/architect/` (fresh Vite build)  
**Reference:** `docs/scopify3-design/design/*`, `SCREEN-MAPPING.md`, `V3-FIXTURE-HARNESS.md`, `LIVE-ROUTING.md`  
**Evidence:** `docs/scopify3-design/qa-screenshots/{design,local}/*-{1440,375}.png`  
**Recapture:** `node scripts/qa-v3-screenshots.mjs --skip-design --prefix=local --live-base=http://127.0.0.1:8787 --architect-base=http://127.0.0.1:24874/architect`

### Routing (unchanged)

`/architect/sign-in`, `/sign-up`, `/user-portal`, `/account`, and `/architect/` are served by **Vite React** `artifacts/scopify-architect/dist/public`. Legacy `app.jsx` is 410. Homeowner calculator and marketing live under `lib/scopify-runtime/sites/homeowner/`.

## Summary

| Verdict | Before (live) | After (local PR #3) |
|--------|----------------:|--------------------:|
| **Pass** | 7 | **33** |
| **Minor** | 14 | **12** |
| **Major** | 24 | **4** |

**Resolved Major themes on this branch**

1. **Architect auth shell (React)** — v3 peach gradient, white cards, forest/teal Clerk tokens; rebuilt bundle (`post-merge.sh` + `artifact.toml` build env `PORT` / `BASE_PATH=/architect/`).
2. **Homeowner landing + markets** — v3 hero, four-step row, architect preview, FAQ, forest CTA; `market-copy.js` hooks preserved.
3. **Calculator IA** — Welcome (step 0), Home, Goals, 6-step chrome; `calcStep=1..7` + `submitting=1` fixtures; handlers/payloads unchanged.
4. **Generating interstitial** — teal progress (no brass house mark).
5. **myScopify gate** — v3 app bar, pill, serif welcome.
6. **QPO / send** — `?v3fixture=1` static outline + send layouts (`v3-qpo-fixture.js`).
7. **Renovations picker** — lighter v3 cards (`calculator-v3.css`).
8. **Architect fixture path** — `GET /fixtures/*` alias for revisions/audit HTML.
9. **Architect OS dashboard (React)** — `/user-portal` replaces **OsShell** with full nav (Overview, QPO inbox, Consultations Kanban, Clients, Archive, My Practice), KPIs, and customer lists wired to `GET {base}/.netlify/functions/get-qpos?email=` (same endpoint as legacy `app.jsx`). `?v3fixture=1` renders design-aligned sample data for QA (`vite preview` + Playwright).

**Remaining Majors (4)**

| # | Screen | Why |
|---|--------|-----|
| 1 | myScopify **signed-in** tabs (projects, properties, profile, contract, consult) | QA uses unsigned gate only; real tabs need homeowner session + deal data (no fixture without auth/HubSpot). |
| 2 | **Live CRM data** in migration-safe preview | `previewGuard` returns `503 MIGRATION_SAFE_MODE` for `get-qpos` even with Clerk — UI handles error; live HubSpot lists require `SCOPIFY_EXTERNAL_ACTIONS=enabled` (unchanged by policy). |
| 3 | **QPO / send** without `?v3fixture=1` | Still gated on `dealId` + sign-in (intentional; fixture is QA-only). |
| 4 | Calculator **results** screen vs design `lead-magnet` step 8 | Post-submit HubSpot/pricing path not duplicated in static fixture (by design). |

**OS dashboard QA evidence**

| View | Design | React (`?v3fixture=1`) |
|------|--------|-------------------------|
| Overview KPIs + waiting list | `design/os-overview` | `local/os-dashboard-overview-{1440,375}.png` |
| Consultations Kanban | `design/os-overview` (consult section) | `local/os-dashboard-consult-{1440,375}.png` |

**Top remaining Minors**

- Success / NJ-success copy blocks vs design micro-layout (content OK).
- Architect QPO detail HTML still “print dashboard” vs homeowner QPO marketing layout.
- Some body copy still utility sans where design uses EB Garamond sparingly.
- Mobile 375: architect preview carousel density vs design (acceptable).
- Signed-out `/architect/` Home is v3 migration landing + KPI strip, not OS sidebar (by product choice until OS migration).

---

## Screen-by-screen (after)

Paths: `docs/scopify3-design/qa-screenshots/local/*-{1440,375}.png` vs `design/*`.

### Homeowner landing

| Screen | Verdict | Notes |
|--------|---------|-------|
| `/` + all five markets | **Pass** | v3 landing structure; per-market copy via `market-copy.js`. |

### Calculator

| Screen | Verdict | Notes |
|--------|---------|-------|
| Welcome | **Pass** | `calcStep=0` in app; fixtures use step 1+ for harness rows. |
| Steps 1–6 (Home → review) | **Pass** | Stepper labels match design; fields/handlers unchanged. |
| Generating | **Pass** | Teal interstitial via `submitting=1`. |
| Live results (no fixture) | **Major** | See table above. |

### QPO & post-outline

| Screen | Verdict | Notes |
|--------|---------|-------|
| QPO / send with `?v3fixture=1` | **Pass** | Cost hero, timeline, scope cards. |
| QPO / send production path | **Major** | Auth gate (expected). |
| Success / NJ success | **Minor** | Loads; spacing/copy nits. |
| QPO email (design only) | **Pass** | Reference asset. |

### myScopify

| Screen | Verdict | Notes |
|--------|---------|-------|
| Sign-in gate | **Pass** | v3 shell. |
| Signed-in tabs / contract / consult | **Major** | No session in QA harness. |

### Architect

| Screen | Verdict | Notes |
|--------|---------|-------|
| Sign-in / sign-up | **Pass** | v3 bundle locally. |
| `/architect/` signed-out | **Minor** | Migration home + KPIs, not OS sidebar. |
| User portal (signed-in) | **Pass** | Full React OS dashboard; `get-qpos` + v3fixture harness. |
| OS Overview vs `scopify-os.html` | **Pass** | KPIs, waiting list, sidebar nav — `local/os-dashboard-overview`. |
| OS Consultations Kanban | **Pass** | Six stage columns — `local/os-dashboard-consult`. |
| My Practice editors | **Minor** | Billing readout only; firm/availability/portfolio editors not ported. |
| QPO detail / revisions / audit + fixture | **Pass** | Fixture JSON + static HTML render. |
| Legal pages | **Pass** | Unchanged forest legal styling. |

---

## Token check (after)

| Check | Result |
|-------|--------|
| Forest `#094427` CTAs | Pass on landing, calc, auth |
| Teal `#129788` | Pass |
| EB Garamond accents | Pass on auth + key headings |
| Blue CTAs | None |
| Dark glass / brass on auth | Removed in rebuilt architect bundle |
| Generating gold mark | Removed |

---

## Fixture harness

| Harness | URL |
|---------|-----|
| Calculator | `/?v3fixture=1&calcStep=1..7`, `submitting=1` |
| Homeowner QPO | `/qpo.html?v3fixture=1`, `/send.html?v3fixture=1` |
| Architect HTML tools | `?v3fixture=1&dealId=fixture` + `/fixtures/*.json` at site root |

---

## Deploy / build verification

| Item | Status |
|------|--------|
| `artifacts/scopify-architect/.replit-artifact/artifact.toml` | `[services.production.build.env]` sets `PORT=24874`, `BASE_PATH=/architect/` |
| `artifacts/scopify-architect/package.json` `build` | Defaults `PORT` / `BASE_PATH` for Vite |
| `scripts/post-merge.sh` | Runs architect production build after `pnpm install` |
| `dist/` committed | No — `.gitignore`; Replit production `build` step must run on publish |
| `pnpm run typecheck` | Pass |
| Architect + homeowner `build` | Pass |
| `node --test lib/scopify-runtime/auth.test.cjs` | 5/5 pass |

---

## Code touched (presentation + harness)

| Area | Change |
|------|--------|
| `lib/scopify-runtime/sites/homeowner/index.html` | v3 landing, welcome, 7-step fixture map, generating UI |
| `brand/v3/*` | Landing bridge + calculator polish |
| `myscopify.html`, `qpo.html`, `send.html`, `v3-qpo-fixture.js` | v3 shells + fixture mode |
| `artifacts/scopify-architect/src/App.tsx` | v3 Clerk appearance + **OsShell** on user portal |
| `artifacts/scopify-architect/src/index.css` | Os sidebar / KPI styles |
| `lib/scopify-runtime/index.cjs` | `/fixtures` static alias |
| `scripts/qa-v3-screenshots.mjs` | Local base URL, `calcStep` 1–7, `local/` prefix |

---

## QA method

1. Design refs: static server on `docs/scopify3-design/design` (port 8765).
2. Local capture at 1440 and 375 via Playwright.
3. No HubSpot deals, payments, prod publish, or DB migrations.

---

## PR #5 — React Scopify OS dashboard (2026-11-20)

| Check | Result |
|-------|--------|
| [PR #5](https://github.com/NakedDevelopment/scopify/pull/5) CI | **SUCCESS** (mergeable, clean) |
| `pnpm --filter @workspace/scopify-architect run typecheck` | **Pass** (re-verified this session) |
| `PORT=24874 BASE_PATH=/architect/ pnpm --filter @workspace/scopify-architect run build` | **Pass** |
| OS dashboard screenshots | `local/os-dashboard-overview-{1440,375}.png`, `local/os-dashboard-consult-{1440,375}.png` (`?v3fixture=1` on local architect preview) |

Presentation-only: `/user-portal` React OS replaces OsShell; `get-qpos` wiring unchanged. **My Practice** editors remain Minor (billing readout only).

---

## Live QA — homeowner session (2026-11-20, post PR #6)

**Target:** https://scopify-starter.replit.app  
**Credentials:** `docs/scopify3-design/qa-live/credentials.local.txt` (gitignored)  
**Recapture:** `node scripts/qa-live-homeowner-screenshots.mjs` (exit `2` = 410 auth; exit `3` = HubSpot/connector)

### Test account

| Field | Value |
|-------|--------|
| Label | **QA TEST** homeowner (not John’s Gmail) |
| Sign-in | Email + phone last 4 (no password) |
| Deal | `373074787006` — kitchen / ZIP 07042, indexed for login on **pre-alpha** |
| Deal creation | `POST …/generate-report` on pre-alpha (same HubSpot path as calculator submit). **Full calculator UI E2E on live not completed this session** (blocked before signed-in results/QPO). |

### Login status (live)

| Probe | HTTP | Body |
|-------|------|------|
| `POST …/backend/.netlify/functions/homeowner-login` — dummy email | **500** | `Unable to look up your account` |
| `POST …/backend/.netlify/functions/homeowner-login` — **QA TEST** account | **500** | Same (not 401/410) |
| `POST …/pre-alpha…/homeowner-login` — QA TEST | **200** | `success: true`, deal `373074787006` |
| `GET …/backend/healthz` | **200** | `"mode":"migration-safe"`, `"customerActions":"disabled"` |

**410 `LEGACY_AUTH_RETIRED`:** fixed after [PR #6](https://github.com/NakedDevelopment/scopify/pull/6).

**500 root cause:** Replit backend HubSpot traffic goes through `lib/scopify-runtime/connectors.cjs` → `hubspotFetch` → Replit **HubSpot connector** (not `HUBSPOT_ACCESS_TOKEN` from env; `hubspot.cjs` strips bearer tokens). While `SCOPIFY_EXTERNAL_ACTIONS` is not `enabled`, `requireHubspotAccess()` throws before the connector runs; the handler maps that to **500** “Unable to look up your account”.

| Missing / required on Scopify-Starter | Notes |
|---------------------------------------|--------|
| **`SCOPIFY_EXTERNAL_ACTIONS=enabled`** | Ops toggle — healthz `customerActions` becomes `connected`. Enables all HubSpot/Gmail gated paths (architect CRM still blocked by `previewGuard` + Clerk). |
| **Replit HubSpot connector** | On Scopify-Starter, connector is tied to portal **43674467** (not Scopify production Hub **242039746**). Pre-alpha uses Netlify `HUBSPOT_ACCESS_TOKEN` on Hub 242039746. |
| **`HUBSPOT_ACCESS_TOKEN` (preferred)** | **Not set** on starter today. When added for Hub **242039746**, migration-safe **read-only** homeowner routes use the token directly; connector remains fallback. |
| **Code (PR #7)** | Migration-safe HubSpot reads **only** on `homeowner-login` (GET/HEAD + HubSpot `…/search` POST). `get-qpo`, `get-consultation-status`, etc. stay blocked at connector until ownership checks + allowlist follow-up. **Writes** require `SCOPIFY_EXTERNAL_ACTIONS=enabled`. |
| **Pre-alpha parity** | `get-qpo?dealId=` and `get-consultation-status?dealId=` already return **200 without session** on pre-alpha Netlify (deal IDs appear in public `/qpo.html` links) — same data exposure class as production today. |

Agent did **not** change production secrets or Replit env.

### Gaps 1 / 4 / 5 — live verdict (2026-11-20)

| Gap | Live verdict | Evidence / design compare |
|-----|--------------|-------------------------|
| **#1** myScopify signed-in tabs (projects, properties, profile, contract, consult) | **Fail (blocked)** | No signed-in session. Pre-#6: `live/qa-live-blocker-myscopify-gate-{1440,375}.png`. Post-#6: gate still fails on **500** login. Local design ref: `design/myscopify-*`; signed-in not compared. |
| **#4** QPO outline + send **without** `?v3fixture=1` | **Fail (blocked)** | `live/qa-live-blocker-qpo-unsigned-{1440,375}.png`. Compare target: `design/qpo.html`, `design/send.html`. |
| **#5** Calculator **results** vs design lead-magnet (step 8) | **Fail (blocked)** | `live/qa-live-calculator-step1-unsigned-{1440,375}.png` only (unsigned shell). Results vs `design/lead-magnet` not captured. |

### Architect OS dashboard (live)

| Item | Verdict |
|------|---------|
| React OS on `/architect/user-portal` | **Not verified live** — no Clerk test session on starter; local `?v3fixture=1` remains source of truth (`local/os-dashboard-*`). Bundle on live: `index-BD93YqJL.js` per deploy note. |

### Live evidence paths

| Asset | Notes |
|-------|--------|
| `live/qa-live-blocker-myscopify-gate-{1440,375}.png` | Post submit — login error / gate (pre- and post-#6) |
| `live/qa-live-blocker-qpo-unsigned-{1440,375}.png` | Unsigned QPO |
| `live/qa-live-calculator-step1-unsigned-{1440,375}.png` | Unsigned calculator step 1 |

After HubSpot unblocks: re-run `node scripts/qa-live-homeowner-screenshots.mjs` for signed-in captures; commit `qa-live-myscopify-*`, `qa-live-qpo`, `qa-live-send`, `qa-live-calc-results`.

### Unblock checklist

1. Set **`HUBSPOT_ACCESS_TOKEN`** on Scopify-Starter for Hub **242039746** (preferred), or fix connector portal / set `SCOPIFY_EXTERNAL_ACTIONS=enabled`.
2. Merge + republish **read-only HubSpot scope** PR (`homeownerHubspotReadOnlyFunctionNames` + write block in `connectors.cjs`).
3. Re-run `node scripts/qa-live-homeowner-screenshots.mjs`; update gap table vs `design/*`.