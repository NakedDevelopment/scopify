# Scopify

Migration of the supplied Scopify homeowner site, architect portal and backend, preserving the existing interface and business logic.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — backend
- `pnpm --filter @workspace/scopify-homeowner run dev` — homeowner site
- `pnpm --filter @workspace/scopify-architect run dev` — architect portal
- Start services through their managed artifact workflows, which supply ports and routing.
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- No database conversion was performed: HubSpot remains the original source of CRM records.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Migrated services: Express 4 compatibility runtime, original CommonJS and ES-module functions
- The original architect React app and homeowner HTML/JS are served without redesign, not embedded in iframes.
- CRM/email: Replit HubSpot and Gmail connectors; no copied OAuth tokens or SMTP passwords
- Persistent files: App Storage through the supplied Netlify Blobs compatibility layer
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/scopify-runtime/sites/` — supplied homeowner, architect and backend sources/assets
- `lib/scopify-runtime/index.cjs` — three app factories
- `lib/scopify-runtime/shim.cjs` — function adapter, static-file protection and migration safety gate
- `lib/scopify-runtime/urls.cjs` — request-local host/prefix rewriting
- `lib/scopify-runtime/connectors.cjs`, `hubspot.cjs` — connected-service adapters
- `artifacts/*/server.mjs` — separate preview server entrypoints

## Architecture decisions

- Preserve the imported UI and function contracts instead of replacing a large established product with a smaller mockup.
- Services share a compatibility runtime but retain independent entrypoints.
- The user confirmed that the connected HubSpot account is **live**, not a test portal. Do not use it for migration tests. Use local stubs or a separate test portal, and keep customer actions disabled until authentication is secured and production access is explicitly approved.
- Keep scheduled jobs disabled until the existing Netlify scheduler has been stopped and a single production runner has been deliberately selected.

## Product

The original product includes renovation estimates, qualified project outlines, architect matching, consultations, contracts, cost audits, image uploads and billing.

## Migration status

- Preview import is running; the complete operational migration is **not finished**.
- Backend loads 44 original functions; architect portal loads 11.
- `/` is Homeowner, `/architect/` is Architect, `/backend/` is Backend status/uploads.
- All 21 market landing routes are preserved.
- `DISABLE_CRON=1`, `STRIPE_MODE=test`, and `SCOPIFY_EXTERNAL_ACTIONS=disabled` are intentional safety settings.
- HubSpot/Gmail adapters are wired but have not been exercised against a real test account. Adapter serialization was checked using local stub responses only.
- Stripe connection was dismissed by the user. Payment functions fail explicitly without credentials; no placeholder keys were created.
- Daily video credentials, webhook configuration, billing/light epochs, original file transfer and production domain cutover remain pending.
- **Do not enable customer actions yet:** the imported architect authentication stores passwords in HubSpot and several original functions trust caller-supplied identities. Replace that authentication/authorization with a managed provider before public customer access. Imported auth is currently blocked by the migration safety gate; no new local authentication was implemented.
- Existing photos and cost audits were not present in the archive and have not been transferred from Netlify.

## Gotchas

- Do not run the imported `sites/*/server.js` or `cron.js` directly; the artifact entrypoints use the shared safety-aware runtime.
- The imported backend's Stripe SDK initialization was made lazy so all functions can load without fake payment keys.
- The archive omitted `hero.jpg`; the migrated site serves the archive's own `situations/default.jpg` for that fallback.
- Server code, dependencies and configuration are blocked by the static-file middleware.
- Production artifact configuration runs Node servers, not the unused Vite scaffold output.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
