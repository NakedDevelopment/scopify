# Scopify MVP: handover README

Status: checked against the repo for the Dec 16, 2026 handover. Environment variables are listed by name only. No values appear here. Anything marked **(unverified)** still needs a check in the new Repl before this is sent to Mike. The run-all path proxy, the extra preview-host list, and the empty `DATABASE_URL` skip were exercised by `node --test lib/scopify-runtime/*.test.cjs` (97 pass, 0 fail, 1 skipped). Opening the Run button on a brand-new Repl was not.

## 1. What this is

Scopify homeowner MVP, rebuilt as a pnpm workspace. The deliverable under the contract is the **homeowner flow end to end**: calculator, outline, architect match and send, architect accept, the $199 hold, and the consultation room. It runs as a **sandbox**: test services only (fake CRM, fake or Stripe-test payments, placeholder rooms, mail stored in an outbox). Nothing in this build calls the live HubSpot portal, live Stripe, live Daily, real email or any production host.

Three services (all in `artifacts/`):

| Service | Path | Default port | Start |
|---|---|---|---|
| Homeowner site | `/` | 20847 | `pnpm --filter @workspace/scopify-homeowner run dev` |
| Architect portal (Scopify OS) | `/architect/` | 24874 | `pnpm --filter @workspace/scopify-architect run dev` |
| Backend (functions) | `/api`, `/backend`, `/.netlify/functions`, `/img` | 8080 | `pnpm --filter @workspace/api-server run dev` |

There is also `artifacts/mockup-sandbox` (a design mockup tool, not part of the flow). Its artifact config is `artifacts/mockup-sandbox/.replit-artifact/artifact.toml`: path `/__mockup`, port 8081. The run-all path does not start it.

## 2. Install and start

Requirements: Node.js 24, pnpm, TypeScript 5.9 (pinned in package.json). The pnpm version is not pinned in the repo. The root `preinstall` script refuses npm and yarn. Node 24 is the Replit module in `.replit` (`nodejs-24`); `package.json` does not set an `engines` field.

```
pnpm install
pnpm run typecheck          # optional: typecheck all packages
pnpm run build              # typecheck + build every package
```

### Run all (plain Repl)

The Run button in `.replit` runs:

```
node scripts/run-all.mjs
```

`node scripts/run-all.mjs --print` prints the plan and does not start servers.

That script starts the three services and a path proxy. The proxy listens on port 5000 (`SCOPIFY_RUN_ALL_PORT` can move it, but not onto 20847, 24874, or 8080). `.replit` maps local port 5000 to external port 80. The proxy only dials `127.0.0.1`. It does not open a connection to a production host.

| Process | Port | Paths |
|---|---|---|
| Homeowner | 20847 | `/` (everything that is not listed below) |
| Architect | 24874 | `/architect` and `/architect/…` |
| API server | 8080 | `/api`, `/backend`, `/.netlify/functions`, `/img` |
| Path proxy | 5000 | the routes above |

The architect process is started with `BASE_PATH=/architect/`. The three child processes are forced to `SCOPIFY_EXTERNAL_ACTIONS=disabled`, `DISABLE_CRON=1`, and `STRIPE_MODE=test`.

`/.netlify/images` stays on the homeowner server (the landing image helper). Only `/.netlify/functions` goes to the API server.

The same ports and paths are also in `artifacts/*/.replit-artifact/artifact.toml` for Replit's application router, if a Repl registers those artifact workflows. Use the Run button or those workflows, not both: they bind the same ports.

Each service can also be started by hand with its own `PORT` (the architect build also needs `BASE_PATH=/architect/`).

Health checks:
- Homeowner: `/healthz`. Architect: `/architect/healthz`. Backend: `/api/healthz`.
- Backend status: `/backend/health` reports the function count, load failures and the safety flags. It is the best single "is it running" check.

Do not run `lib/scopify-runtime/sites/*/server.js` or `cron.js` directly. They skip the safety gate.

Tests (no network, no CRM):
```
node --test lib/scopify-runtime/*.test.cjs
```
The Dec 10 QA run was 91 tests: 90 pass, 0 fail, 1 skipped. This handover re-ran the same command: 98 tests, 97 pass, 0 fail, 1 skipped. The added tests cover extra preview hosts, the smoke and UAT host guard, the empty `DATABASE_URL` skip, and the run-all path proxy. A 68-case calculator parity check and a 14-case browser UAT also passed on Dec 10. **(unverified in the new Repl until re-run there.)**

