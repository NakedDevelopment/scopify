# Scopify Starter · Claude Design screen map

**Visual source of truth:** target PNGs in `/cursor/stores/bot/scopify-starter-design-1120/` (e.g. `2-design-target.png`, `4-calculator-step1-design-target.png`). A full export may never land.

**`/cursor/stores/bot/scopify-starter-design-1120/source/scopify3-design/` is legacy Scopify3** — use **only** shared brand colors and fonts from it, not layout or marketing copy.

**Secondary layout hints (when no target PNG exists):** prototype v2 jump screens in `source/prototype-v2/Scopify Prototype v2.html` (see `SCREENS.txt`). Production goal-tag **labels/values** stay as-is for HubSpot.

QA pass rule: side-by-side against the matching **target PNG** (or best available reference) at **1440** and **390**; artifacts under `/opt/cursor/artifacts/scopify-starter-design-1120/`.

| # | Screen | Runtime source | Design reference | Status | ETA (PT) |
|---|--------|----------------|------------------|--------|----------|
| 0 | Landing (organic + 21 markets) | `lib/scopify-runtime/sites/homeowner/index.html` · `brand/v3/homeowner-landing-design.css` | `2-design-target.png` | **Matched** (PR #9) | Done |
| W | Calculator welcome | `index.html` · `welcomeHtml()` · `brand/v3/calculator-v3.css` | TBD target PNG | Partial | 9:30 AM |
| 1 | Calculator step 1 · Home | `index.html` · `homeHtml()` · `property-cards.js` · `calculator-v3.css` | `4-calculator-step1-design-target.png` | **Pushed** (QA artifacts) | **9:00 AM** |
| 2 | Calculator step 2 · Goals | `index.html` · `goalsHtml()` | prototype v2 `flow:1` until target PNG | **Pushed** (QA 1440/390) | 10:00 AM |
| 3 | Calculator step 3 · Renovations | `index.html` · `scopeStepHtml('renovation')` | prototype v2 `flow:2` | **Frame** (+ running total) | 10:45 AM |
| 4 | Calculator step 4 · Additions | `index.html` · `scopeStepHtml('addition')` | prototype v2 `flow:3` | Queued | 11:15 AM |
| 5 | Calculator step 5 · Whole house | `index.html` · `step5Html()` | prototype v2 `flow:4` | Queued | 11:45 AM |
| 6 | Calculator step 6 · Your number (contact) | `index.html` · `step6Html()` | prototype v2 `flow:5` | Queued | 12:15 PM |
| G | Calculating interstitial | `index.html` · `generatingHtml()` | prototype v2 `calc` | Queued | 12:30 PM |
| R1 | Results · top | `qpo.html` (+ email shell) | prototype v2 `results` | Queued | 12:45 PM |
| R2 | Results · scope | `qpo.html` | prototype v2 | Queued | 12:50 PM |
| R3 | Results · architects | `qpo.html` | prototype v2 | Queued | 12:55 PM |
| MS | myScopify sign-in / gate | `myscopify.html` · `myscopify-shell.js` | prototype v2 `my-signin` | Queued | 12:40 PM |
| OK | Success / nj-success | `success.html` · `nj-success.html` | TBD target PNG | Queued | 1:00 PM |
| A | Architect OS (mapped set) | `artifacts/scopify-architect` + static detail HTML | `3-architect-design-target.png` | Not started this PR | Follow-up |

**Logic unchanged:** `scopify-data.js`, HubSpot writes, auth, validation rules, market routing (`market-copy.js`).

**Branch / PR:** `cursor/homeowner-landing-design-5ab0` → https://github.com/NakedDevelopment/scopify/pull/9