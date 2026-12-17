# Production readiness and domain cutover

**Status: not ready. Do not change DNS, do not enable live HubSpot, Stripe, email, or cron.**

**Correction, 17 December 2026:** the Postgres mirror, `/backend/health`, `/backend/ready`, `/backend/metrics`, the in-process host router, and the public `/img` blob mount are not in this tree. Health checks are `/healthz`, `/architect/healthz`, `/api/healthz`, and `/backend/healthz`. Later sections that name the removed pieces describe the tree before that revert.

This note is the checklist, the gaps, and the runbook for moving Mike Sweebe's live Scopify off the current Netlify hosts onto this rebuilt codebase. It was written from the repository on 4 December 2026, plus public DNS lookups. No request was sent to any `*.scopifyapp.com` host, to Netlify, to a DNS control panel, or to HubSpot.

John's line on the 4 December call was to plan for next week as ready to cut over. The Monday after the weekend of 12–13 December 2026 is **Monday 14 December 2026**. If "next weekend" was meant as 5–6 December, the Monday is **7 December 2026**. Either date is a decision, not a commitment this codebase can meet. See [Decisions needed](#4-decisions-needed-from-john-and-mike).

`replit.md` (Migration status) already records the boundary this cutover has to cross: Daily webhooks, billing and lights epochs, the original file transfer, and production domain cutover are pending. The same file says the operational migration is not finished, and that customer workflows stay off until each route has a record-level authorization policy.

## How to read a status

| Status | Meaning |
| --- | --- |
| **Done** | The precondition is true in this repository, with the file cited. |
| **Not done** | The code contradicts the precondition, or the repo states the work has not happened. |
| **Unknown** | The name exists, but the value lives outside the repo (a secret, a Netlify dashboard, a Clerk instance) and was not inspected. |

Names only. No secret values appear in this document.

The rebuilt process to cut over is the artifact entrypoint, not the imported site server:

- Homeowner: `artifacts/scopify-homeowner/server.mjs` → `createHomeownerApp()`
- Architect: `artifacts/scopify-architect/server.mjs` → `createArchitectApp()`
- Backend: `artifacts/api-server/server.mjs` → `createBackendApp()`

`replit.md` (Gotchas) says not to run `lib/scopify-runtime/sites/*/server.js` or `cron.js` directly. Those files still start the old scheduler and do not install the migration gate. A cutover that boots them would skip the safety checks this note relies on.

---

## 1. Readiness checklist

### 1.1 Flags

These three are the safety settings `replit.md` says to keep. Flipping them is necessary for a real cutover and, in this code, not sufficient. The migration gate does not read `SCOPIFY_EXTERNAL_ACTIONS` when it decides to return HTTP 503.

| Flag | Safe value today | Value a live cutover would require | Status | What the code actually does |
| --- | --- | --- | --- | --- |
| `SCOPIFY_EXTERNAL_ACTIONS` | `disabled` (anything other than `enabled`) | `enabled` | **Not done** | `lib/scopify-runtime/connectors.cjs` `requireEnabled()` throws unless the value is `enabled`. That gates the Gmail connector and any fetch whose URL was rewritten. `lib/scopify-runtime/index.cjs` reports mode `connected` when the flag is `enabled`, and still hardcodes `customerActions: 'disabled'`. `lib/scopify-runtime/shim.cjs` `previewGuard` returns `503 MIGRATION_SAFE_MODE` for a signed-in caller even when the flag is `enabled`. The regression is `lib/scopify-runtime/auth.test.cjs` ("even a valid session cannot unlock unaudited customer workflows by changing the old flag"). `replit.md`: changing this flag alone must never unlock the imported functions. |
| `DISABLE_CRON` | `1` | A single production runner only, after the Netlify schedules are stopped | **Not done** | The artifact calls `startScheduler()` and it returns immediately unless this value is `0` and `SCHEDULER_OWNER=replit`. `sites/backend/cron.js` is a second switch: it skips when the value is `1` and starts when the variable is unset. Do not boot that file. Sweep routes require an internal `sweep` signature. Without it they return `401`. With it, and with this flag still `1`, they return `503 CRON_DISABLED`. A dry-run does not send or bill. Starting the live runner is blocked until Netlify's four schedules are stopped. |
| `STRIPE_MODE` | `test` | `live`, with live keys, only after the client accepts live mode | **Not done** | `lib/scopify-runtime/service-modes.cjs` refuses booking unless the mode is `test` and any set key is `sk_test_` / `pk_test_`. `lib/scopify-runtime/stripe.cjs` throws that refusal before any Stripe call. `STRIPE_MODE=live` cannot place a hold. |
| `SCOPIFY_CUSTOMER_ROUTES` | `closed` (unset means `closed`) | `live` is not a value this build accepts | **Not done** for a live cutover. The sandbox policy is in the repo and stays off unless the variable is set to `sandbox`. | `lib/scopify-runtime/route-policy.cjs` `customerRoutesMode()`. `closed` keeps `previewGuard` on the legacy path, including `503 MIGRATION_SAFE_MODE` after a Clerk session, and including the regression that `SCOPIFY_EXTERNAL_ACTIONS=enabled` does not open those routes. `sandbox` opens only classes `homeowner-token` and `architect-token`, and only for a valid signed `?t=` link for that record. It does that only when the CRM target is `sandbox-fake` or portal `248238808`. Portal `242039746`, a missing portal id, or any other portal id leaves those routes at 503 and logs `SCOPIFY_CUSTOMER_ROUTES=sandbox refused: CRM target is not sandbox-fake or the sandbox portal`. `live` throws `SCOPIFY_CUSTOMER_ROUTES=live is not enabled in this build`. Turning this to anything a customer hostname would serve is blocked and needs John's go-ahead. |

### 1.2 Environment variables and secrets, by name

Values are not in git. Whether a given secret is loaded in the Replit deployment was not checked. Treat every row as **unknown** until someone with access to the secret store confirms the name is set, except where the code makes the row **not done** regardless of the secret store.

Backend names are from `lib/scopify-runtime/sites/backend/.env.example` plus the runtime. Architect and homeowner names are from their `.env.example` files. Clerk names are from `lib/scopify-runtime/auth.cjs`, `clerkProxyMiddleware.mts`, and `artifacts/scopify-architect/src/App.tsx`.