## 3. Safe sandbox settings

These are guards, not secrets. They must stay as shown. `.replit` shared env and `scripts/run-all.mjs` both keep the first three.

| Name | Setting |
|---|---|
| SCOPIFY_EXTERNAL_ACTIONS | disabled |
| DISABLE_CRON | 1 |
| STRIPE_MODE | test |
| SCOPIFY_CUSTOMER_ROUTES | closed |
| SCOPIFY_CRM_MODE | sandbox-fake |
| SCOPIFY_MAILER | outbox |
| SCOPIFY_DB_MIRROR | off |

## 4. Environment variables (names and purpose only)

71 names are listed. They come from code that runs in the app, plus the three `.env.example` files. Names marked "example file only" have no code reference. `SCOPIFY_EXTRA_PREVIEW_HOSTS` is the name added for a published host other than `scopify-starter.replit.app`.

### 4.1 Safety and mode switches
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `SCOPIFY_EXTERNAL_ACTIONS` | Master switch for outbound calls (Gmail connector, rewritten HubSpot fetches, live-read client). Anything other than `enabled` is off. Changing it alone never opens customer routes. | Required (guard) | connectors.cjs, mailer.cjs, access-links.cjs, hubspot-live-read.cjs |
| `DISABLE_CRON` | `1` keeps the scheduler off. The scheduler starts only when this is `0` and SCHEDULER_OWNER is `replit`. | Required (guard) | scheduler.cjs, shim.cjs, observability.cjs |
| `STRIPE_MODE` | `test` is the only mode that can place a hold. Any other value makes booking refuse. | Required (guard) | service-modes.cjs, architect-billing.js, others |
| `SCOPIFY_CUSTOMER_ROUTES` | Customer-route policy: `closed` (also when unset) or `sandbox`. `live` throws, it is not built. | Required (guard) | route-policy.cjs |
| `SCOPIFY_CRM_MODE` | `sandbox-fake` forces the in-process CRM (no HubSpot calls). Without it, only known preview hosts get the fake CRM; other hosts stay closed. | Required on any host that is not a known preview host | crm-target.cjs |
| `SCOPIFY_MAILER` | `outbox` (default) stores mail locally. `allowlist-send` needs SCOPIFY_EXTERNAL_ACTIONS=enabled. `live` throws. | Optional | mailer.cjs |
| `SCOPIFY_DB_MIRROR` | `off` (default) or `on`. `on` also needs DATABASE_URL and mirrors sandbox CRM data into Postgres. | Optional | db-mirror.cjs |

### 4.2 Link and admin secrets
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `SCOPIFY_LINK_SECRET` | Signs and checks homeowner and architect access links (the `?t=` token). Also the fallback for SCOPIFY_INTERNAL_SECRET. If unset, a built-in non-production key is used, so set your own. | Recommended | access-links.cjs, internal-auth.cjs |
| `QPO_LINK_SECRET` | Older name accepted in place of SCOPIFY_LINK_SECRET. | Optional | access-links.cjs |
| `SCOPIFY_INTERNAL_SECRET` | Signs internal headers for the sweep and admin routes. Falls back to SCOPIFY_LINK_SECRET. | Optional | internal-auth.cjs |
| `ADMIN_UPLOAD_KEY` | Admin key for image upload, aspirations and billing-close routes. Same value on backend and architect. | Optional (those routes return an error without it) | upload-image.mjs, set-aspirations.mjs, architect-billing-close.js, cancel-account.js |

