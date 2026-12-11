# Cron inventory

The four schedules still belong to Netlify. This repository can dry-run them. It does not start them, and it does not call Netlify.

**BLOCKED.** Stopping the Netlify schedules is Mike's action. Starting `DISABLE_CRON=0` and `SCHEDULER_OWNER=replit` on this app before that stop would mail homeowners twice and close architect statements twice. That start needs John's go-ahead. Do not do it in this build.

Source of the expressions: `lib/scopify-runtime/sites/backend/netlify.toml` and `lib/scopify-runtime/sites/backend/cron.js`. Times are UTC. The artifact entrypoint is `artifacts/api-server/server.mjs`. Do not boot `sites/backend/server.js` or `sites/backend/cron.js`.

The scheduler in `lib/scopify-runtime/scheduler.cjs` starts only when `DISABLE_CRON=0` and `SCHEDULER_OWNER=replit`. The committed default is `DISABLE_CRON=1`, so it does nothing. While `SCOPIFY_EXTERNAL_ACTIONS` is not `enabled`, a run is a dry-run: one outbox note for that window, nothing sent, nothing billed. A second runner that shares the lock does not take the same window. `POST /backend/jobs/:name/run?dryRun=1` (admin class) is the manual dry-run. The sweep HTTP routes accept an internal `x-scopify-internal` signature of class `sweep` only.

The lock in this build is in-memory. A Postgres lock on table `job_runs` is the seam for the database package (`INSERT ... ON CONFLICT (window_key) DO NOTHING`). `SCHEDULER_LOCK=postgres` throws. That table is not created here.

| Name | Cron (UTC) | Route | Emails | Bills | Idempotency key |
| --- | --- | --- | --- | --- | --- |
| `idle-qpo-sweep` | `0 14 * * *` | `/.netlify/functions/idle-qpo-sweep` and `/api/idle-qpo-sweep` | `homeowner-idle-1`, `homeowner-idle-2`, `homeowner-idle-expiry` for a generated QPO that was never sent. Sundays are skipped by the function. | Nothing. | Deal stamps `qpo_idle_1_sent_at`, `qpo_idle_2_sent_at`, `qpo_idle_expiry_sent_at`, `qpo_idle_expired_at`. This scheduler also uses window key `idle-qpo-sweep:YYYY-MM-DD`. |
| `architect-billing-run` | `17 14 * * *` | `/.netlify/functions/architect-billing-run` and `/api/architect-billing-run` | None in `architect-billing-run.js` itself. | Closes architect statements (Stripe) when `ARCHITECT_BILLING_EPOCH` is set. Does nothing while that epoch is unset. Up to three catch-up periods per architect per run. | Contact stamp `scopify_billing_next_close` (a period closes once, then the stamp moves). Window key `architect-billing-run:YYYY-MM-DD`. |
| `consultation-reminder-sweep` | `*/5 * * * *` | `/.netlify/functions/consultation-reminder-sweep` and `/api/consultation-reminder-sweep` | T-36 reminder (`consultation-reminder-24h`), T-15 join links to both parties, no-show and hold-card templates. | Releases or re-authorizes the $199 hold, records the $199 architect no-show fee and the $149 homeowner no-show credit. | `qpo_reminder_24h_sent_at` and `qpo_reminder_15m_sent_at`. Window key `consultation-reminder-sweep:YYYY-MM-DDTHH:MMZ` floored to five minutes. |
| `stage-expiry-sweep` | `0 * * * *` | `/.netlify/functions/stage-expiry-sweep` and `/api/stage-expiry-sweep` | `scheduling-window-closed`, `scheduling-halfway`, draft and contract nudges, light reminders. A missed scheduling window wipes the architect's view and emails the homeowner. | No direct charge. | `qpo_scheduling_expired_at` and the `qpo_*_nudged_at` stamps. Window key `stage-expiry-sweep:YYYY-MM-DDTHHZ`. |

Live execution of the real sweep bodies from this scheduler throws `Live job execution is not enabled in this build.` Hooking those bodies up, and stopping Netlify, are the same blocked step.
