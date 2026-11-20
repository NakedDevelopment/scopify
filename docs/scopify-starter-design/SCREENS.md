# Scopify Starter · Claude Design screen map

Design export (source of truth when present):  
`/cursor/stores/bot/scopify-starter-design-1120/source/scopify3-design/design/`  
Reference PNGs: `/cursor/stores/bot/scopify-starter-design-1120/*.png`

QA pass rule: side-by-side against design at **1440** and **390**, artifacts under `/opt/cursor/artifacts/scopify-starter-design-1120/`.

| # | Screen | Runtime source | Design reference | Status | ETA (PT) |
|---|--------|----------------|------------------|--------|----------|
| 0 | Landing (organic + 21 markets) | `lib/scopify-runtime/sites/homeowner/index.html` · `brand/v3/homeowner-landing-design.css` | `2-design-target.png` | **Matched** (PR #9) | Done |
| W | Calculator welcome | `index.html` · `welcomeHtml()` · `brand/v3/calculator-v3.css` | `design/docs/calculator-screens/01-welcome.png` | Partial | 9:30 AM |
| 1 | Calculator step 1 · Home | `index.html` · `homeHtml()` · `property-cards.js` · `calculator-v3.css` | `4-calculator-step1-design-target.png` | **Pushed** (QA artifacts) | **9:00 AM** |
| 2 | Calculator step 2 · Goals | `index.html` · `goalsHtml()` | `design/docs/calculator-screens/03-goals.png` | Queued | 10:00 AM |
| 3 | Calculator step 3 · Renovations | `index.html` · `scopeStepHtml('renovation')` | `04-renovations.png` · `05-renovations-room-card.png` | Queued | 10:45 AM |
| 4 | Calculator step 4 · Additions | `index.html` · `scopeStepHtml('addition')` | `06-additions.png` | Queued | 11:15 AM |
| 5 | Calculator step 5 · Whole house | `index.html` · `step5Html()` | `07-whole-house.png` | Queued | 11:45 AM |
| 6 | Calculator step 6 · Your number (contact) | `index.html` · `step6Html()` | `08-contact.png` | Queued | 12:15 PM |
| G | Calculating interstitial | `index.html` · `generatingHtml()` | `09-calculating.png` | Queued | 12:30 PM |
| R1 | Results · top | `qpo.html` (+ email shell) | `10-results-top.png` | Queued | 12:45 PM |
| R2 | Results · scope | `qpo.html` | `11-results-scope.png` | Queued | 12:50 PM |
| R3 | Results · architects | `qpo.html` | `12-results-architects.png` | Queued | 12:55 PM |
| MS | myScopify sign-in / gate | `myscopify.html` · `myscopify-shell.js` | `design/myscopify.html` | Queued | 12:40 PM |
| OK | Success / nj-success | `success.html` · `nj-success.html` | design export TBD | Queued | 1:00 PM |
| A | Architect OS (mapped set) | `artifacts/scopify-architect` + static detail HTML | `3-architect-design-target.png` | Not started this PR | Follow-up |

**Logic unchanged:** `scopify-data.js`, HubSpot writes, auth, validation rules, market routing (`market-copy.js`).

**Branch / PR:** `cursor/homeowner-landing-design-5ab0` → https://github.com/NakedDevelopment/scopify/pull/9