# Live sandbox homeowner e2e — 2026-12-03

Evidence only. No application code was changed. The run did not call `*.scopifyapp.com` or `api.hubapi.com`, and it did not change Replit, merge, or publish.

| | |
|---|---|
| Target | https://scopify-starter.replit.app |
| Published commit | `3e7d807` (`main`) |
| Ran at | 2026-12-03T16:21:15Z through 2026-12-03T16:22:41Z |
| Identity | ZZQA TestHomeowner |
| Email | `zzqa+e2e-1796314875707@example.com` |
| Phone | `(201) 555-0199` (last 4 `0199`) |
| Unknown email | `zzqa+e2e-unknown-1796314875707@example.com` |
| Runner | `run-live-e2e.mjs` (Playwright, headless Chromium) |
| Video | `flow.webm`, `booking.webm` |
| Machine log | `run-log.json` |

No top-level navigation and no request went to `*.scopifyapp.com` or `*.hubapi.com` (`forbidden` in the run log is empty).

## Result

| Step | Result | Evidence |
|---|---|---|
| 1. Landing loads. “Tell us how you want to live” opens the calculator. No `*.scopifyapp.com` navigation. | **Pass** | `01-landing.png`, `02-calculator-opened.png`. URL stayed `https://scopify-starter.replit.app/`. `#firstName` was visible after the click. |
| 2. Goals, kitchen renovation in ZIP 07042, renovations band via `section-band` (200 with a band), plus an addition and a whole-house step. | **Pass** | `03-goals-zip-07042.png` through `12-review.png`. |
| 3. “Show me the number” → `generate-report` returns an outline with a price range. | **Fail** | `13-credentials.png`, `14-step3-failure.png`. HTTP 503 `HOST_UNAVAILABLE`. The page stayed on review. |
| 4. Matching shows the ZZQA architects → send → sandbox accept → “An architect has accepted your QPO”. | **Fail** | Not reached. `generate-report` did not create a deal, so there was no outline to match or accept. |
| 5a. myScopify login with that email and last 4 shows the outline. | **Fail** | `15-myscopify-gate.png`, `16-myscopify-after-login.png`. HTTP 404 `ACCOUNT_NOT_FOUND` for the email from step 3. No outline was stored. |
| 5b. An unknown email gives `ACCOUNT_NOT_FOUND`. | **Pass** | `18-myscopify-unknown-email.png`. |
| 6. `/sandbox-booking.html` with `4242 4242 4242 4242` shows “Hold status: authorized — $199.00”, then the consultation room opens. | **Pass** | `19-sandbox-booking.png`, `20-hold-authorized.png`, `21-consultation-room.png`. |
| 7. `/backend` status page shows CRM, payments, and video modes. | **Pass** | `22-backend-status.png` and `GET /backend/healthz` 200. |

## Step 2 responses

All three were `POST /backend/.netlify/functions/section-band` → **200**.

| Section | What was listed | Body |
|---|---|---|
| Renovations | Kitchen, full gut, good finish, ZIP 07042, goal “A kitchen that fits cooks and company” | `{"success":true,"band":"$50K – $75K"}` |
| Additions | Kitchen addition, good finish, corner lot answered No | `{"success":true,"band":"$125K – $150K"}` |
| Whole-house | Ceilings, 1st floor | `{"success":true,"band":"$0 – $25K"}` |

Review (`12-review.png`) listed that kitchen renovation, that kitchen addition, and ceilings before “Show me the number”.

## Step 3 failure

`POST /backend/.netlify/functions/generate-report` → **503**

Request (trimmed; full body is in `run-log.json`):

```json
{
  "email": "zzqa+e2e-1796314875707@example.com",
  "formData": {
    "fullName": "ZZQA TestHomeowner",
    "zipCode": "07042",
    "cellPhone": "+1 (201) 555-0199",
    "goalTags": ["working-kitchen"],
    "spaces": ["kitchen renovation s1", "kitchen addition s2"],
    "upgrades": [{ "id": "ceilings-refinishing-7x10-foot-area-70-sf", "qty": 1, "floor": "1st" }]
  }
}
```

