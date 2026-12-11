# Hostname map

**Status: code only. Do not change DNS. Do not point these names at this process.**

`lib/scopify-runtime/host-router.cjs` is an in-process router. It reads the `Host` header and hands the request to one of the three apps. It does not resolve DNS, it does not open a connection to any `scopifyapp.com`, `sweebearchitecture.com`, or Netlify host, and it does not change records.

Putting the router on a public listener is blocked and needs John's go-ahead. Until then the three artifact servers stay separate processes and do not switch on `Host` by themselves.

## Map

| Host | Artifact | What the router does with the path |
| --- | --- | --- |
| `app.scopifyapp.com` | Homeowner (`createHomeownerApp`) | Unchanged. Pages stay at `/`. |
| `beta.scopifyapp.com` | Homeowner | Same as `app`. A 301 from beta to app is not implemented. |
| `os.scopifyapp.com` | Architect (`createArchitectApp`) | A path that is not already under `/architect` is rewritten there, because this process serves the OS UI at `/architect/`. |
| `img.scopifyapp.com` | Backend (`createBackendApp`) | Unchanged. `/img/...` and `/api/...` are on the backend app. |
| `scopify-starter.replit.app` | By path | `/architect` → architect, `/backend`, `/api`, `/.netlify`, `/img` → backend, everything else → homeowner. |
| `localhost`, `127.0.0.1` | By path | Same as the Replit preview host. |
| Any other host | None | HTTP 404 `Not found`. |

`scopify.sweebearchitecture.com` is not in this map. Moving that name is a different DNS zone and is blocked with the rest of the cutover.

## What this does not unlock

- `SCOPIFY_CUSTOMER_ROUTES` stays `closed` unless a process sets `sandbox`. `live` is not enabled in this build.
- `SCOPIFY_EXTERNAL_ACTIONS` stays `disabled`. `DISABLE_CRON` stays `1`. `STRIPE_MODE` stays `test`.
- Portal `242039746` stays refused.
- `/api/stripe/webhook` and `/api/daily/webhook` are reserved in the route policy as class `webhook`. This package does not mount a handler for either path.
- `/img/...` is class `public`. With the flag closed, the migration gate still answers that route. The image bytes have not been copied.

Scripts that accept a URL must call `refuseRemoteUrl()`. It throws `PRODUCTION_HOST_REFUSED` for `scopifyapp.com`, `sweebearchitecture.com`, `netlify.app`, and `netlify.com`, including subdomains.
