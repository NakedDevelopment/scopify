# Rollback and the 72-hour watch

**Status: documented only. Nothing in this note was executed. DNS and Netlify steps are BLOCKED until John says to go.**

This is the rollback companion to [production-readiness.md](./production-readiness.md) section 3. The DNS records, TTLs, and Netlify site names below are copied from that note's section 3.1 (looked up 4 December 2026). They were not looked up again, and no request was sent to a DNS host, to Netlify, or to any `*.scopifyapp.com` name.

HubSpot portal `242039746` stays the system of record. This app does not write it. A sandbox or in-process record created during a watch window is not a live customer record.

The three safety flags stay at their committed defaults for the whole watch: `SCOPIFY_EXTERNAL_ACTIONS=disabled`, `DISABLE_CRON=1`, `STRIPE_MODE=test`. Turning any of them to a live value is blocked until John gives the go-ahead.

## Who decides

| Decision | Owner |
| --- | --- |
| Call a rollback | John. A second person, named in the cutover ticket, can call it if John cannot be reached. |
| Change DNS for `scopifyapp.com` | BLOCKED. The public nameservers are Google Cloud DNS (`ns-cloud-b1` through `ns-cloud-b4.googledomains.com`). The console login is not in this repo. Nobody runs this step until John names the operator and says to go. |
| Change DNS for `sweebearchitecture.com` | BLOCKED. Different zone (`ns-cloud-d1` through `ns-cloud-d4`). Same rule. |
| Disable or re-enable Netlify schedules | BLOCKED. John names the person. This note does not log into Netlify. |
| Live HubSpot, live Stripe, real mail, real cron | BLOCKED. John has to authorize each one. The code defaults stay off. |

## Triggers

Roll back if any one of these is true. Numbers are thresholds, not suggestions.

1. `GET /backend/healthz` is HTTP 503, or `failedFunctions` is non-empty, on three checks in a row.
2. `GET /backend/healthz` reports `mode` other than `migration-safe`, `scheduledJobs` other than `disabled`, or `scheduler` other than `off`, unless John already approved that exact change in the ticket. Those three lines are how this build shows `SCOPIFY_EXTERNAL_ACTIONS=disabled`, `DISABLE_CRON=1`, and the scheduler staying off. `STRIPE_MODE=test` stays the committed default.
3. `crm` is anything other than the closed or sandbox-fake label on a process that is allowed to see customer traffic. A live portal id of `242039746` on any call is an immediate rollback. One such call is enough.
4. Customer-route HTTP 5xx is above 5 percent of requests in any 15-minute window. This build does not expose `/backend/metrics`. Read the failures from the service logs.
5. Two schedulers are running. Netlify's four jobs (`idle-qpo-sweep`, `architect-billing-run`, `consultation-reminder-sweep`, `stage-expiry-sweep`) and this app's runner must not both be on. `DISABLE_CRON=0` while Netlify schedules are still enabled is a trigger.
6. Any charge, hold, or email to an address that is not an `@example.com` test inbox.
7. Image responses for keys that were serving before the window return 404 on more than 1 percent of requests in 15 minutes.
8. John or Mike says the product is wrong for customers, including a fee or outline that does not match the calculator cases in the runtime tests.

`GET /backend/healthz` is the health check. This build does not have a maintenance switch. A 503 on a customer route is not by itself a rollback if health still shows migration-safe mode, scheduled jobs disabled, and the scheduler off.

## Revert steps

Do these in order. Steps marked BLOCKED are not executed by this package and must not be executed until John says so.

1. On the new process, set `DISABLE_CRON=1` and do not start a scheduler. Confirm `GET /backend/healthz` shows `scheduler` of `off` and `scheduledJobs` of `disabled`.
2. Set `SCOPIFY_EXTERNAL_ACTIONS=disabled` and `STRIPE_MODE=test` on the new process. Restart it so the process picks the values up. Confirm `mode` is `migration-safe`. A client that still has a new CNAME cached must not be able to charge or email.
3. Leave the new origin on those three safe values until the old origin is the one customers hit. This build does not have a maintenance switch. `/backend/healthz` keeps answering.
4. BLOCKED. Put the CNAMEs back. Do not edit apex A, `www`, NS, MX, SPF, DKIM, or DMARC. From production-readiness.md section 3.5:

   | Name | Rollback target |
   | --- | --- |
   | `app.scopifyapp.com` | `stately-lollipop-4badb0.netlify.app` |
   | `beta.scopifyapp.com` | `stately-lollipop-4badb0.netlify.app` |
   | `os.scopifyapp.com` | `serene-macaron-39f5c2.netlify.app` |
   | `img.scopifyapp.com` | `pre-alpha-scopify-backend.netlify.app` |
   | `scopify.sweebearchitecture.com` | `stately-lollipop-4badb0.netlify.app` |

   `os` was cached for four hours (TTL 14400) on 4 December 2026. If that TTL was not lowered first, some resolvers keep the new target for up to four hours. Say that before calling the rollback done.
5. BLOCKED. Put the Daily webhook and the Stripe billing webhook back to the URLs written down before the window. This repo does not contain those URLs.
6. BLOCKED. Re-enable the four Netlify scheduled functions only after step 1 is confirmed. Two runners is the failure this order exists to avoid.
7. Leave both blob stores in place. Do not delete objects from either store.

## Records created during the window

HubSpot portal `242039746` is the source of truth for homeowners, deals, contracts, and architects. This build refuses that portal. A watch that never received a live token did not write those records.

Records that do exist from a sandbox run:

- In-process `sandbox-fake` deals and contacts live in the process. They disappear on restart. They are not copied into the live portal.
- A developer-test portal reached only through `HUBSPOT_SANDBOX_TOKEN` (portal `248238808` when that token is the one issued for it) is not the live CRM. Leave those test records. Do not delete them as part of rollback, and do not import them into portal `242039746`.
- Stripe test holds (`STRIPE_MODE=test`, card `4242`) are not live charges. Do not capture them. A sandbox-fake hold never left this process.
- Mail in `GET /backend/outbox` was not delivered. There is nothing to recall.
- Signed links (`?t=`) stop working when the process restarts if they were minted with the sandbox key. Homeowners use myScopify, which reads HubSpot, not the sandbox link key.

If a later build is given a live write path and it does write portal `242039746`, those writes are data repair. John owns that repair. It is not an automatic DNS step, and this package does not perform it.

## 72-hour watch

Clock times are America/New_York, the zone `architect-billing.js` uses. Start the clock when John says the window has started, not when this file was written. Each checkpoint is a read of `/backend/healthz`, plus the trigger list above. No checkpoint changes DNS, Netlify, Stripe mode, cron, or the live portal.

| Checkpoint | What to record |
| --- | --- |
| 1 hour | Health sha, the three flags, ready status, function load failures, 5xx count, crm mode. Confirm no live portal call. |
| 6 hours | Same reads. Confirm the outbox, if any, is only `@example.com`. |
| 24 hours | Same reads. Confirm `DISABLE_CRON` is still `1` and Netlify's four schedules were not started on this process. BLOCKED: do not open the Netlify dashboard from this runbook. |
| 48 hours | Same reads. John decides whether the watch continues or a rollback is called. |
| 72 hours | Same reads. John writes the close or the rollback in the ticket. Raising TTLs, stopping Netlify, and any DNS edit stay BLOCKED until that note exists. |

Alerts from this build are log lines only (`channel: "log"`). Email, Slack, and SMS are not sent. A person has to read the logs or the health payload. Naming a real alert channel is blocked until the client names one.