Response:

```json
{"success":false,"error":"HOST_UNAVAILABLE","message":"This page is not taking new outlines right now. Please try again shortly."}
```

The review screen showed the same sentence in the banner (`14-step3-failure.png`). The URL never became `qpo.html?dealId=`. Playwright then waited 60s for that navigation and timed out.

Browser console on that page, before the 503:

- fourteen `Failed to load resource: the server responded with a status of 404 ()` entries while the calculator was open (the console text did not name the asset)
- one `Failed to load resource: the server responded with a status of 503 ()` at `2026-12-03T16:21:22.274Z`, which is this `generate-report` call

Published `generate-report.js` returns `HOST_UNAVAILABLE` when `isWhiteLabelHost(origin)` is true and `resolveHost` comes back empty. `scopify-starter.replit.app` is not in `SCOPIFY_HOSTS` in `white-label.js`, so this origin is treated as a white-label host. `/backend/healthz` at the same time reported CRM `closed` (no sandbox token, writes refused). A closed CRM search returns an empty result set, so the host lookup finds nobody and the outline is refused before a deal exists. This run did not change that.

## Step 5

Known email, `POST /backend/.netlify/functions/homeowner-login`:

Request: `{"email":"zzqa+e2e-1796314875707@example.com","phoneLast4":"0199"}`

Response **404**:

```json
{"success":false,"code":"ACCOUNT_NOT_FOUND","error":"No account found with that email. Please use the email you entered when generating your Project Outline."}
```

Console: `Failed to load resource: the server responded with a status of 404 ()` on `/myscopify`. The gate stayed up. This is the same code as an unknown account, because step 3 never wrote one.

Unknown email, same endpoint:

Request: `{"email":"zzqa+e2e-unknown-1796314875707@example.com","phoneLast4":"0199"}`

Response **404**:

```json
{"success":false,"code":"ACCOUNT_NOT_FOUND","error":"No account found with that email. Please use the email you entered when generating your Project Outline."}
```

## Step 6

`POST /api/sandbox-booking/book` → **200**. The page text was `Hold status: authorized — $199.00 on Visa •••• 4242`.

```json
{
  "success": true,
  "hubspot": "not-used",
  "externalActions": "disabled",
  "hold": {
    "status": "authorized",
    "amountLabel": "$199.00",
    "last4": "4242",
    "captureMethod": "manual",
    "paymentIntentId": "pi_fake_48a2273b8e0ac9b4",
    "mode": "fake"
  },
  "room": {
    "url": "/consultation-room.html?room=qpo-f0c86816f51b235a98b62b69",
    "dailyUrl": null,
    "mode": "fake"
  }
}
```

The room link opened `https://scopify-starter.replit.app/consultation-room.html?room=qpo-f0c86816f51b235a98b62b69`.

## Modes on `/backend`

From the status page and `GET /backend/healthz` (HTTP 200). None of these is a live HubSpot portal, a live Stripe charge, or a live Daily room.

| Service | Mode shown | What that means on this publish |
|---|---|---|
| CRM | `closed (no HUBSPOT_SANDBOX_TOKEN; writes refused)` | `livePortal: false`. Not the in-process `sandbox-fake` store, and not a sandbox portal. Writes are refused. |
| Payments | `fake` | “Sandbox-fake Stripe hold (STRIPE_SECRET_KEY is not set).” The booking hold id was `pi_fake_…`. Not a real Stripe PaymentIntent. |
| Video | `fake` | “Sandbox-fake consultation room (DAILY_API_KEY is not set).” `dailyUrl` was null. Not a real Daily room. |

Also on that page: migration-safe mode, customer actions disabled, 46 functions loaded, 0 load failures, scheduled jobs disabled, app storage configured.
