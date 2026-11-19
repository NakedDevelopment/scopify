# Calculator UI spec · for Replit

**The design files in `design/` are the visual source of truth for the calculator. Replace the UI of `calculator-site/index.html` so it looks like the screenshots below.** Keep the backend exactly as it is: `scopify-data.js`, `scopify-data-additions.js`, `qpo-cost.js`, `get-multiplier.js`, HubSpot.

Reference implementation: `design/lead-magnet.html` + `design/lead-magnet/` (`styles.css` has every style; `steps.jsx` has every screen). Open `design/lead-magnet.html` in a browser and click through it before writing code.

---

## The screens to match

| # | Screen | Screenshot |
|---|---|---|
| 1 | Welcome — photo left, headline "No drawings? No problem." right, one primary button | `calculator-screens/01-welcome.png` |
| 2 | Home — name, ZIP, room counters, floor-plan tiles with diagrams, foundation tiles | `02-home.png` |
| 3 | Goals — 15 goal tiles in a grid, pick 1–6, counter shows "3 of 6" | `03-goals.png` |
| 4 | Renovations — 7 category tabs, room chips with "+", variant row for typed rooms | `04-renovations.png` |
| 5 | Room card — floor chips, how-much-work segmented control, finish, built-in/free-standing, upgrades, note, line price | `05-renovations-room-card.png` |
| 6 | Additions — same layout as Renovations, no "how much work" | `06-additions.png` |
| 7 | Whole house — upgrade chips, quantity counter, location required | `07-whole-house.png` |
| 8 | Contact — email + mobile, "Show me the number" | `08-contact.png` |
| 9 | Calculating — animated mark, running number, progress bar, 6 ticked steps, ~9.6s | `09-calculating.png` |
| 10 | Results — cost range, cost-of-delay callout | `10-results-top.png` |
| 11 | Results — scope grouped by Renovations / Additions / Whole house with prices | `11-results-scope.png` |
| 12 | Results — top 3 architects ranked by shared goals, "See available architects" | `12-results-architects.png` |

Every step has the same frame: sticky white header (logo left, step tracker centre, "Save & exit" right), a thin progress bar, a teal eyebrow ("STEP 3 OF 6 · RENOVATIONS"), a large headline, a grey lede, then content. A sticky bottom bar holds Back (ghost) and Continue (forest pill).

---

## Brand tokens — use these exact values

```css
--forest:#094427; --forest-dark:#063018; --forest-light:#0d5c38;
--teal:#129788; --teal-deep:#0d7d70; --teal-light:#effafc; --teal-border:#dbefeb; --teal-badge:#bee3df;
--text:#23292e; --secondary:#3b4751; --muted:#687f8f; --placeholder:#879ca9;
--warning:#b88500; --error:#802926;
--page-gradient: linear-gradient(135deg,#f0faf8 0%,#fef6f0 50%,#f8f4ff 100%);  /* body background, fixed */

--sans: -apple-system,"SF Pro Display","SF Pro Text",Inter,system-ui,"Helvetica Neue",Arial,sans-serif;
--serif: "EB Garamond",Georgia,serif;   /* wordmark, results number, italic accent words ONLY */

--r-btn:57px; --r-input:30px; --r-card:15px; --r-box:10px; --r-pill:9999px;
--sh-card: 0 5px 11px rgba(0,0,0,.06);
--sh-teal: 0 4px 4px rgba(18,151,136,.25);   /* selected state */
```

## Rules that make it look right

- **Background** is the pastel page gradient, never plain white. Cards are white with a 1px `--teal-border` and `--sh-card`.
- **Buttons** are full pills (57px radius). Primary = forest fill, white text. Secondary = transparent, secondary-grey text. One primary per screen.
- **Inputs** are pills too (30px radius), white, 1px teal-border, teal focus ring `0 0 0 4px rgba(18,151,136,.12)`.
- **Selected** tiles/chips: teal border, `--teal-light` fill, `--sh-teal` shadow, and a small teal check circle top-right.
- **Eyebrows**: 11px, 600, uppercase, letter-spacing .16em, teal, with a 6px teal dot before them.
- **Headlines**: 40px sans 700, letter-spacing −.025em. One accent word in *italic EB Garamond, forest*.
- **Money** always uses `font-variant-numeric: tabular-nums` and an en dash for ranges: `$213,390–$243,265`.
- **Icons**: Lucide, 1.75–2px stroke, 16px default. Nothing else.
- **No emoji, no exclamation marks, no yellow except the cost-of-delay callout.**

---

## What to keep from the existing calculator

Data, pricing math, the 7 trunks / room chips / variants, the 15 goal tags, validation, and the HubSpot write. Only the presentation changes.

## How to check it's done

Put the live calculator and `design/lead-magnet.html` side by side at 1440px and 375px wide. Each of the 12 screens should match in layout, color, type, spacing and states. If they don't match, the design file wins.
