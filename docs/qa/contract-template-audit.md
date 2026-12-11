# Architect contract template audit (read-only)

**No template change was made.** This note only locates the Scopify OS contract template in this repository and compares it with what Mike showed on 4 December 2026. No string in the template, the defaults, or the renderer was edited.

Mike's walkthrough, as recorded for this package: Architect Workspace, My Practice, Contract, "Standard Contract"; Phase 1 fee "Existing Conditions Integration & Floor Plan Design Concepts" at 3.75% of cost; four fee phases with a total; Part 1 Our Project Goals and Part 2 Scope of Construction filled from the homeowner outline; Part 3 Scope of Services with "Included in our fee", "Key terms", and "Services available under separate contract"; a project timeline; contract terms in parts six and seven; pre-filled placeholders.

## Where it lives

| Piece | File |
| --- | --- |
| Architect workspace shell | `lib/scopify-runtime/sites/architect/app.jsx` |
| My Practice, tab label "Contract", heading "Contract template" | `app.jsx` `Profile` tabs, about line 2288 |
| The six text areas the architect edits | `app.jsx` `ContractTemplateTab`, about line 1086 |
| Seeded words a new architect starts from | `lib/scopify-runtime/sites/architect/netlify/functions/architect-defaults.js` |
| The document a homeowner would see | `lib/scopify-runtime/sites/architect/netlify/functions/contract-render.js` `build` (mirrored under `sites/backend/netlify/functions/contract-render.js` and `sites/homeowner/contract-render.js`) |
| Fee split | `lib/scopify-runtime/sites/architect/qpo-cost.js` `RETAINER_SPLIT` `[0.50, 0.25, 0.15, 0.10]` and `computeFee` |

`contract-render.js` does not fall back to `architect-defaults.js`. It prints the architect contact. The defaults are what signup writes onto that contact. The comment at the top of `architect-defaults.js` says the text was lifted from the 21 August CSV seed.

There is no control labeled "Standard Contract" anywhere in this repo.

## Match and difference

| What Mike showed | In this repo | |
| --- | --- | --- |
| Architect Workspace | `app.jsx` is the OS workspace (leads, practice, contract preview). | Match |
| My Practice | A practice section. Tabs include Firm, Availability, Portfolio, Contract, My Account. | Match |
| Contract | Tab id `contract`, short label "Contract", description "Contract template". | Match on the place. The visible title is "Contract template", not "Standard Contract". |
| "Standard Contract" | That phrase is not in the workspace, the defaults, or the renderer. | Difference |
| Phase 1 name "Existing Conditions Integration & Floor Plan Design Concepts" | Invoice 1 is "On-boarding of existing conditions · Creating floor plan concepts · Obtaining initial contractor input" (`contract-render.js` around line 865). The defaults' included-services prose says "Feasibility & existing conditions" and "Design concept", not that phase title. | Difference. The subject is the same work. The words are not. |
| Phase 1 at 3.75% of construction cost | The default fee rate is 7.5% of the low-end construction cost (`DEFAULT_FEE_RATE`). Invoice 1 is 50% of that fee, floored to $10. 50% of 7.5% is 3.75% of the low end. The document states the fee as a percent of construction cost and then shows four invoice amounts. It does not label invoice 1 as "3.75%". | Match on the arithmetic of the default rate. Difference on the label. |
| Four fee phases with a total | Four invoices (50% / 25% / 15% / remainder) and a "Total Fee" line. | Match on count and on a single total. They are called invoices, not phases. |
| Part 1 Our Project Goals, filled from the outline | `Part 1 — Our Project Goals` prints `qpo_project_goals`. Empty goals become "No project goals were provided." | Match |
| Part 2 Scope of Construction, filled from the outline | `Part 2 — Scope of Construction` prints renovations, additions, and general upgrades from the priced line items, including the corner-lot front-yard note when the outline set those flags. | Match |
| Part 3 "Included in our fee" | Heading "Included in Our Fee", from `architect_services_included`. | Match |
| Part 3 "Key terms" | Heading "Key Terms", from `architect_services_key_terms`. | Match |
| Part 3 "Services available under separate contract" | Heading "Services Available Under Separate Contract", from `architect_services_separate`. | Match |
| Part 3 stops at those three | A fourth block, "Excluded From This Contract", is rendered from `architect_services_excluded` and is one of the text areas. | Difference. Extra section. |
| Project timeline | `Part 5 — Project Timeline`: milestone table, services duration, estimated construction start and completion. | Match. It is part 5, after the fee (part 4). |
| Contract terms in parts six and seven | `Part 6 — General Conditions` and `Part 7 — Additional Terms`. Part 6 also always includes the platform's 36-hour signature window, and the renewal months when the profile has them. | Match |
| Pre-filled placeholders | New architects receive the seeded prose in `architect-defaults.js` for included services, key terms, separate services, excluded services, and general conditions, plus fee rate 7.5 and renewal 12 months. The text areas show that stored text. Empty text areas also have short example placeholders (for example "What the fee covers…"). Part 7 is deliberately not seeded. The file says seeding it would put words in the architect's mouth. | Match for parts 3 and 6. Difference for part 7, which starts empty on purpose. |

## What was not done

The template was not edited. Defaults were not edited. No HubSpot contact was read or written, including portal `242039746`. The question of whether Mike's 4 December screen was a live contact whose text differs from `architect-defaults.js`, or an older build, stays open. Answering it would mean reading the live portal, which this package does not do.
