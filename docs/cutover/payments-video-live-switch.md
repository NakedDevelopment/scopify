# Payments and video: future live switch

**Every step below is BLOCKED. Do not perform any of them.**

This note is the later switch from the test-mode and sandbox-fake paths onto a live Stripe account and a production Daily domain. The code in this repository still refuses that switch. `STRIPE_MODE` stays `test`. Live keys (`sk_live_`, `pk_live_`) are refused. An empty `DAILY_ALLOWED_DOMAINS` stays in fake mode. No step here was executed while this note was written.

Who must say go: **John**. Mike Sweebe owns the live Stripe account and the production Daily app. Neither has approved this switch. A coding agent must not flip it.

## What works today, and only in test or fake mode

- `POST /.netlify/functions/stripe-webhook` and `POST /api/stripe-webhook` verify `STRIPE_WEBHOOK_SECRET` against the raw body. There is no Clerk session on that route. `payment_intent.amount_capturable_updated`, `payment_intent.canceled`, `payment_intent.succeeded`, and `charge.refunded` update the in-memory ZZQA deal. The same event id is applied once. `livemode: true` is rejected with HTTP 400 and a log line that contains the event id and type only.
- Amounts are `HOLD_AMOUNT_CENTS` ($199) and `CONSULT_FEE_CENTS` ($399) in `lib/scopify-runtime/payment-config.cjs`. The hold is authorized at sandbox booking, captured when the architect accepts, canceled when the QPO is declined or expires, and refunded after a capture. Fake mode and `sk_test_` mode use the same state assertions.
- `POST /.netlify/functions/daily-webhook` verifies `DAILY_WEBHOOK_SECRET` (HMAC-SHA256 over `timestamp.body`, key base64-decoded). A bad signature is HTTP 400. A repeated event id does not change state again. `meeting.ended` marks the sandbox consultation ended and expires the room. It does not write the live HubSpot portal.
- With no Daily key, or with a key and an empty `DAILY_ALLOWED_DOMAINS`, booking still opens `/consultation-room.html`. That is fake mode.
- `/backend/` reports payments and video as `fake` or `test`, and whether each webhook secret is configured (`yes` or `no`). It does not print secret values.

The idempotency store is in memory (`lib/scopify-runtime/event-store.cjs`). A Postgres implementation is a later follow-up and is not wired.

`DAILY_LIVE_ATTENDANCE` is not a committed default. Setting it would run the old HubSpot attendance writer. Leave it unset.

The architect billing webhook (`architect-billing-webhook`, secret name `STRIPE_BILLING_WEBHOOK_SECRET`) is a different route. It is still behind the Clerk gate. This switch does not open it.

## BLOCKED steps

Do not check these off. Do not run them against a live account, a production Daily app, or any `scopifyapp.com` / Netlify host.

| Step | Who must say go | Status |
| --- | --- | --- |
| 1. Name the Stripe live account owner and confirm the account is Mike's, separate from any test account. | John, after Mike confirms he owns the live account | **BLOCKED** |
| 2. Register the live webhook endpoint in that Stripe account for `payment_intent.amount_capturable_updated`, `payment_intent.canceled`, `payment_intent.succeeded`, and `charge.refunded`. Point it at the production backend route only after DNS cutover is its own approved change. | John | **BLOCKED** |
| 3. Rotate keys. Put the live secret and publishable key in the secret store under the names the process reads, then set `STRIPE_MODE`. The code still refuses any mode other than `test` and any `sk_live_` or `pk_live_` key, so this step also needs a reviewed code change that is not in this package. | John | **BLOCKED** |
| 4. Set `STRIPE_WEBHOOK_SECRET` to the signing secret of the endpoint from step 2. Rotate it if it was ever copied into a log, a pull request, or a screenshot. | John | **BLOCKED** |
| 5. Run a live refund test against a real charge. Do not. A refund of a real homeowner is a product decision and a money movement. | John | **BLOCKED** |
| 6. Choose the Daily production domain. Daily has no test mode. "Test" in this repo means a free development Daily account whose room host is listed in `DAILY_ALLOWED_DOMAINS`. It is never Mike's production Daily app and never a `scopifyapp.com` host. Setting the production domain, `DAILY_API_KEY`, and `DAILY_WEBHOOK_SECRET` for that app is a separate go-ahead. | John, after Mike confirms the Daily app | **BLOCKED** |

## Also not done

- No request was sent to `app.scopifyapp.com`, `os.scopifyapp.com`, `img.scopifyapp.com`, `beta.scopifyapp.com`, `scopifyapp.com`, `sweebearchitecture.com`, or Netlify.
- Portal `242039746` was not called.
- `SCOPIFY_EXTERNAL_ACTIONS` stays `disabled`. `DISABLE_CRON` stays `1`. `STRIPE_MODE` stays `test`.
- No live Stripe key, no real email, no DNS change, no Replit publish.
