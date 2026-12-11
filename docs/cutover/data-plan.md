# Data plan: HubSpot and Postgres

HubSpot stays the system of record. Postgres is a mirror and an app-state store. Nothing in this package moves records out of HubSpot, and nothing here creates the hosted production database.

`SCOPIFY_DB_MIRROR` defaults to `off`. `SCOPIFY_HUBSPOT_LIVE_READ` and `HUBSPOT_LIVE_READ_TOKEN` are unset. `SCOPIFY_EXTERNAL_ACTIONS` stays `disabled`, `DISABLE_CRON` stays `1`, and `STRIPE_MODE` stays `test`.

## What stays in HubSpot

These objects stay in the CRM. This package does not change HubSpot workflows, pipelines, or property definitions on any portal.

- Contacts: homeowners and architects, including the `scopify_*` profile fields.
- Deals: the homeowner outline and the architect consultation clones, including the `qpo_*` fields.
- Associations between those contacts and deals.
- Property definitions. The names this code reads and writes are listed in `lib/scopify-runtime/hubspot-field-map.json`. `docs/qa/hubspot-field-parity.md` is the comparison against the sandbox catalog. A live or sandbox portal comparison is `scripts/check-hubspot-fields.mjs`, and it calls only portal `248238808`.

Portal `242039746` stays refused on the default path. `HUBSPOT_ACCESS_TOKEN` and `HUBSPOT_TOKEN` stay ignored.

## What moves into Postgres

App state and a copy of sandbox CRM records. The copy is not the source of truth. Losing the mirror does not delete the HubSpot record.

| Table | What it holds |
| --- | --- |
| `crm_mirror_contacts` | HubSpot contact id, portal id, properties JSON, `synced_at`. Unique on portal id + HubSpot id. |
| `crm_mirror_deals` | Same shape for deals. |
| `link_audit` | Hash of a signed-link token id, kind, record ref, created, expires, revoked. The raw token is not stored. |
| `webhook_events` | Provider, event id (unique), received at, status. For a later idempotent webhook inbox. |
| `audit_log` | Actor, action, record ref, at. |
| `job_runs` | Job name, window key (unique with the name), started, finished, status. For a later single cron owner. |

`SCOPIFY_DB_MIRROR=on` with `DATABASE_URL` set upserts a sandbox or sandbox-fake CRM read or write into the contact and deal mirror. The same HubSpot id updates the same row. With `DATABASE_URL` unset, the three servers boot as they do today and do not import `@workspace/db`.

The schema is `lib/db/src/schema/`. The SQL is `lib/db/migrations/0000_scopify_mirror.sql`, produced by `drizzle-kit generate`. `pnpm --filter @workspace/db run push` stays a dev-only command against a local throwaway database. This package does not push to a hosted database.

## Read scopes for a later read-only private app

Mike would create this private app. It is read-only. It is not created here.

- `crm.objects.contacts.read`
- `crm.objects.deals.read`
- `crm.schemas.contacts.read`
- `crm.schemas.deals.read`

Association reads use the object read scopes. The client that would call them is `lib/scopify-runtime/hubspot-live-read.cjs`. It allows only:

- `GET` a contact by email (`idProperty=email`)
- `GET` the deals list
- `GET` contact/deal associations
- `GET` contact and deal property schemas

`POST`, `PATCH`, `PUT`, and `DELETE` throw. Any other path throws. The client can be constructed only when all three of `SCOPIFY_HUBSPOT_LIVE_READ=enabled`, `SCOPIFY_EXTERNAL_ACTIONS=enabled`, and `HUBSPOT_LIVE_READ_TOKEN` are set. Those are not set in this repo.

## Rehearsing the copy

`node scripts/export-hubspot-readonly.mjs` writes local JSON.

- With no `HUBSPOT_SANDBOX_TOKEN`, it writes the in-process sandbox-fake records and does not call HubSpot.
- With a token, it runs only when `HUBSPOT_SANDBOX_PORTAL_ID` is `248238808`. It GETs account details first and stops if the portal id is anything else, including `242039746`. Object reads are GET only.
- A URL argument that is not `https://api.hubapi.com`, including `app.scopifyapp.com`, `os.scopifyapp.com`, `img.scopifyapp.com`, `beta.scopifyapp.com`, `scopifyapp.com`, `sweebearchitecture.com`, and Netlify, is refused before any call.

## Live switch

**BLOCKED: needs John's go-ahead and a token from Mike.**

Do not do these steps as part of this package. They are the later switch, written down so the flags are not flipped by accident.

1. John agrees that a read-only private app on portal `242039746` is allowed. Until that agreement, the portal stays refused.
2. Mike creates that private app with the four read scopes above and gives the token to the person who holds the production secret store. The token is not committed and is not pasted into git, chat, or this file.
3. A hosted Postgres exists, paid for and approved separately. This package does not create it. `DATABASE_URL` on the production process stays unset until that database exists and the mirror has been applied there by a person, not by this repo's push script against a shared host.
4. Only after 1–3, on the production process and not in this repo: set `HUBSPOT_LIVE_READ_TOKEN`, then `SCOPIFY_HUBSPOT_LIVE_READ=enabled`. Turning on `SCOPIFY_EXTERNAL_ACTIONS` is a separate decision and still does not open the migration gate by itself (`replit.md`).
5. Leave `DISABLE_CRON=1` and `STRIPE_MODE=test`. Leave `HUBSPOT_ACCESS_TOKEN` and `HUBSPOT_TOKEN` unset. Do not point the mirror at portal `242039746` until John has accepted the read path and the hosted database.
6. Re-run `scripts/check-hubspot-fields.mjs` against the sandbox before any live read, and treat missing custom properties in `docs/qa/hubspot-field-parity.md` as a schema gap to close on the sandbox first.

Stopping means unsetting `SCOPIFY_HUBSPOT_LIVE_READ` and `HUBSPOT_LIVE_READ_TOKEN`, and setting `SCOPIFY_DB_MIRROR=off`.
