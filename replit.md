# Scopify

Migration of the supplied Scopify homeowner site, architect portal and backend, preserving the existing interface and business logic.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — backend
- `pnpm --filter @workspace/scopify-homeowner run dev` — homeowner site
- `pnpm --filter @workspace/scopify-architect run dev` — builds and serves the architect portal
- Start services through their managed artifact workflows, which supply ports and routing.
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `node --test lib/scopify-runtime/auth.test.cjs` — local authentication-boundary regression tests, without CRM access <!-- pragma: allowlist secret -->
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only). Do not run this against anything but the local/dev database.
- HubSpot remains the system of record. No hosted database was created. `lib/db` still throws on import when `DATABASE_URL` is missing, and the site servers do not import it.

## Funnel Test 1 (sandbox white-label gate placement) <!-- pragma: allowlist secret -->

Internal sandbox only. Paths: `/go/sweebe` (traffic link, 50/50 sticky cookie), `/wl/sweebe` (Sweebe dress on the preview host), `/scoreboard` (noindex, no PII).

Arm behavior comes from `lib/scopify-runtime/funnel-test1.config.cjs`: <!-- pragma: allowlist secret -->

| Field | Control | Challenger |
|---|---|---|
| `gatePlacement` | `screen1` | `step8` |
| `gateFields` | Full name, ZIP, Email, Mobile | same four fields |
| `proofBand` | off | Landing B testimonials + ZIP 07043 sample outline | <!-- pragma: allowlist secret -->
| `geoEyebrow` | off (live Sweebe eyebrow) | off |
| `earlyRangeAtStep4` | off | off |

Test 2 (geo-matched eyebrow + early range at Step 4) should flip `geoEyebrow` / `earlyRangeAtStep4` and add the Step 4 range renderer. Assignment, events, leads, and the scoreboard stay as they are. <!-- pragma: allowlist secret -->

`?variant=control` or `?variant=challenger` forces an arm and marks the visit `qa`. The scoreboard excludes QA unless the toggle is on. No winner is shown until each arm has at least 100 visitors and 20 gate submits and a two-proportion z-test on gate-submit rate has `p < 0.05`. <!-- pragma: allowlist secret -->

Events (`visit`, `wizard_start`, `step4_zip`, `step7_review`, `gate_submit`, `call_booked`) store arm, event, timestamp, anonymous visitor id, QA flag, and UTM fields only. If `DATABASE_URL` is set, rows go to Postgres tables `funnel_events`, `funnel_leads`, and `funnel_spend` (created on first use). If it is unset, the homeowner process keeps them in memory. Sandbox leads, including UTMs, stay in that same store and never go to HubSpot.

