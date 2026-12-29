# Live sandbox homeowner e2e — run 2 — 2026-12-03

Evidence only. No application code was changed. The run did not call `*.scopifyapp.com` or `api.hubapi.com`, and it did not change Replit, merge, or publish.

| | |
|---|---|
| Target | https://scopify-starter.replit.app |
| Published commit | `7bdbf01` (PR #17, published 8:43 AM PT) |
| Finished | 2026-12-03T16:46:01Z |
| Identity | ZZQA TestHomeowner |
| Email | `zzqa+e2e-1796316335932@example.com` |
| Phone | `(201) 555-0199` (last 4 `0199`) |
| Unknown email | `zzqa+e2e-unknown-1796316335932@example.com` |
| Runner | `run-live-e2e.mjs` (Playwright, headless Chromium) |
| Video | `flow.webm`, `booking.webm` |
| Machine log | `run-log.json` |

No request in this run went to `*.scopifyapp.com` or `*.hubapi.com` (`forbidden` is empty).

## Result

All seven steps passed.

| Step | Result | Evidence |
|---|---|---|
| 1. Landing loads. “Tell us how you want to live” opens the calculator. No `*.scopifyapp.com` navigation. | **Pass** | `01-landing.png`, `02-calculator-opened.png`. URL stayed `https://scopify-starter.replit.app/`. |
| 2. Goals, kitchen renovation in ZIP 07042, renovations band via `section-band` (200 with a band), plus an addition and a whole-house step. | **Pass** | `03-goals-zip-07042.png` through `12-review.png`. |
| 3. “Show me the number” → `generate-report` returns an outline with a price range. | **Pass** | `13-credentials.png`, `14-outline.png`. Deal `8800000001001`. Low end `$186,180`, high end `$212,245`. |
| 4. Matching shows the ZZQA architects → send → sandbox accept → “An architect has accepted your QPO”. | **Pass** | `15-matching-architects.png` through `18-architect-accepted.png`. |
| 5a. myScopify login with that email and last 4 shows the outline. | **Pass** | `19-myscopify-gate.png`, `20-myscopify-after-login.png`. Project at ZIP 07042, estimated cost `$186,180`. |
| 5b. An unknown email gives `ACCOUNT_NOT_FOUND`. | **Pass** | `21-myscopify-unknown-email.png`. |
| 6. `/sandbox-booking.html` with `4242 4242 4242 4242` shows “Hold status: authorized — $199.00”, then the consultation room opens. | **Pass** | `22-sandbox-booking.png`, `23-hold-authorized.png`, `24-consultation-room.png`. |
| 7. `/backend` status page shows CRM, payments, and video modes. | **Pass** | `25-backend-status.png` and `GET /backend/healthz` 200. |

## Step 2 responses

All three were `POST /backend/.netlify/functions/section-band` → **200**.

| Section | What was listed | Body |
|---|---|---|
| Renovations | Kitchen, full gut, good finish, ZIP 07042, goal “A kitchen that fits cooks and company” | `{"success":true,"band":"$50K – $75K"}` |
| Additions | Kitchen addition, good finish, corner lot answered No | `{"success":true,"band":"$125K – $150K"}` |
| Whole-house | Ceilings, 1st floor | `{"success":true,"band":"$0 – $25K"}` |

## Step 3

`POST /backend/.netlify/functions/generate-report` → **200**

```json
{"success":true,"dealId":"8800000001001","total":212245}
```

The outline page showed **Total construction cost — low end $186,180** and **Total construction cost — high end $212,245**, for ZZQA TestHomeowner, ZIP 07042.

## Step 4

Matching cards: ZZQA North Studio, ZZQA East Studio, ZZQA South Studio (Montclair, NJ). North Studio was sent the outline.

`POST /backend/.netlify/functions/sandbox-accept-qpo` → **200**

```json
{"success":true,"status":"scheduling","sandbox":"sandbox-fake","dealIds":["8800000001003"],"accepted":[{"dealId":"8800000001003","architect":"zzqa.architect.north@example.com"}]}
```

After reload, the outline read: “An architect has accepted your QPO — scope changes now happen with them during your consultation.”

## Step 5

Known email, `POST /backend/.netlify/functions/homeowner-login` → **200**

```json
{"success":true,"firstName":"ZZQA","deals":[{"dealId":"8800000001001","name":"ZZQA TestHomeowner — 07042 QPO","zip":"07042","address":"1 ZZQA Test Lane","city":"Montclair","lowEndCost":"186180","totalCost":"212245"}]}
```

myScopify showed “1 Zzqa Test Lane”, ZIP 07042, estimated construction cost `$186,180`, and **View Project Outline**.

Unknown email `zzqa+e2e-unknown-1796316335932@example.com` → **404**

```json
{"success":false,"code":"ACCOUNT_NOT_FOUND","error":"No account found with that email. Please use the email you entered when generating your Project Outline."}
```

## Step 6

`POST /api/sandbox-booking/book` → **200**. The page text was `Hold status: authorized — $199.00 on Visa •••• 4242`.

```json
{"success":true,"hubspot":"not-used","externalActions":"disabled","hold":{"status":"authorized","amountLabel":"$199.00","last4":"4242","captureMethod":"manual","paymentIntentId":"pi_fake_35a1b0d24e2c8400","mode":"fake"},"room":{"url":"/consultation-room.html?room=qpo-8bbae7b9296f4bb23bc13993","dailyUrl":null,"mode":"fake"}}
```

The room opened at `https://scopify-starter.replit.app/consultation-room.html?room=qpo-8bbae7b9296f4bb23bc13993`.

## Modes on `/backend`

None of these is a live HubSpot portal, a live Stripe charge, or a live Daily room.

| Service | Shown | What that means on this publish |
|---|---|---|
| CRM | `sandbox-fake (in-process, no HubSpot portal)` | `livePortal: false`. In-process store. No HubSpot portal was called. |
| Payments | `fake` | “Sandbox-fake Stripe hold (STRIPE_SECRET_KEY is not set).” Hold id `pi_fake_35a1b0d24e2c8400`. |
| Video | `fake` | “Sandbox-fake consultation room (DAILY_API_KEY is not set).” `dailyUrl` was null. |

Also on that page: migration-safe mode, customer actions disabled, 46 functions loaded, 0 load failures, scheduled jobs disabled, app storage configured.
