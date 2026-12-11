# QA sign-off, 2026-12-10

Base: `http://127.0.0.1:5191`

Health sha a7dbc83. That is git HEAD at server boot (a7dbc83). A sign-off commit made after the servers start is not part of this sha.

Flags for this run: `SCOPIFY_EXTERNAL_ACTIONS=disabled`, `DISABLE_CRON=1`, `STRIPE_MODE=test`, `SCOPIFY_CRM_MODE=sandbox-fake`, `SCOPIFY_CUSTOMER_ROUTES=closed`, `SCOPIFY_MAILER=outbox`, `SCOPIFY_DB_MIRROR=off`.

This run stayed on localhost. It did not call scopify-starter.replit.app or any production host.

| # | Case | Result | Evidence |
| --- | --- | --- | --- |
| 1 | Landing opens the calculator | pass | ZIP field is visible after the landing button. [01-landing-calculator.png](01-landing-calculator.png) |
| 2 | Section bands lock | pass | $50K – $75K [02-section-band.png](02-section-band.png) |
| 3 | Generate gives an outline | pass | outline opened for the ZZQA homeowner [03-outline.png](03-outline.png) |
| 4 | Three ZZQA architects match, send, North accepts | pass | sent to North; accept status scheduling [04-architects.png](04-architects.png), [04-north-accepted.png](04-north-accepted.png) |
| 5 | myScopify shows the outline; unknown email is ACCOUNT_NOT_FOUND | pass | ACCOUNT_NOT_FOUND [05-myscopify.png](05-myscopify.png), [05-account-not-found.png](05-account-not-found.png) |
| 6 | $199 hold on test card 4242 and the room opens | pass | Hold status: authorized — $199.00 on Visa •••• 4242 then Hold status: released — $199.00 on Visa •••• 4242 [06-room.png](06-room.png), [06-declined.png](06-declined.png) |
| 7 | Tampered link shows the safe message; a raw deal id URL is denied | pass | This link is not valid. [07-tampered.png](07-tampered.png), [07-raw-deal.png](07-raw-deal.png) |
| 8 | Cross-architect lead access denied | pass | north cross status 403 [08-north-leads.png](08-north-leads.png) |
| 9 | /architects CTAs reach sign-up and sign-in | pass | http://127.0.0.1:5191/architect/sign-in [09-architects.png](09-architects.png), [09-sign-up.png](09-sign-up.png) |
| 10 | Corner-lot question inline error | pass | Answer whether the house is on a corner lot first. [10-corner-lot.png](10-corner-lot.png) |
| 11 | /img ZZQA fixture is public | pass | image/jpeg [11-img.png](11-img.png) |
| 12 | Email outbox shows the ZZQA emails | pass | outbox lists the generated homeowner address [12-outbox.png](12-outbox.png) |
| 13 | Health shows the three safety flags | pass | a7dbc83 [13-health.png](13-health.png), [13-backend-status.png](13-backend-status.png) |
| 14 | Smoke script passes against the target | pass | smoke ok |

Video: [uat-full.webm](uat-full.webm)

All listed cases passed. None were skipped.