Keep `SCOPIFY_EXTERNAL_ACTIONS=disabled`, `DISABLE_CRON=1`, and `STRIPE_MODE=test`. <!-- pragma: allowlist secret -->

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Migrated services: Express 4 compatibility runtime, original CommonJS and ES-module functions
- Homeowner HTML/JS and architect business-workflow sources are preserved. The architect authentication shell is now a compiled React app using managed authentication, not the insecure imported browser-storage login.
- Clerk manages identity, verification, sessions and account/password settings. Development identities are separate from production identities.
- CRM/email: Replit HubSpot and Gmail connectors; no copied OAuth tokens or SMTP passwords
- Persistent files: App Storage through the supplied Netlify Blobs compatibility layer
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/scopify-runtime/sites/` — supplied homeowner, architect and backend sources/assets
- `lib/scopify-runtime/index.cjs` — three app factories
- `lib/scopify-runtime/shim.cjs` — function adapter, static-file protection and migration safety gate
- `lib/scopify-runtime/route-policy.cjs` — per-route class table. `SCOPIFY_CUSTOMER_ROUTES` defaults to `closed`
- `lib/scopify-runtime/urls.cjs` — request-local host/prefix rewriting
- `lib/scopify-runtime/connectors.cjs`, `hubspot.cjs` — connected-service adapters
- `lib/scopify-runtime/auth.cjs`, `clerkProxyMiddleware.mts` — managed authentication, session identity and canonical production proxy
- `artifacts/scopify-architect/src/` — secure landing, sign-in, sign-up, identity portal and account management
- `artifacts/*/server.mjs` — separate preview server entrypoints

## Architecture decisions

- Preserve the imported UI and function contracts instead of replacing a large established product with a smaller mockup.
- Services share a compatibility runtime but retain independent entrypoints.
- The user confirmed that the connected HubSpot account is **live**, not a test portal. Do not use it for migration tests. Use local stubs or a separate test portal, and keep customer actions disabled until authentication is secured and production access is explicitly approved. <!-- pragma: allowlist secret -->
- Managed signup grants identity only, never practice/admin access. CRM association must be approved server-side; do not infer ownership from browser storage, submitted IDs or email matching against live HubSpot.
- Customer functions stay closed until each route has a record-level authorization policy. `SCOPIFY_CUSTOMER_ROUTES` defaults to `closed` (unset means the same). In that mode the migration gate is unchanged, including `503 MIGRATION_SAFE_MODE` for a signed-in caller. `sandbox` opens only routes classed `homeowner-token` or `architect-token`, and only for a valid signed link, and only when the CRM target is `sandbox-fake` or portal `248238808`. Portal `242039746`, an unknown portal, or any other CRM target leaves those routes at 503. `live` is not implemented and throws "not enabled in this build". Changing `SCOPIFY_EXTERNAL_ACTIONS` alone must never unlock the imported functions.
- Keep scheduled jobs disabled until the existing Netlify scheduler has been stopped and a single production runner has been deliberately selected. <!-- pragma: allowlist secret -->

## Sandbox CRM

The Replit HubSpot connector is the live portal `242039746`. The runtime never calls that connector.

- `HUBSPOT_SANDBOX_TOKEN` — private app on a free HubSpot **developer test** portal. When this is set, CRM calls go to `api.hubapi.com` with that bearer only. <!-- pragma: allowlist secret -->
- `HUBSPOT_SANDBOX_PORTAL_ID` — expected portal id. A mismatch, or portal `242039746`, is refused before any write.
- `SCOPIFY_CRM_MODE=sandbox-fake` — in-process CRM used when the token is absent. The token wins when both are set.
- With neither, production hosts stay closed: writes return HTTP 403 and searches return an empty list. Preview hosts (`scopify-starter.replit.app`, `*.replit.dev`, `localhost`, `127.0.0.1`) default to `sandbox-fake` so the homeowner flow runs in memory and never calls `api.hubapi.com`. `HUBSPOT_ACCESS_TOKEN` and `HUBSPOT_TOKEN` are ignored. Portal `242039746` is still refused.
- `node scripts/seed-hubspot-sandbox.mjs` creates the custom properties and three ZZQA architects in ZIP `07042`. It is safe to run again. Private-app scopes: `crm.objects.contacts.read`, `crm.objects.contacts.write`, `crm.objects.deals.read`, `crm.objects.deals.write`, `crm.schemas.contacts.read`, `crm.schemas.contacts.write`, `crm.schemas.deals.read`, `crm.schemas.deals.write`.
- Keep `SCOPIFY_EXTERNAL_ACTIONS=disabled`, `DISABLE_CRON=1`, `STRIPE_MODE=test`, and `SCOPIFY_CUSTOMER_ROUTES=closed`. `sandbox` is the only other value this build implements, and it still refuses the live portal. `live` is not enabled. <!-- pragma: allowlist secret -->
- `SCOPIFY_HUBSPOT_LIVE_READ` and `HUBSPOT_LIVE_READ_TOKEN` stay unset. The GET-only live client is blocked until John agrees and Mike supplies a read-only token. Portal `242039746` stays refused on the default path.

## Product

The original product includes renovation estimates, qualified project outlines, architect matching, consultations, contracts, cost audits, image uploads and billing.

## Migration status

- Preview import is running; the complete operational migration is **not finished**.
- Backend loads 44 original functions; architect portal loads 11.
- `/` is Homeowner, `/architect/` is Architect, `/backend/` is Backend status/uploads.
- All 21 market landing routes are preserved.
- `DISABLE_CRON=1`, `STRIPE_MODE=test`, `SCOPIFY_EXTERNAL_ACTIONS=disabled`, and `SCOPIFY_CUSTOMER_ROUTES=closed` are intentional safety settings. <!-- pragma: allowlist secret -->
- HubSpot/Gmail adapters are wired but have not been exercised against a real test account. Adapter serialization was checked using local stub responses only. <!-- pragma: allowlist secret -->
- Secure identity routes are `/architect/sign-in`, `/architect/sign-up`, `/architect/user-portal` and `/architect/account`; `GET /api/auth/session` returns a server-verified identity with no CRM access.
- The old architect login/signup/password-change handlers return HTTP 410 and no longer read or store HubSpot passwords. The old homeowner phone-last-four login route is also retired at the adapter boundary.
- Existing live HubSpot passwords and records were not read, imported, changed or deleted as part of the sign-in replacement. Production user linking and rollout are still pending.
- Sandbox booking (`/sandbox-booking.html`, ZZQA test deal only) places the $199 manual-capture hold through `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` when both are test keys (`sk_test_` / `pk_test_`) and `STRIPE_MODE=test`. A live key or any other mode refuses the booking. With both keys unset, that path records a labeled sandbox-fake hold on card 4242 and does not call Stripe. It does not read or write HubSpot. <!-- pragma: allowlist secret -->
- Consultation rooms use `DAILY_API_KEY` only when `DAILY_ALLOWED_DOMAINS` lists the room host. With the key unset, or with an empty allowlist, the sandbox opens a placeholder room at `/consultation-room.html`. `stripe-webhook` and `daily-webhook` are signature-only routes (`webhook` class in `route-policy.cjs`). They accept signed test or sandbox events and refuse live mode. The live Stripe and Daily switch is BLOCKED (`docs/cutover/payments-video-live-switch.md`). Billing/light epochs, original file transfer and production domain cutover remain pending. <!-- pragma: allowlist secret -->
- **Do not enable customer workflows yet:** `SCOPIFY_CUSTOMER_ROUTES` stays `closed` unless someone is deliberately exercising the sandbox. With `closed`, unsigned requests still receive HTTP 401 and authenticated requests still receive `503 MIGRATION_SAFE_MODE`, except the signature-only Stripe and Daily webhooks. With `sandbox` plus `SCOPIFY_CRM_MODE=sandbox-fake` (or portal `248238808`), a signed homeowner or architect link can open only the routes classed for that token. Every other customer route stays on the legacy gate. `SCOPIFY_CUSTOMER_ROUTES=live` is not enabled in this build. New accounts show Pending access until `publicMetadata.scopify` is approved, has a role, a numeric `contactId`, and a matching verified email. `scripts/link-architect-sandbox.mjs` prints that metadata for a ZZQA architect and does not call Clerk unless `--apply` is passed with a dev key. It refuses `sk_live_`. A production Clerk instance is not part of this build. Homeowner sign-in stays email plus last 4.
- Existing photos and cost audits were not present in the archive and have not been transferred from Netlify.

## Gotchas

- Do not run the imported `sites/*/server.js` or `cron.js` directly; the artifact entrypoints use the shared safety-aware runtime.
- The imported backend's Stripe SDK initialization was made lazy so all functions can load without fake payment keys.
- The archive omitted `hero.jpg`; the migrated site serves the archive's own `situations/default.jpg` for that fallback.
- Server code, dependencies and configuration are blocked by the static-file middleware.
- Production artifact configuration runs Node servers, not the unused Vite scaffold output.
- Architect production builds compile its Vite auth shell; its Node service serves `dist/public`. No in-browser Babel or React CDN is used for authentication.
- The canonical Clerk proxy is copied as `.mts` because this shared runtime is CommonJS and Node runs it directly with native TypeScript support.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