| Name | Used for | Status |
| --- | --- | --- |
| `SCOPIFY_EXTERNAL_ACTIONS` | See flags. | **Not done** as a cutover switch. |
| `DISABLE_CRON` | See flags. | **Not done** as a single runner. |
| `STRIPE_MODE` | See flags. | **Not done** for live charges. |
| `HUBSPOT_SANDBOX_TOKEN` | Private app on a developer test portal. Wins over every other CRM mode. | **Unknown** whether set. Must be **unset** on the production process or CRM calls stay on the sandbox. |
| `HUBSPOT_SANDBOX_PORTAL_ID` | Expected sandbox portal id. Portal `242039746` is refused before any write. | **Unknown**. Must not be `242039746`. |
| `SCOPIFY_CRM_MODE` | `sandbox-fake` forces the in-process store. Any other explicit value, with no sandbox token, stays closed. | **Unknown**. Production hosts with neither a sandbox token nor this variable stay closed (`lib/scopify-runtime/crm-target.cjs`). |
| `HUBSPOT_ACCESS_TOKEN` | Name the imported functions still read. | **Not done** as a live credential. `lib/scopify-runtime/hubspot.cjs` drops `accessToken` in the `Client` constructor and sends traffic through `hubspotFetch`, which never uses the Replit HubSpot connector. `send-notification.js` comments that this name and `HUBSPOT_TOKEN` are the live connector and are ignored. |
| `HUBSPOT_TOKEN` | Same as above, the OS site's name. | **Not done** as a live credential. Same bridge. |
| `CLERK_SECRET_KEY` | Clerk Frontend API proxy. The proxy runs only when `NODE_ENV` is `production` and this key is set (`clerkProxyMiddleware.mts`). | **Unknown**. |
| `CLERK_PUBLISHABLE_KEY` | Server Clerk middleware, combined with the request host. | **Unknown**. |
| `VITE_CLERK_PUBLISHABLE_KEY` | Baked into the architect auth shell at build time. The shell throws if it is missing. | **Unknown**. A production cutover needs a **production** Clerk publishable key in the production build. A development key will not follow the domain. |
| `VITE_CLERK_PROXY_URL` | Optional Clerk proxy URL for the auth shell. | **Unknown**. |
| `NODE_ENV` | `production` turns on the Clerk proxy. | **Unknown** on the deployed process. |
| `STRIPE_SECRET_KEY` | The only secret the shared Stripe client reads. Must be `sk_test_` while `STRIPE_MODE=test`. A live key is refused. | **Unknown** if a test key is present. **Not done** for a live key: the client will not use one. |
| `STRIPE_PUBLISHABLE_KEY` | Pair to the secret, for the sandbox booking path. Must be `pk_test_` or both keys must be unset. | **Unknown** / **not done** for `pk_live_`. |
| `STRIPE_SECRET_KEY_TEST` | Listed in `.env.example`. The shared client does not read it. | **Unknown**. Not the live switch. |
| `STRIPE_PUBLISHABLE_KEY_TEST` | Publishable key `create-hold-setup.js` and `architect-card.js` return when `STRIPE_MODE` is not `live`. | **Unknown**. |
| `STRIPE_SECRET_KEY_LIVE` | Listed in `.env.example`. The shared client does not read it. | **Not done**. Setting it does not enable live charges. |
| `STRIPE_PUBLISHABLE_KEY_LIVE` | Returned to the browser when `isLive` is true. `isLive` is computed once, when `stripe-hold.js` and `architect-card.js` load. | **Unknown**. A live card form would still call a client that refuses live mode. |
| `STRIPE_BILLING_WEBHOOK_SECRET` | `architect-billing-webhook.js`. | **Unknown**, and the route cannot succeed until the migration gate lets Stripe call it. See gaps. |
| `DAILY_API_KEY` | Real Daily rooms. Unset, the sandbox opens `/consultation-room.html` as a placeholder (`service-modes.cjs`, `replit.md`). | **Unknown**. |
| `DAILY_SUBDOMAIN` | Daily. Named in `.env.example`. | **Unknown**. |
| `DAILY_WEBHOOK_SECRET` | HMAC on Daily webhooks. | **Unknown**. |
| `DAILY_WEBHOOK_STRICT` | When `true`, a bad signature is ignored. When unset, a bad signature is logged and processing continues (`daily-webhook.js`). | **Not done** for production. Leave it unset only until a signed event has been compared. Do not cut over with it unset. |
| `EMAIL_USER` | From address passed to the Gmail connector transport. | **Unknown**. |
| `EMAIL_PASS` | Named in `.env.example` as a Google app password. `createTransport()` does not use it. Mail goes through the Replit `google-mail` connector (`notification-helpers.js`, `connectors.cjs`). | **Not done** as the production mail path. An app password in the secret store would not be what sends. |
| `ADMIN_UPLOAD_KEY` | `x-scopify-admin-key` on `upload-image`. | **Unknown**. The route is also behind the migration gate, so the key alone cannot upload. |
| `IMAGE_BASE_URL` | Public base for `/img/...` links written to HubSpot. Default `https://img.scopifyapp.com`. | **Unknown**. Safe to leave as the production host **after** that host serves the copied blobs. |
| `SITE_URL`, `URL`, `FUNCTIONS_BASE_URL`, `APP_URL` | Absolute links. Defaults include `https://app.scopifyapp.com`. | **Unknown**. Correct once DNS for `app.scopifyapp.com` lands on this app. Wrong if the new origin is a different hostname and these stay pointed at the old one. |
| `OS_URL`, `IMG_URL`, `BACKEND_URL` | Host rewrite for static files. Blank keeps the production host (`homeowner/.env.example`, `architect/.env.example`). | **Unknown**. |
| `CCI_ENDPOINT` | Neighborhood cost index. Default is `https://pre-alpha-scopify-backend.netlify.app/.netlify/functions/get-multiplier` (`update-qpo.js` on both backend and architect). | **Not done**. That default keeps calling Netlify after the custom domains move. `.env.example` says to copy the value from the Netlify dashboard. |
| `BILLING_API_BASE`, `IMAGE_API_BASE` | Architect server-to-server calls. | **Unknown**. Must be the new backend, not the Netlify host, before Netlify is stopped. |
| `HOMEOWNER_LIGHTS_EPOCH` | ISO date. Unset, every held consultation counts toward billing (`architect-billing.js`). | **Unknown**. `.env.example`: copy the exact value from Netlify. Must be copied before any billing run. |
| `ARCHITECT_BILLING_EPOCH` | Unset, architect billing records nothing (`architect-billing.js` header). | **Unknown**. Same copy-from-Netlify requirement. Set it the day billing goes live and then leave it. |
| `DEFAULT_OBJECT_STORAGE_BUCKET_ID` | Backend blob shim. On Replit, a missing bucket throws `App Storage is not configured` (`sites/backend/lib/netlify-blobs-shim/index.js`). Status page shows storage configured only when this is set (`index.cjs`). | **Unknown**. |
| `BLOBS_BUCKET_ID` | Optional explicit bucket. Architect shim uses it; backend shim prefers it over `DEFAULT_OBJECT_STORAGE_BUCKET_ID`. | **Unknown**. |
| `BLOBS_BACKEND` | `disk` forces local files even on Replit. | **Unknown**. Production must not be `disk`. |
| `BLOBS_DIR` | Disk fallback directory, default `.data/blobs`. Ephemeral. | **Not done** as production image storage. |
| `DATABASE_URL` | Postgres URL for `@workspace/db`. Importing that package throws if the variable is missing. The runtime mirror does not import that package. It reads this name only when `SCOPIFY_DB_MIRROR=on`. | **Unknown** on any hosted database. **Not done** as a production database: none is created here. Unset, the three servers still boot. See [Database](#15-database). |
| `SCOPIFY_DB_MIRROR` | `off` by default. `on` plus `DATABASE_URL` upserts sandbox CRM reads and writes into `crm_mirror_contacts` and `crm_mirror_deals`. | **Done** as a default of `off`. Not a cutover switch. |
| `SCOPIFY_HUBSPOT_LIVE_READ` | Must be `enabled` before `hubspot-live-read.cjs` can be constructed. Unset in this repo. | **Not done** as a live switch. **BLOCKED: needs John's go-ahead and a token from Mike.** |
| `HUBSPOT_LIVE_READ_TOKEN` | Read-only private-app token. Not `HUBSPOT_ACCESS_TOKEN` and not `HUBSPOT_TOKEN`. Unset in this repo. | **Not done**. The name is unused until the blocked switch. |
| `PORT` | Required by all three artifact servers. Supplied by the platform. | **Done** as a platform requirement. Not a secret. |
| `SCOPIFY_SERVICE` | `backend`, `os`, or `app` in the one-repo layout. The artifact entrypoints do not read it. | **Not done** as a routing switch. The three processes are separate. |

The Replit `google-mail` connector and the Replit HubSpot connector are not environment variables. The HubSpot connector is the live portal and the runtime never selects it (`crm-target.cjs`, `connectors.cjs`). The Gmail connector is the only send path, and it throws unless `SCOPIFY_EXTERNAL_ACTIONS=enabled`.

### 1.3 Live HubSpot, including a read-only configuration

| Precondition | Status | Evidence |
| --- | --- | --- |
| The connected account is the live portal `242039746`, and migration tests must not use it. | **Done** as a constraint. | `replit.md` Architecture decisions and Sandbox CRM. `crm-target.cjs` `LIVE_PORTAL_ID`. |
| A read-only configuration exists that can read portal `242039746` and cannot write it. | **Done** as code that refuses writes. **Not done** as a call that is allowed to run. **BLOCKED: needs John's go-ahead and a token from Mike.** | `lib/scopify-runtime/hubspot-live-read.cjs` is GET-only. `POST`, `PATCH`, `PUT`, and `DELETE` throw, and so does any path outside contact-by-email, the deals list, association reads, and property reads (`hubspot-live-read.test.cjs`). It cannot be constructed unless `SCOPIFY_HUBSPOT_LIVE_READ=enabled`, `SCOPIFY_EXTERNAL_ACTIONS=enabled`, and `HUBSPOT_LIVE_READ_TOKEN` are all set. None of those are set in the repo. `HUBSPOT_ACCESS_TOKEN` and `HUBSPOT_TOKEN` are not read. With the defaults, `assertPortalAllowed` still throws `LIVE_PORTAL_REFUSED` for portal `242039746` (`sandbox-crm.test.cjs`, "a sandbox token is sent to api.hubapi.com and a live portal id is refused"). The switch steps are in `docs/cutover/data-plan.md`. `generate-report.js` still contains the live forms URL `https://api-na2.hsforms.com/submissions/v3/integration/submit/242039746/...`; the fetch bridge blocks it. |
| With no sandbox token, production hostnames do not call `api.hubapi.com`. | **Done** as a safety behavior. | `crmMode()` returns `closed` on a non-preview host. Writes return 403. GET returns 404. Searches return an empty list. Preview hosts (`scopify-starter.replit.app`, `*.replit.dev`, `localhost`, `127.0.0.1`) default to `sandbox-fake`. `app.scopifyapp.com` is **not** a preview host (`preview-hosts.cjs`), so a cutover of that name with no sandbox token serves an empty CRM. |
| Existing live records were imported, or a reviewed live read path was approved. | **Not done** | `replit.md`: existing live HubSpot passwords and records were not read, imported, changed, or deleted. Production user linking is pending. |
| Record-level authorization on each customer route. | **Not done** for a live cutover. The table exists and defaults to closed. | `lib/scopify-runtime/route-policy.cjs` has a class for every function the architect and backend servers mount. `SCOPIFY_CUSTOMER_ROUTES` defaults to `closed`, and in that mode `previewGuard` is the same gate as before: homeowner bypass names still pass, and a signed-in caller on any other customer route still gets `503 MIGRATION_SAFE_MODE`. `sandbox` adds a record check on `homeowner-token` and `architect-token` only (no credential → 401, another record → 403, the matching signed link → the handler). Routes classed `blocked`, `architect-session`, `admin`, `sweep`, or `webhook` are not opened by the flag. `live` is not enabled in this build. |

Routes that skip the Clerk gate and the 503, by function name, on whichever app mounts them (`auth.cjs` `homeownerPhoneAuthBypassNames`). The architect app mounts `update-qpo` and `get-contract`, so those two are open on the architect process as well:

`homeowner-login`, `generate-report`, `get-qpo`, `get-consultation-status`, `match-architects`, `designer-directory`, `set-address`, `set-goals`, `send-qpo`, `send-revised-qpo`, `get-contract`, `get-hero`, `get-host`, `section-band`, `not-right-now`, `next-week`, `update-qpo`, `get-room`, `set-onsite`, `scheduling-event`, `sandbox-accept-qpo`.

`homeowner-login.js` still checks email plus the last four digits of the phone. `replit.md` says that route is retired at the adapter boundary. The adapter test says the opposite: `auth.test.cjs` expects `homeowner-login` and `get-qpo` to pass the guard. Against a closed CRM those handlers fail empty. They are not a live read-only mode.

`get-multiplier` is the only other function that skips the gate (`shim.cjs` `publicFunctions`). It serves the cost table and does not take a CRM token.

Architect password routes `login`, `signup`, and `change-password` return HTTP 410. That part is **done**.

### 1.4 Clerk production instance

| Precondition | Status | Evidence |
| --- | --- | --- |
| Development identities are separate from production identities. | **Done** as a design rule. | `replit.md` Stack. |
| A Clerk **production** instance is the one behind `app` / `os` after cutover, with `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, and a production build of `VITE_CLERK_PUBLISHABLE_KEY`. | **Unknown** | Keys are not in the repo. The proxy is inactive unless `NODE_ENV=production` and the secret is set. The auth-shell comment says configuration is the workspace Auth pane, and that proxying does not work for dev instances. |
| An architect who signs in is linked to their live HubSpot contact and can open the practice. | **Not done** | `accessFor()` in `auth.cjs` returns `pending` unless `publicMetadata.scopify` has `status: 'approved'`, a role of `architect`, `homeowner`, or `admin`, a numeric `contactId`, and an email that matches the verified Clerk email. `accessFromSessionClaims()` denies a verified email that does not match that contact. An approved architect's visible leads are filtered to that email; another architect's leads are not included. `GET /api/auth/session` still returns `migration: { customerActions: 'disabled', hubspot: 'live-not-accessed' }`. `scripts/link-architect-sandbox.mjs` builds that metadata for a ZZQA architect (North, East, South) and prints it. It does not call Clerk unless `--apply` is passed and `CLERK_SECRET_KEY` starts with `sk_test_`. A key starting with `sk_live_` is refused before any call. Nothing here writes live-contact metadata. Managed signup still grants identity only. Applying this to a production Clerk instance is blocked and needs John's go-ahead. |
| Homeowner sign-in is Clerk. | **Not done** | The bypass list exists "until homeowner Clerk ships" (`auth.cjs`). |

### 1.5 Database

| Precondition | Status | Evidence |
| --- | --- | --- |
| Drizzle schema holds the mirror and app-state tables. | **Done** for those tables. **Not done** as a move of customer records out of HubSpot. HubSpot stays the system of record. | `lib/db/src/schema/` defines `crm_mirror_contacts`, `crm_mirror_deals`, `link_audit`, `webhook_events`, `audit_log`, and `job_runs`. `lib/db/migrations/0000_scopify_mirror.sql` is the `drizzle-kit generate` output. `db-schema.test.cjs` applies that SQL to a fresh local Postgres. The mirror writer is `lib/scopify-runtime/db-mirror.cjs`, default `SCOPIFY_DB_MIRROR=off`. `db-mirror.test.cjs` runs a ZZQA generate, send, and accept against sandbox-fake and checks one contact row and one deal row, then a replay that does not add a duplicate. |
| `pnpm --filter @workspace/db run push` has somewhere to push a product schema. | **Not done** for a hosted database. **BLOCKED** if it would cost money or be the production instance. | Push stays dev-only, against a local throwaway database. This package does not create or alter a hosted Postgres. See `docs/cutover/data-plan.md`. |
| The running product servers require `DATABASE_URL`. | **Done** that they do not. | `db-boot.test.cjs` boots all three artifact servers with `DATABASE_URL` unset and asserts none of them import `@workspace/db`. `@workspace/db` still throws on import if that variable is missing. The runtime mirror uses `pg` directly and only when `SCOPIFY_DB_MIRROR=on` and `DATABASE_URL` is set. The backend status line is `Database: off` unless both are set, in which case it is `Database: mirror`, with no URL on the page. |

Cutover of customer, deal, contract, and billing records is a HubSpot question. It is blocked by the missing live read path above, not by Drizzle.

### 1.6 Image host

| Precondition | Status | Evidence |
| --- | --- | --- |
| `img.scopifyapp.com` can move onto this app and keep serving existing architect photos and cost audits. | **Not done** | `replit.md`: existing photos and cost audits were not in the archive and have not been transferred from Netlify. |
| `GET /img/{contactId}/{hero\|p1\|p2\|p3}.{ext}` is public. | **Done** for the route. **Not done** for the live bytes. | The path is class `public` in `route-policy.cjs`, including `/img/:contactId/:file`. `lib/scopify-runtime/images.cjs` serves `GET` and `HEAD` from the blob store with the extension's content type, a public `Cache-Control`, and JSON 404 when the key is missing. `..` and a disallowed extension are rejected. With `SCOPIFY_CUSTOMER_ROUTES` unset or `closed`, `legacyPreviewGuard` lets the function name `serve-image` through and no other name. `sandbox` also allows GET/HEAD on a `public` class. A session is not required. Other customer routes stay gated. The reserved paths `/api/stripe/webhook` and `/api/daily/webhook` stay class `webhook` and are not mounted. `stripe-webhook` and `daily-webhook` are signature-only. `architect-billing-webhook` stays on the legacy Clerk gate. The four sweep routes stay on that gate too, and they also require an internal `sweep` signature. |
| Blob bytes survive a restart and are the Netlify `architect-images` and `cost-audits` stores. | **Not done** | The shim stores objects in Replit Object Storage only when `REPL_ID` or `REPLIT_DEPLOYMENT` is set and `BLOBS_BACKEND` is not `disk`. Otherwise it writes `.data/blobs` on local disk. `scripts/import-blobs.mjs` can load a folder or zip the client exports (`architect-images/<key>`, `cost-audits/<key>`, `manifest.sha256`). It is dry-run unless `--apply`, and it refuses a URL or a `netlify` / `scopifyapp.com` argument. This team does not pull from Netlify. See `docs/cutover/files-import.md`. `upload-image.mjs` still writes HubSpot the public URL `${IMAGE_BASE_URL}/img/${key}` (default `https://img.scopifyapp.com`). After the CNAME moves, those URLs hit this app. They 404 until the export is applied to the production bucket. That apply is blocked. |
| The homeowner Netlify Image CDN path has a stand-in. | **Done** for same-origin static photos only. | `createHomeownerApp` serves `/.netlify/images?url=/...` by sending the original file. That does not cover `/img/...` blobs. |

### 1.7 Email

| Precondition | Status | Evidence |
| --- | --- | --- |
| Transactional mail to homeowners and architects sends from this app. | **Not done** for real inboxes. **Done** as a dry-run outbox. | Every send, including both `send-notification.js` copies, goes through `lib/scopify-runtime/mailer.cjs`. Default `SCOPIFY_MAILER=outbox` stores the message in memory and `.data/outbox` and does not call Gmail. `allowlist-send` uses the connector only when `SCOPIFY_EXTERNAL_ACTIONS=enabled` and every recipient matches `MAIL_ALLOWED_PATTERN` (default `@example.com`); anyone else is logged and not sent. `live` throws `not enabled in this build`. Admin-class `GET /backend/outbox` shows the stored ZZQA messages. Turning on real mail is blocked and needs John's go-ahead. |
| `EMAIL_PASS` / SMTP is configured. | **Not done** | The transport does not read it. |
| Reply-To and BCC match the live product. | **Done** as addresses in code. | Reply-To `noreply@scopifyapp.com` (the comment says that mailbox deliberately does not exist). BCC `hi@scopifyapp.com`. Support copy in templates uses `support@scopifyapp.com`. |
| DNS for mail stays where it is. | **Done** as a public-DNS observation, and it must stay that way during an app cutover. | 4 December 2026, resolver `1.1.1.1`: MX is Google (`aspmx.l.google.com` and the four `alt` hosts). SPF on `scopifyapp.com` includes Google, `242039746.spf03.hubspotemail.net`, and MailerSend. DMARC at `_dmarc.scopifyapp.com` is `p=none`. A Google DKIM record is published at `google._domainkey.scopifyapp.com`. None of those records should be edited to move the app. |

### 1.8 Stripe live

| Precondition | Status | Evidence |
| --- | --- | --- |
| Sandbox booking can place a $199 test hold, or a labeled fake hold, and will not call Stripe with a live key. | **Done** for the sandbox path. | `replit.md` Migration status. `service-modes.cjs`. `sandbox-booking.test.cjs` covers `STRIPE_MODE=live`, a live secret, and a live publishable key. All refuse. |
| Live $199 manual-capture holds and architect billing can run with `STRIPE_MODE=live`. | **Not done** | The shared client refuses that mode. `stripe-hold.js` still branches on `isLive` for hold behavior that the client will never reach. `create-hold-setup.js` and `architect-card.js` return `STRIPE_PUBLISHABLE_KEY_LIVE` or `STRIPE_PUBLISHABLE_KEY_TEST`, which are different variables from `STRIPE_PUBLISHABLE_KEY`. |
| Stripe can POST the billing webhook. | **Not done** | `architect-billing-webhook.js` is a normal function. It is not public and not in the homeowner bypass. Stripe has no Clerk session, so the guard returns 401 before signature verification. A separate test-mode route, `stripe-webhook`, verifies `STRIPE_WEBHOOK_SECRET` with no Clerk session, refuses `livemode: true`, and refuses any mode other than `test`. Live registration of that route is BLOCKED. See `docs/cutover/payments-video-live-switch.md`. |
| Epochs copied, one billing runner, Netlify's `architect-billing-run` schedule stopped first. | **Not done** | See cron. Two billing runners would close statements twice. |

### 1.9 Scheduler, webhooks, and host routing

| Precondition | Status | Evidence |
| --- | --- | --- |
| One scheduler, and the Netlify schedules are stopped before it starts. | **Not done** as the live runner. **Done** as a dry-run that stays off. | `lib/scopify-runtime/scheduler.cjs` starts only when `DISABLE_CRON=0` and `SCHEDULER_OWNER=replit`. The committed default is `DISABLE_CRON=1`, so the artifact does nothing. Each job takes an in-memory window lock (a Postgres `job_runs` lock is a documented seam for the database package). While external actions are disabled, a run is a dry-run: one outbox note, no send, no charge. `POST /backend/jobs/:name/run?dryRun=1` is the manual dry-run. Sweep HTTP routes require an internal `sweep` signature. The four UTC schedules are unchanged: `idle-qpo-sweep` `0 14 * * *`, `architect-billing-run` `17 14 * * *`, `consultation-reminder-sweep` `*/5 * * * *`, `stage-expiry-sweep` `0 * * * *`. Netlify still owns them. Stopping those schedules is Mike's action and is **BLOCKED**. See `docs/cutover/cron-inventory.md`. Do not boot `sites/backend/server.js`. |
| Daily webhook receives `participant.joined` and `meeting.ended`. | **Done** for a signed sandbox `meeting.ended`. **Not done** for live attendance. | `daily-webhook` checks the HMAC and ignores a duplicate event id. A signed `meeting.ended` expires the sandbox room. It does not write HubSpot attendance unless `DAILY_LIVE_ATTENDANCE=enabled`, which stays unset. Invalid signatures are rejected. Live Daily registration is BLOCKED. See `docs/cutover/payments-video-live-switch.md`. |
| The four customer hostnames land on the right app. | **Not done** as a cutover. The in-process map exists and is not deployed. | `lib/scopify-runtime/host-router.cjs` maps `app.scopifyapp.com` and `beta.scopifyapp.com` to the homeowner app, `os.scopifyapp.com` to the architect app (prefix `/architect`), and `img.scopifyapp.com` to the backend app. `scopify-starter.replit.app`, `localhost`, and `127.0.0.1` dispatch by path. Any other host is 404. The router does not open a socket to those names. See `docs/cutover/host-map.md`. The three artifact servers still do not switch on `Host` by themselves. `beta` serves the homeowner artifact in-process; a 301 to `app` is still not implemented. Putting this router on a public listener, and any DNS change, is blocked and needs John's go-ahead. `urls.cjs` still rewrites the same hostnames inside static files for a single origin with prefixes. |
| `beta.scopifyapp.com` 301s to `app.scopifyapp.com`. | **Not done** on the cutover entrypoint. | The redirect is in `sites/homeowner/server.js`, which is not what `createHomeownerApp` runs. |
| White-label host `scopify.sweebearchitecture.com` keeps working. | **Not done** for a DNS move. | It CNAMEs to the same Netlify site as `app`. Brand files exist at `sites/homeowner/brand/scopify.sweebearchitecture.com/`. Icon rewrites for that host are in `sites/homeowner/netlify.toml`, which the Express app does not apply. `createHomeownerApp` does serve `brand/<hostname>/` for favicon paths when the folder exists. The dress-up CSS is in `homeowner-session.js`. |

---

## 2. Gaps that block a production launch

Ranked by what breaks if DNS moves while the gap is open. Money and live CRM data come first.

### 1. Customer workflows cannot be turned on

`previewGuard` returns `503` with `MIGRATION_SAFE_MODE` for every authenticated route that is not on the homeowner bypass list, including when `SCOPIFY_EXTERNAL_ACTIONS=enabled`, as long as `SCOPIFY_CUSTOMER_ROUTES` is unset or `closed`. The route table in `route-policy.cjs` is the record-level policy. `sandbox` opens only signed homeowner and architect links against the sandbox CRM. `live` is not enabled in this build. Architect sign-in can succeed and still cannot load a practice. Booking, billing, profile updates, and account cancel stay closed.

Evidence: `lib/scopify-runtime/shim.cjs`, `auth.test.cjs`, `replit.md` Architecture decisions and the "Do not enable customer workflows yet" paragraph.

### 2. The live HubSpot path is still off

A GET-only client exists (`hubspot-live-read.cjs`) and is not enabled. Portal `242039746` is refused with the defaults. `HUBSPOT_ACCESS_TOKEN` and `HUBSPOT_TOKEN` are ignored. A production hostname with no sandbox token gets an empty CRM. Existing homeowners, deals, contracts, and architects would not appear. Turning the sandbox token on would show the test portal, not Mike's live one. Turning the read-only client on is **BLOCKED: needs John's go-ahead and a token from Mike** (`docs/cutover/data-plan.md`).

Evidence: `lib/scopify-runtime/crm-target.cjs`, `connectors.cjs`, `hubspot.cjs`, `replit.md` Sandbox CRM.

### 3. Stripe cannot take live money, and the webhook cannot be called

`STRIPE_MODE=live` and live keys are refused by the client the functions actually use. The billing webhook is behind the Clerk gate, so Stripe's servers get 401. Holds, re-authorization, capture, architect statements, and the card form's live publishable key do not form one working path.

Evidence: `service-modes.cjs`, `stripe.cjs`, `create-hold-setup.js`, `architect-card.js`, `architect-billing-webhook.js`, `shim.cjs`.

### 4. Mail to real people cannot send

`mailer.cjs` defaults to `outbox`. Messages are stored and shown on `/backend/outbox`. The Gmail connector is not called. `live` throws. `allowlist-send` still refuses anyone outside `MAIL_ALLOWED_PATTERN` unless external actions are enabled, and the committed default is `disabled`. Consultations, reminders, contracts, and billing mail do not leave the machine. The Netlify site would still be the sender until its functions are stopped. Enabling real mail is blocked and needs John's go-ahead.

Evidence: `lib/scopify-runtime/mailer.cjs`, both `send-notification.js` copies, `notification-helpers.js`. The Gmail connector is only reachable from the mailer. The bypass list is by function name, so architect `update-qpo` and `get-contract` skip the gate too.

### 5. Schedules and attendance are not movable yet

The artifact scheduler exists and does not start. `DISABLE_CRON` stays `1`, and `SCHEDULER_OWNER` stays unset. A dry-run writes one outbox note per window and does not bill. Sweep routes reject a caller who lacks the internal signature. A signed sandbox `meeting.ended` can expire the room; live attendance and the Netlify scheduler stop are still blocked. The five-minute job is what releases or re-authorizes the $199 hold, sends the T-15 join link, and adjudicates no-shows (`netlify.toml` comment). `meeting.ended` is what starts the architect's draft clock (`daily-webhook.js`). Netlify still runs the four schedules. Stopping them is **BLOCKED** (Mike). Starting `SCHEDULER_OWNER=replit` before that stop would mail and bill twice. That start is blocked and needs John's go-ahead.

Evidence: `index.cjs`, `shim.cjs`, `sites/backend/cron.js`, `sites/backend/netlify.toml`, `daily-webhook.js`, `replit.md` ("Keep scheduled jobs disabled until the existing Netlify scheduler has been stopped and a single production runner has been deliberately selected").

### 6. `img.scopifyapp.com` would stop serving the current photos

`GET /img/...` is public now, and a missing key is a JSON 404. The bytes were never copied. `scripts/import-blobs.mjs` waits for an export Mike makes himself. HubSpot already stores URLs at `IMAGE_BASE_URL` (default `https://img.scopifyapp.com`). A CNAME change makes every existing photo and cost-audit link hit this app, which will 404 until that export is applied. Applying it to the production bucket is blocked.

Evidence: `replit.md` Migration status, `serve-image.mjs`, `upload-image.mjs`, `shim.cjs`.

### 7. The four hostnames do not map onto the three processes

`os.scopifyapp.com` today is the architect site at the root of its Netlify host. This architect process serves that UI at `/architect/`. `img.scopifyapp.com` today is the backend Netlify site. `lib/scopify-runtime/host-router.cjs` maps those names in-process and does not open a socket to them. It is not on a public listener. `beta.scopifyapp.com` would not 301. `scopify.sweebearchitecture.com` is a fifth name on the homeowner Netlify site, in a different DNS zone, and has to move in the same change or it keeps serving Netlify while `app` serves the new code. Putting the router on a public listener, and any DNS change, is blocked and needs John's go-ahead.

`CCI_ENDPOINT` still defaults to `pre-alpha-scopify-backend.netlify.app`, so QPO pricing keeps depending on Netlify after the custom domains move, until that variable is set to the new backend.

Evidence: `index.cjs`, `urls.cjs`, `sites/homeowner/server.js`, `update-qpo.js`, `scripts/uat-homeowner-landing.mjs`, public DNS in section 3.

### 8. Homeowner authentication is the old phone check, on routes the gate does not cover

Once a live CRM path exists, those bypassed handlers are the ones that would run first, with email and four phone digits, and without a record-level check. `update-qpo`, `send-qpo`, `set-address`, `set-goals`, and `get-contract` are on that list. The bypass is by function name, so the architect app's `update-qpo` and `get-contract` are open as well. Architect routes that are not on the list, such as `get-qpos` and `update-profile`, stay behind the 503. The product would be half-open.

Evidence: `auth.cjs`, `homeowner-login.js`, `auth.test.cjs`, `sites/architect/netlify/functions/update-qpo.js`.

### 9. Clerk users are not linked to live contacts

Production Clerk keys were not verified. Even with a production instance, approval metadata is never written, and the session payload hardcodes customer actions disabled. Architects who already use the Netlify OS would not land in their dashboard after the flip.

Evidence: `auth.cjs`, `artifacts/scopify-architect/src/App.tsx`, `replit.md`.

### 10. Billing epochs are not in the repo

`HOMEOWNER_LIGHTS_EPOCH` and `ARCHITECT_BILLING_EPOCH` must be copied from Netlify before any billing run. Unset, the lights epoch treats every held consultation as billable, and the billing epoch records nothing. Guessing either date changes who is charged.

Evidence: `architect-billing.js`, `sites/backend/.env.example`.

Lower, still required before launch, not a reason to move DNS by themselves:

- `DAILY_WEBHOOK_STRICT` defaults to accepting a failed signature.
- `isLive` is captured at process start in `stripe-hold.js` and `architect-card.js`. A mode flip needs a restart, and the comment in `stripe-hold.js` describes a test SetupIntent left on a deal after a live flip.
- The architect blob shim does not require a bucket id before it constructs a client. The backend shim does. A mis-set bucket writes images somewhere other than the store the URLs imply.
- Drizzle now has the mirror and app-state tables. That does not move customer records out of HubSpot, and it does not create the hosted database. A HubSpot cutover is still the one this product is built for, and it is still blocked by the live read switch above.

---

## 3. Cutover and rollback runbook

Do not start this runbook until section 2, items 1 through 7, are closed and the decisions in section 4 are written down. A maintenance window does not fix a 503 gate or a refused CRM. Zero downtime does not either.

The procedure below is what a person does in DNS and in the host consoles. It is not a script. It does not call the live sites.

### 3.1 What DNS is today

Looked up 4 December 2026 from `1.1.1.1`. The four app CNAMEs were confirmed again from `8.8.8.8`. TTLs are what those responses carried. They can change. Check them again the day anyone is allowed to edit the zone.

| Name | Record | Target | TTL |
| --- | --- | --- | --- |
| `scopifyapp.com` | NS | `ns-cloud-b1` through `ns-cloud-b4.googledomains.com` | 21600 (6h) |
| `scopifyapp.com` | A | `199.60.103.47`, `199.60.103.147` | 1800 (30 min) |
| `www.scopifyapp.com` | CNAME | `242039746.group0.sites.hscoscdn-na2.net` | 1800 |
| `app.scopifyapp.com` | CNAME | `stately-lollipop-4badb0.netlify.app` | 3600 (1h) |
| `beta.scopifyapp.com` | CNAME | `stately-lollipop-4badb0.netlify.app` | 3600 |
| `os.scopifyapp.com` | CNAME | `serene-macaron-39f5c2.netlify.app` | **14400 (4h)** |
| `img.scopifyapp.com` | CNAME | `pre-alpha-scopify-backend.netlify.app` | 3600 |
| `scopify.sweebearchitecture.com` | CNAME | `stately-lollipop-4badb0.netlify.app` | 3600 |

`sweebearchitecture.com` is a different zone: NS `ns-cloud-d1` through `ns-cloud-d4.googledomains.com`.

`www` and the apex A records sit on HubSpot's site CDN (the portal id is in the `www` CNAME). They are the marketing site. Leave them alone.

Mail stays on Google. Leave MX, SPF, DKIM, and DMARC alone.

The Netlify hostnames (`stately-lollipop-4badb0.netlify.app`, `serene-macaron-39f5c2.netlify.app`, `pre-alpha-scopify-backend.netlify.app`) keep working after the custom-domain CNAMEs change. That is the rollback target. Do not delete those sites as part of the cutover.

### 3.2 Choose a window

Two shapes. The safe one, once the code gaps are closed, is a short maintenance window. Overlap is how mail and charges double.

**Short maintenance window.** One writer at a time. Customers see a holding page, or errors, for the length of the freeze plus DNS TTL.

- Trade-off: a planned outage. In-flight consultations need a time when no one is in a Daily room and no $199 capture is due. The five-minute sweep means "quiet" has to be checked on the calendar, not assumed from the clock.
- Trade-off: rollback is one CNAME revert per name, and it is understandable.
- This matches an undecided downtime budget. Pick the length in section 4. Lower the TTL first or the window is silently four hours long because of `os`.

**Zero downtime, meaning both origins serve the same names while caches expire.** This is the wrong shape for this product until writes are single-homed.

- During the TTL overlap, some clients still hit Netlify and some hit the new app. Both would read and write the same HubSpot portal, the same Stripe customers, and the same Daily rooms if both are fully enabled.
- Netlify cron would keep running on its own clock. The new runner would too. Reminders, hold re-authorization, and the daily billing close would fire twice.
- Image URLs are one hostname. There is no way for half of them to stay on Netlify Blobs and half to be on the new bucket without a copy finishing first.
- A read-only period on the new origin, with Netlify still the only writer, is a rehearsal. It is not the cutover. The moment the new origin may write, Netlify's schedules and its function deploys have to be stopped. That moment is a freeze, even if it is five minutes. Call it a maintenance window.

There is no weighted-DNS or blue-green switch in this repo. Do not invent one in the Google Cloud DNS console on the day.

### 3.3 Before the week of the cutover

A person with the Google Cloud DNS console for `scopifyapp.com`:

1. Write down the current records from section 3.1, including TTLs, in the change ticket. If they differ from this note, the ticket wins.
2. Lower only these TTLs to 300 seconds: `app`, `os`, `img`, `beta`. Do not change the targets yet. Do not change apex, `www`, MX, or TXT.
3. `os` is cached for four hours today. Change its TTL at least one full current TTL before the cutover (four hours minimum, a day is kinder). `app`, `img`, and `beta` need at least an hour. Do this no later than the Friday before the chosen Monday.
4. A person with the zone for `sweebearchitecture.com` does the same for `scopify.sweebearchitecture.com` if that name is in scope. If it is not in scope, say so in the ticket: it will keep serving Netlify.

A person with Netlify, without changing production behavior yet:

5. Confirm the three sites still exist and that their `*.netlify.app` names match section 3.1. Those names are the rollback CNAMEs.
6. List the scheduled functions on `pre-alpha-scopify-backend` and confirm they are the four in `netlify.toml`. Do not disable them until the window.
7. Copy `HOMEOWNER_LIGHTS_EPOCH`, `ARCHITECT_BILLING_EPOCH`, and the real `CCI_ENDPOINT` off the Netlify environment UI into the new secret store. Copy names. Do not paste the values into git, Slack, or this file.
8. Plan the blob copy of stores `architect-images` and `cost-audits` from Netlify Blobs to the bucket named by `DEFAULT_OBJECT_STORAGE_BUCKET_ID` / `BLOBS_BUCKET_ID`. The copy is a prerequisite, not a cutover-day surprise. This repo does not contain the files.

A person with the new runtime's secret store:

9. Confirm the production process will boot `artifacts/scopify-homeowner/server.mjs`, `artifacts/scopify-architect/server.mjs`, and `artifacts/api-server/server.mjs`. Confirm nobody is starting `sites/*/server.js`.
10. Confirm `HUBSPOT_SANDBOX_TOKEN` is unset on that production process, and that a reviewed live read path exists. Until gap 2 is closed, stop here.
11. Confirm the Clerk production instance, the live Stripe keys, the Gmail connector, `DAILY_API_KEY`, `DAILY_WEBHOOK_SECRET`, and `STRIPE_BILLING_WEBHOOK_SECRET` are the production ones. Build the architect shell with the production `VITE_CLERK_PUBLISHABLE_KEY`.
12. Leave `DISABLE_CRON` at `1` and leave `SCOPIFY_EXTERNAL_ACTIONS` at `disabled` until the window, even after the code can honor them.
13. Put a hostname router in front of the three processes, or serve all four names through one origin that matches `urls.cjs` (homeowner at `/`, architect at `/architect/`, backend and `/img/` at the backend). The current UAT proxy is a test script. It is not that router. Decide which shape in section 4, and deploy it before the window.
14. Point Daily's webhook and Stripe's billing webhook at the new public URLs only during the window, after the gate allows unauthenticated signed POSTs. Write the old webhook URLs down first so they can be put back.

### 3.4 Cutover day, maintenance window

Clock times are America/New_York, because `architect-billing.js` uses that zone. The actual start time is a decision.

1. Check the consultation calendar for the window. If anyone is inside T-15 through the end of a booked call, move the window.
2. Tell the on-call which CNAMEs will change and where the written rollback records are.
3. On Netlify, disable the four scheduled functions. Do this before the new process is allowed to write. Confirm a schedule list that shows them disabled.
4. Stop deploys to the three Netlify sites for the window. Leave the sites published so the `*.netlify.app` names still answer.
5. Finish the blob copy. Check one known object key in the new bucket by name, from the bucket console, not by requesting `img.scopifyapp.com`.
6. On the new process only, set the reviewed production values: live CRM mode once it exists, `STRIPE_MODE=live` once the client accepts it, `SCOPIFY_EXTERNAL_ACTIONS=enabled` once real recipients can be mailed, `CCI_ENDPOINT` at the new backend, epochs copied, `DAILY_WEBHOOK_STRICT=true` after one signed event has been checked. Restart the processes so `isLive` and the Stripe client pick up the mode.
7. Keep `DISABLE_CRON=1` until step 10.
8. Change these CNAMEs in Google Cloud DNS, one at a time, and wait for each to be visible from a public resolver before the next:
   - `app.scopifyapp.com` → the new homeowner (or the shared router)
   - `beta.scopifyapp.com` → the same target, if beta should keep following app
   - `os.scopifyapp.com` → the new architect (or the shared router)
   - `img.scopifyapp.com` → the new backend (or the shared router)
   - `scopify.sweebearchitecture.com` → the same target as `app`, in its own zone, if it is in scope
9. Do not edit apex A, `www`, NS, MX, SPF, DKIM, or DMARC.
10. After public resolvers show the new CNAMEs, start the single scheduler on the new backend and set `DISABLE_CRON=0` only if the sweep routes are actually able to run. One runner. Then retarget the Daily and Stripe webhooks.
11. A person who is allowed to use the product checks, on the new names: homeowner landing, an existing QPO still readable, an architect sign-in that lands on the right contact, one image URL, one webhook delivery in the Stripe or Daily dashboard, and the backend health payload showing the live CRM label and storage configured. This note does not do that check.
12. Leave the Netlify sites up, schedules off, for the soak. Raise TTLs back to an hour or more only after rollback is no longer the plan.

### 3.5 Rollback

Rollback is DNS, plus turning the old schedules back on. Do it if health checks fail, if the wrong portal is being written, if images 404, or if mail or charges look duplicated.

1. On the new process, set `DISABLE_CRON=1` and stop the scheduler before any Netlify schedule is enabled. Two runners is the failure mode this step exists to avoid.
2. Set `SCOPIFY_EXTERNAL_ACTIONS=disabled` and `STRIPE_MODE=test` on the new process so a client that still has the new CNAME cached cannot keep charging or emailing.
3. Put the CNAMEs back:

   | Name | Rollback target |
   | --- | --- |
   | `app.scopifyapp.com` | `stately-lollipop-4badb0.netlify.app` |
   | `beta.scopifyapp.com` | `stately-lollipop-4badb0.netlify.app` |
   | `os.scopifyapp.com` | `serene-macaron-39f5c2.netlify.app` |
   | `img.scopifyapp.com` | `pre-alpha-scopify-backend.netlify.app` |
   | `scopify.sweebearchitecture.com` | `stately-lollipop-4badb0.netlify.app` |

4. Put the Daily and Stripe webhooks back to the URLs written down in section 3.3.
5. Re-enable the four Netlify scheduled functions only after the new scheduler is stopped.
6. If TTL was lowered to 300, most resolvers follow the revert within a few minutes. Some will keep the new target until their previous cache entry dies. If the TTL was not lowered, `os` can keep the new target for up to four hours. Say that out loud before calling the rollback done.
7. Do not delete blobs from either store during rollback. Do not delete HubSpot records. A cutover that ran against the refused live portal will not have written portal `242039746`. A cutover that ran after a live path was added may have. Those writes are data repair, owned by John, not an automatic DNS step.

### 3.6 What "zero downtime" would take, later

Only after gaps 1 through 7 are closed:

1. New origin on a hostname that is not the customer CNAME. Rehearse reads against a read-only live HubSpot token. Confirm images from the copied bucket. Confirm Clerk production sign-in. Confirm Stripe test mode still refuses live keys on that rehearsal host.
2. Lower TTLs as in section 3.3.
3. At the window, stop Netlify schedules, disable Netlify function writes, enable the new writer, then move CNAMEs. The stop-then-start is the maintenance window. It can be short. It is not zero for writes.
4. Overlap with both sides allowed to write is not a step in this runbook.

---

## 4. Decisions needed from John and Mike

Downtime has not been chosen. DNS ownership is visible as a nameserver and is not the same thing as knowing who can log in.

1. **Cutover date.** Monday 14 December 2026 matches "ready next week, cut over the Monday after that weekend" if the weekend in question is 12–13 December. Monday 7 December 2026 is the other reading. This repository cannot meet either date until section 2 is closed. The decision is the date to aim at after the gaps, or an explicit slip.
2. **Time of day and time zone.** Billing code uses `America/New_York`. The window should be written in that zone, with a start and an end.
3. **Acceptable downtime.** Undecided. The recommendation in this note is a short freeze with one writer, after TTLs are 300 seconds. State a maximum (for example 15 minutes, 1 hour) or say a freeze is not acceptable and accept that the launch waits on a design this repo does not have.
4. **Who changes DNS for `scopifyapp.com`.** Public NS is Google Cloud DNS (`ns-cloud-b1`–`b4.googledomains.com`). Someone still has to own the console login. Name that person. Name a second person for rollback.
5. **Who changes DNS for `sweebearchitecture.com`.** Different zone (`ns-cloud-d1`–`d4`). Decide whether `scopify.sweebearchitecture.com` moves with `app` or stays on Netlify on purpose.
6. **Leave the marketing site.** Confirm apex and `www` stay on the HubSpot CDN. This runbook does not move them.
7. **Leave mail DNS.** Confirm MX, SPF, DKIM, and DMARC stay. Sending code would move to the Replit Gmail connector, which is a product change, not a DNS change. Decide who that Gmail mailbox is, and whether MailerSend is still in the path.
8. **Who turns off Netlify schedules,** and who is allowed to turn them back on. Name the person. The four function names are in section 1.9.
9. **Live HubSpot.** Approve a read-only private app on portal `242039746` as a rehearsal, or approve a read-write cutover, or keep the portal closed. The code today can only do the third. John has to authorize any live token. The Replit HubSpot connector must stay unused.
10. **Clerk production instance.** Confirm there is one, that the production build uses it, and who sets `publicMetadata.scopify` for each existing architect. Development users do not come across.
11. **Stripe.** Confirm the live account, who creates the webhook endpoint, and that no test SetupIntent ids are sitting on live deals (the failure `stripe-hold.js` describes).
12. **Images.** Who copies `architect-images` and `cost-audits`, and how they prove the copy without requesting the live image host from an untrusted machine.
13. **One cron owner** after Netlify is quiet, and whether that process is a Reserved VM so the five-minute sweep does not sleep.
14. **Beta.** Keep `beta.scopifyapp.com` as a 301 to `app`, or retire the name. The artifact homeowner server does neither until someone adds it.
15. **Who tells architects and homeowners** if a consultation falls inside the window.

Until 1, 3, 4, 9, 10, and 11 have names and answers, the runbook stays a plan.