### 4.3 HubSpot
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `HUBSPOT_SANDBOX_TOKEN` | Private-app token for a HubSpot developer TEST portal. When set it wins over every other CRM mode and CRM calls go to api.hubapi.com with this token only. | Optional. Not needed for the fake CRM | crm-target.cjs, hubspot-export.cjs, seed script |
| `HUBSPOT_SANDBOX_PORTAL_ID` | Expected id of that test portal. A mismatch, or the live portal id, is refused before any write. | Optional (pairs with the token) | crm-target.cjs, route-policy.cjs, db-mirror.cjs |
| `SCOPIFY_HUBSPOT_LIVE_READ` | Must be `enabled` to build the GET-only live-read client. Leave unset. | Optional (off) | hubspot-live-read.cjs |
| `HUBSPOT_LIVE_READ_TOKEN` | Read-only private-app token (Option 2). Read only by the live-read client. See the Option 2 section: nothing in the running app calls that client today. | Optional | hubspot-live-read.cjs |
| `HUBSPOT_ACCESS_TOKEN` | Name the imported functions still read. Ignored on purpose: the runtime never uses it as a credential and never calls the Replit HubSpot connector. | Ignored | imported functions, hubspot.cjs |
| `HUBSPOT_TOKEN` | Same as above (the architect site's name). | Ignored | imported functions |

### 4.4 Payments and video
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `STRIPE_SECRET_KEY` | Stripe TEST secret key (`sk_test_`) for the $199 hold. Set with the publishable key, or leave both unset for the labeled fake hold. | Optional | service-modes.cjs, stripe.cjs |
| `STRIPE_PUBLISHABLE_KEY` | Stripe TEST publishable key (`pk_test_`). Pair with the secret key. | Optional | service-modes.cjs |
| `STRIPE_PUBLISHABLE_KEY_TEST` | Publishable key the imported hold and card functions pick in test mode. | Optional | create-hold-setup.js, architect-card.js |
| `STRIPE_PUBLISHABLE_KEY_LIVE` | Same, live mode. Not usable in this build. | Do not set | create-hold-setup.js, architect-card.js |
| `STRIPE_SECRET_KEY_TEST` | Listed in the backend .env.example only. No code reference found. | Unknown (example file only) | (none found) |
| `STRIPE_SECRET_KEY_LIVE` | Listed in the backend .env.example only. No code reference found. Never set. | Do not set | (none found) |
| `STRIPE_WEBHOOK_SECRET` | Verifies the signature-only stripe-webhook route (hold and consult fee). | Optional | service-modes.cjs, stripe-webhook.cjs |
| `STRIPE_BILLING_WEBHOOK_SECRET` | Verifies the architect billing webhook. | Optional | architect-billing-webhook.js |
| `DAILY_API_KEY` | Daily.co key for consultation rooms. Used only if DAILY_ALLOWED_DOMAINS lists the room host. Otherwise a placeholder room opens. | Optional | service-modes.cjs, daily-api.js |
| `DAILY_ALLOWED_DOMAINS` | Comma-separated room hosts allowed. Empty keeps fake rooms even with a key. | Optional | service-modes.cjs |
| `DAILY_SUBDOMAIN` | Daily subdomain for room URLs. | Optional | daily-api.js |
| `DAILY_WEBHOOK_SECRET` | HMAC secret for the Daily webhook. | Optional | daily-webhook.cjs, service-modes.cjs |
| `DAILY_WEBHOOK_STRICT` | `true` makes the Daily webhook strict about signatures. | Optional | daily-webhook.js |
| `DAILY_LIVE_ATTENDANCE` | `enabled` lets Daily attendance write to HubSpot. Leave unset. | Optional (off) | daily-webhook.js |

### 4.5 Sign-in (Clerk, development only)
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `CLERK_PUBLISHABLE_KEY` | Clerk DEV publishable key for server-side session checks (architect portal sign-in). | Optional for the homeowner flow. Needed for architect sign-in | auth.cjs |
| `CLERK_SECRET_KEY` | Clerk DEV secret key (`sk_test_`). A `sk_live_` key is refused. Also used by the Clerk proxy in production mode and by scripts/link-architect-sandbox.mjs. | Optional (same as above) | auth.cjs, clerkProxyMiddleware.mts, scripts |
| `VITE_CLERK_PUBLISHABLE_KEY` | Same publishable key, baked into the architect React build. | Optional (same as above) | artifacts/scopify-architect/src/App.tsx |
| `VITE_CLERK_PROXY_URL` | Optional Clerk proxy URL for the architect build. | Optional | artifacts/scopify-architect/src/App.tsx |

### 4.6 Email
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `EMAIL_USER` | From address on outgoing mail. | Optional | mailer.cjs, send-notification.js |
| `EMAIL_PASS` | Listed in .env.example only. No code reference found (mail goes through the outbox or the Gmail connector). | Unknown (example file only) | (none found) |
| `MAIL_ALLOWED_PATTERN` | Recipient pattern allowed when SCOPIFY_MAILER=allowlist-send. | Optional | mailer.cjs |
| `SCOPIFY_OUTBOX_DIR` | Folder for stored outbox mail. | Optional | mailer.cjs |

### 4.7 URLs and host rewrites
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `SCOPIFY_EXTRA_PREVIEW_HOSTS` | Comma-separated hostnames treated like `scopify-starter.replit.app`: fake CRM, no white-label, path dispatch, and allowed by the smoke and UAT scripts. Hosts on scopifyapp.com, sweebearchitecture.com, or netlify are ignored. The server injects the filtered list into homeowner HTML as `window.SCOPIFY_EXTRA_PREVIEW_HOSTS`. | Optional. Set it to the new Repl's published hostname | preview-hosts.cjs, host-router.cjs, forbidden-hosts.cjs, homeowner index.html, homeowner-session.js |
| `BACKEND_URL` | Rewrites the hard-coded Netlify backend host in served HTML/JS. Blank keeps the old host. | Optional | netlify-shim.js (all three sites) |
| `OS_URL` | Rewrites os.scopifyapp.com in served files. | Optional | netlify-shim.js |
| `APP_URL` | Rewrites app.scopifyapp.com in served files and sets the estimate URL base. | Optional | netlify-shim.js, get-estimate-url.js |
| `IMG_URL` | Rewrites img.scopifyapp.com in served files. | Optional | netlify-shim.js |
| `IMAGE_BASE_URL` | Public base for /img links stored on records. | Optional | upload-image.mjs |
| `IMAGE_API_BASE` | Server-to-server base for image deletes in account cancel. | Optional | cancel-account.js |
| `BILLING_API_BASE` | Server-to-server base for billing close. | Optional | cancel-account.js |
| `CCI_ENDPOINT` | Server-to-server URL of the multiplier function called by update-qpo. | Optional | update-qpo.js |
| `SITE_URL` | Base for links built in Daily room functions. | Optional | daily-api.js |
| `URL` | Netlify's own site URL variable; read as a fallback. | Optional | stage-expiry-sweep.js |
| `FUNCTIONS_BASE_URL` | Base for the expiry sweep's calls to the functions. | Optional | stage-expiry-sweep.js |

### 4.8 Storage, scheduler, database and other
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `DATABASE_URL` | Postgres connection for the mirror and for drizzle-kit push. Not provisioned. Needed only if SCOPIFY_DB_MIRROR=on. `drizzle-kit push` throws without it. `scripts/post-merge.sh` skips that push when this is empty. | Optional | db-mirror.cjs, lib/db, scripts/post-merge.sh |
| `BLOBS_BACKEND` | `disk` forces local-disk file storage even on Replit. | Optional | blobs shim, images.cjs |
| `BLOBS_DIR` | Folder for disk storage (default `.data/blobs`). | Optional | blobs shim |
| `BLOBS_BUCKET_ID` | Specific Replit App Storage bucket. | Optional | blobs shim |
| `DEFAULT_OBJECT_STORAGE_BUCKET_ID` | Set by Replit when App Storage is enabled; read as the bucket. | Set by Replit | blobs shim, index.cjs |
| `REPL_ID` | Set by Replit. Turns on App Storage for files unless BLOBS_BACKEND=disk. | Set by Replit | blobs shim, images.cjs, vite configs |
| `REPLIT_DEPLOYMENT` | Set by Replit on a published app. Same effect as REPL_ID. | Set by Replit | blobs shim, images.cjs |
| `SCHEDULER_OWNER` | `replit` is the only value that lets the scheduler start (and only with DISABLE_CRON=0). Leave empty. | Optional (leave empty) | scheduler.cjs |
| `SCHEDULER_LOCK` | `postgres` selects the Postgres lock seam. Default is in-memory. | Optional | scheduler.cjs |
| `HOMEOWNER_LIGHTS_EPOCH` | ISO date: start of the homeowner lights rule. The real value lives in Netlify, not in this repo. Unset turns the rule off. | Optional | get-consultation-status.js, billing-plan.js, set-light.js |
| `ARCHITECT_BILLING_EPOCH` | ISO date: start of architect billing. Unset means billing does nothing. Real value is in Netlify. | Optional | architect-billing*.js |
| `SCOPIFY_MAINTENANCE` | `on` returns a customer-facing 503. Health stays up. | Optional | observability.cjs |
| `SCOPIFY_GIT_SHA` | Commit shown by the health route. Falls back to git HEAD. | Optional | observability.cjs |
| `SCOPIFY_SIMULATE_LOAD_FAILURE` | Test hook: `1` simulates a function load failure. | Test only | shim.cjs |
| `SCOPIFY_SERVICE` | Listed in the three .env.example files for a one-repo setup. No code reference found. | Unknown (example file only) | (none found) |

### 4.9 Runtime and build
| Name | What it is for | Required? | Read in |
|---|---|---|---|
| `PORT` | Port each service listens on. Set per service in artifact.toml and by `scripts/run-all.mjs`. The api-server and the artifacts throw without a valid one. | Required (set by the run-all script or artifact.toml) | server.mjs files |
| `BASE_PATH` | Base path for the Vite builds (`/` homeowner, `/architect/` architect). | Required for builds (set in artifact.toml and by run-all) | vite.config.ts files |
| `NODE_ENV` | `production` for published runs; turns on the Clerk proxy when a Clerk secret is set. | Set by tooling | logger.ts, vite configs, clerkProxyMiddleware.mts |
| `LOG_LEVEL` | pino log level for the api-server (default `info`). | Optional | artifacts/api-server/src/lib/logger.ts |
| `SCOPIFY_RUN_ALL_PORT` | Optional port for the run-all path proxy. Default 5000. Refused if it is 20847, 24874, or 8080. | Optional | run-all.cjs |

Not env vars but worth knowing: the built-in preview-host list (which hostnames get the fake CRM and are treated as Scopify's own) is in `lib/scopify-runtime/preview-hosts.cjs`. `SCOPIFY_EXTRA_PREVIEW_HOSTS` adds exact hostnames to that list. See Known broken for what happens when it is unset.

## 5. HubSpot data model

**Objects used:** Contacts and Deals. Associations between contact and deal are written by `generate-report` and read through the association APIs. The code also reads property definitions (`/crm/v3/properties/{contacts|deals}`) and the seed script creates the custom properties in a test portal. No other HubSpot object (companies, tickets, notes, engagements) is used by the app. **(Searched for crm/v3 and crm/v4 object paths in the whole repo; the only other hits were in tests.)**

**How the app reaches HubSpot, by mode** (set by `lib/scopify-runtime/crm-target.cjs`):
- `sandbox-fake`: an in-process store. No network. This is how the sandbox runs.
- `sandbox`: only with HUBSPOT_SANDBOX_TOKEN (a HubSpot developer TEST portal). Needs read and write scopes on contacts, deals and their schemas. The live portal id 242039746 is refused.
- `closed`: no token and no fake mode. Writes return 403, searches return nothing.
While SCOPIFY_EXTERNAL_ACTIONS is `disabled` and the mode is `sandbox-fake`, HubSpot calls never leave the process: the in-process store is the only thing the flow writes to.

**Property source of truth:** `lib/scopify-runtime/hubspot-field-map.json` lists 208 properties the code reads or writes: 53 on contacts and 155 on deals. The map marks every one "read-write" (the product stores a value and reads it back). A per-property read-only or write-only split was **not** established in this pass.


### Contact properties (53)
Standard (14): `city`, `company`, `createdate`, `email`, `firstname`, `hs_lastmodifieddate`, `hs_lead_status`, `hs_object_id`, `lastname`, `lifecyclestage`, `phone`, `state`, `website`, `zip`.
Custom (39): `architect_fee_rate`, `architect_renewal_months`, `architect_terms_confirmed_at`, `scopify_account_status`, `scopify_beta_tester`, `scopify_billing_cycle_start`, `scopify_billing_next_close`, `scopify_billing_plan`, `scopify_billing_status`, `scopify_cancelled_at`, `scopify_caption_hero`, `scopify_caption_p1`, `scopify_caption_p2`, `scopify_caption_p3`, `scopify_card_label`, `scopify_contact_type`, `scopify_day`, `scopify_free_consultations`, `scopify_hero_image`, `scopify_min_budget`, `scopify_onsite_day`, `scopify_onsite_slot_times`, `scopify_os_password`, `scopify_pause_nudged_at`, `scopify_paused`, `scopify_paused_at`, `scopify_payment_method_id`, `scopify_portfolio_images`, `scopify_profile_complete`, `scopify_project_types`, `scopify_properties`, `scopify_scheduling_url`, `scopify_service_prefixes`, `scopify_service_zips`, `scopify_slot_times`, `scopify_specializations`, `scopify_stripe_customer_id`, `scopify_takes_refinish_only`, `scopify_white_label_domain`.
Note: `scopify_os_password` is in the map from the old architect login. Those login handlers are retired (HTTP 410) and no longer read or store passwords.

### Deal properties (155)
Standard (6): `createdate`, `dealname`, `dealstage`, `hs_lastmodifieddate`, `hs_object_id`, `pipeline`.
Custom (149): `architect_additional_terms`, `architect_billing_credit`, `architect_credentials`, `architect_fee_rate`, `architect_fee_total`, `architect_fee_total_snapshot`, `architect_general_conditions`, `architect_release_count_cycle`, `architect_renewal_months`, `architect_retainer_1`, `architect_retainer_1_snapshot`, `architect_retainer_2`, `architect_retainer_2_snapshot`, `architect_retainer_3`, `architect_retainer_3_snapshot`, `architect_retainer_4`, `architect_retainer_4_snapshot`, `architect_services_excluded`, `architect_services_included`, `architect_services_key_terms`, `architect_services_separate`, `architect_terms_confirmed_at`, `architect_title`, `homeowner_city`, `homeowner_state`, `qpo_accepted_at`, `qpo_architect_arrived_at`, `qpo_architect_comments`, `qpo_architect_firm`, `qpo_architect_joined_at`, `qpo_architect_light_decision`, `qpo_architect_name`, `qpo_architect_rank`, `qpo_architect_room_link`, `qpo_architect_signed_at`, `qpo_archive_reason`, `qpo_archived`, `qpo_archived_at`, `qpo_billed_invoice_id`, `qpo_blocked_at`, `qpo_blocked_pinged_at`, `qpo_blocked_reason`, `qpo_card_chase_24h_sent_at`, `qpo_card_chase_4h_sent_at`, `qpo_close_reason`, `qpo_comments_dispositioned_at`, `qpo_consult_date`, `qpo_consult_outcome`, `qpo_consult_time`, `qpo_consult_type`, `qpo_consultation_stage`, `qpo_contract_snapshot`, `qpo_cosigner_name`, `qpo_counted_at`, `qpo_discovery_held_at`, `qpo_draft_architect_nudged_at`, `qpo_draft_comments`, `qpo_draft_dirty`, `qpo_draft_homeowner_nudged_at`, `qpo_escalated_at`, `qpo_fee_rate`, `qpo_final_issued_at`, `qpo_form_data`, `qpo_generation_count`, `qpo_goal_tags`, `qpo_hiring_reasons`, `qpo_hold_amount`, `qpo_hold_authorized_at`, `qpo_hold_capture_before`, `qpo_hold_customer_id`, `qpo_hold_payment_intent_id`, `qpo_hold_payment_method_id`, `qpo_hold_resolved_at`, `qpo_hold_setup_intent_id`, `qpo_hold_status`, `qpo_homeowner_address`, `qpo_homeowner_answered_at`, `qpo_homeowner_arrived_at`, `qpo_homeowner_email`, `qpo_homeowner_joined_at`, `qpo_homeowner_light`, `qpo_homeowner_light_reminded_at`, `qpo_homeowner_name`, `qpo_homeowner_note`, `qpo_homeowner_phone`, `qpo_homeowner_reason`, `qpo_homeowner_signed_at`, `qpo_homeowner_zip`, `qpo_host_architect_id`, `qpo_id_requested`, `qpo_idle_1_sent_at`, `qpo_idle_2_sent_at`, `qpo_idle_expired_at`, `qpo_idle_expiry_sent_at`, `qpo_line_items`, `qpo_locked_at`, `qpo_low_end_cost`, `qpo_low_end_cost_snapshot`, `qpo_matched_architect`, `qpo_name_before_correction`, `qpo_onsite_completed_at`, `qpo_onsite_held_at`, `qpo_onsite_reminder_2d_sent_at`, `qpo_onsite_reminder_90m_sent_at`, `qpo_onsite_reminder_eve_sent_at`, `qpo_onsite_required`, `qpo_onsite_slot_start_at`, `qpo_payment_url`, `qpo_project_goals`, `qpo_property_info`, `qpo_purchased_at`, `qpo_reminder_15m_sent_at`, `qpo_reminder_24h_sent_at`, `qpo_reschedule_count`, `qpo_revision_rounds`, `qpo_room_name`, `qpo_room_url`, `qpo_routing_expires_at`, `qpo_sched_anchor_at`, `qpo_sched_card_form_at`, `qpo_sched_card_submitted_at`, `qpo_sched_more_days_at`, `qpo_sched_not_now_at`, `qpo_sched_slot_picked_at`, `qpo_sched_view_count`, `qpo_sched_viewed_at`, `qpo_sched_week_offset`, `qpo_scheduling_expired_at`, `qpo_scheduling_halfway_sent_at`, `qpo_scheduling_reminder_sent_at`, `qpo_scope_summary`, `qpo_scope_updated`, `qpo_second_chance`, `qpo_second_chance_declined`, `qpo_sent_count`, `qpo_signature_nudged_at`, `qpo_signed_at`, `qpo_slot_end_at`, `qpo_slot_start_at`, `qpo_source_deal_id`, `qpo_stage_entered_at`, `qpo_stage_expires_at`, `qpo_status`, `qpo_terms_acknowledged_at`, `qpo_total_cost`, `qpo_trashed_by_architect`, `qpo_version_sent`, `qpo_window_started_at`, `qpo_workflow_stage`.

**Reads and writes by function.** Counted from the SDK calls in `lib/scopify-runtime/sites/{backend,architect}/netlify/functions`:
- Create or update contacts: `generate-report` (create and update, plus contact-to-deal association), `send-qpo`, `release-consultation`.
- Create deals: `generate-report`, `send-qpo` (one deal per architect).
- Update deals: `book-slot`, `consultation-reminder-sweep`, `create-hold-setup`, `daily-webhook`, `decline-second-chance`, `get-consultation-status`, `get-room`, `next-week`, `not-right-now`, `release-consultation`, `replace-hold`, `sandbox-accept-qpo`, `scheduling-event`, `send-qpo`, `send-revised-qpo`, `set-address`, `set-goals`, `set-onsite`, `generate-report`.
- Direct HTTP PATCH writes (raw calls): `update-qpo`, `set-light`, `stage-expiry-sweep`, `idle-qpo-sweep`, `architect-billing`, `architect-card`, `cancel-account` (architect), `update-profile` (architect, contact), `set-aspirations` (contact), `upload-image` (contact).
- Read only (search, get): `check-access`, `designer-directory`, `get-qpo`, `get-slots`, `match-architects`, `white-label`, `get-contract`, `get-qpos`, `get-qpo-counts`, `get-qpo-detail`, `cost-audit`, `list-architects`, `get-hero`, `billing-plan` (search POSTs are reads).
This list is from a static read. It is not a runtime trace. **(unverified at runtime.)**

**Sandbox catalog gap:** the fake-CRM catalog (`sandbox-catalog.cjs`) matches 34 of the 53 contact properties and 69 of the 155 deal properties. The rest are in the field map only (see `docs/qa/hubspot-field-parity.md`, generated with no sandbox token).

### Option 2: how your own read-only private app plugs in

1. In HubSpot, create a private app named "Scopify read-only" with only these scopes: `crm.objects.contacts.read`, `crm.objects.deals.read`, `crm.schemas.contacts.read`, `crm.schemas.deals.read`.
2. In this Repl, open Secrets and add the token as **HUBSPOT_LIVE_READ_TOKEN**. Do not paste it in chat or email.
3. The client is `lib/scopify-runtime/hubspot-live-read.cjs`. It is GET only. It allows four request shapes: contact by email, list deals, read associations, read properties. It refuses any host except api.hubapi.com, any POST, PATCH or DELETE, and any URL naming the live portal id.
4. It only builds when all three of these are set: SCOPIFY_HUBSPOT_LIVE_READ=`enabled`, SCOPIFY_EXTERNAL_ACTIONS=`enabled`, and HUBSPOT_LIVE_READ_TOKEN. Today those first two stay off.

**Important:** in this build no route, function or script calls that client. It is built and unit-tested only. Storing the token does not make the app read your HubSpot. Wiring it to a screen or an export is future work, and flipping SCOPIFY_EXTERNAL_ACTIONS is not safe on its own in this build (see Unfinished).

## 6. How the homeowner flow runs in the sandbox

1. Open the homeowner site, pick the calculator, enter ZIP `07042` (the ZZQA test ZIP that has three test architects).
2. Generate the outline. Choose architects and send.
3. A test architect accepts through a signed link. The sandbox has an accept helper (`sandbox-accept-qpo`).
4. Book the consultation. The $199 hold is simulated on test card 4242 unless Stripe test keys are set.
5. The consultation room opens as a placeholder room.
6. Mail never leaves: open `/backend/outbox` to see every generated email.
Use test emails like `zzqa+name@example.com`. Never use real customer data.

## 7. Unfinished and known broken

### Unfinished (by design or not yet built)
- **Customer routes are sandbox only.** `SCOPIFY_CUSTOMER_ROUTES=live` is not implemented. In `closed` mode a signed-in caller gets 503 MIGRATION_SAFE_MODE on the imported customer functions.
- **Live HubSpot read is not wired** to any route (see Option 2). There is no live CRM path at all.
- **No hosted database.** Postgres mirror is off. The schema has 6 tables (`audit_log`, `crm_mirror_contacts`, `crm_mirror_deals`, `job_runs`, `link_audit`, `webhook_events`) and none are in use while the mirror is off.
- **Payments:** the $199 hold is simulated. A real Stripe test key and a live-style test run have not been done. Stripe webhooks are not registered. Live Stripe is blocked.
- **Video:** placeholder rooms only. Daily live mode is blocked.
- **Email:** outbox only. Real sending is not enabled.
- **Scheduled jobs:** off. The four sweeps (consultation reminder, stage expiry, idle QPO, architect billing) exist but are not running. Billing and lights start dates are not in the repo.
- **Files:** existing architect photos and cost audits from Netlify blobs were never received, so they are not in this build. `hero.jpg` was missing from the original archive.
- **Sign-in:** architect sign-in uses Clerk dev keys that are separate from production. New accounts show "Pending access" until approved in `publicMetadata.scopify`. Production Clerk, user linking and rollout are not done. Homeowner sign-in is email plus last four of phone.
- **Domain cutover** is not planned for this contract. The host router for app., os., img. and beta. hosts is not mounted on a public listener.
- Some docs are out of date: `replit.md` still says "44 functions" where the health route reports 47.

### Known broken or risky
- **A different published hostname still needs `SCOPIFY_EXTRA_PREVIEW_HOSTS`.** Without that variable, only `scopify-starter.replit.app`, `*.replit.dev`, localhost, and `127.0.0.1` get the fake CRM by themselves. Set the variable to the new Repl's published hostname (comma-separated if there is more than one). Hosts ending in scopifyapp.com, sweebearchitecture.com, or netlify are ignored, including when they are listed. The homeowner pages (`index.html` and `homeowner-session.js`) read `window.SCOPIFY_EXTRA_PREVIEW_HOSTS`, which the server injects into served HTML. **(unverified on a new published URL until that hostname is set and the page is opened.)**
- **Smoke and UAT.** `scripts/smoke-cutover.mjs` and `scripts/uat-full.mjs` accept localhost, `127.0.0.1`, `scopify-starter.replit.app`, and hosts named in `SCOPIFY_EXTRA_PREVIEW_HOSTS`. They still refuse production hosts, including when that variable lists them.
- **GET /api/get-multiplier returns 500** (POST works). Reported by earlier QA. **(not re-checked here.)**
- **/img fixture images return 404 on the published app.** Reported by earlier QA. The local QA run passed. **(not re-checked here.)**
- **`scripts/post-merge.sh`** skips `pnpm --filter db push` when `DATABASE_URL` is empty, then still builds the architect app. Running `pnpm --filter db push` yourself still throws without `DATABASE_URL`.
- `ADMIN_UPLOAD_KEY` routes return an error until the key is set.
- 1 test is skipped in the QA suite (the Stripe test-key case, when no test key is present).
