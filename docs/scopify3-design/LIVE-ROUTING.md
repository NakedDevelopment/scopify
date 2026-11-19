# Live URL routing (scopify-starter / production shape)

Confirm the **serving layer** before comparing screenshots to design prototypes.

## Architect (`/architect/*`)

| URL pattern | Served by | Notes |
|-------------|-----------|--------|
| `/architect/`, `/architect/sign-in`, `/sign-up`, `/user-portal`, `/account` | **`artifacts/scopify-architect/dist/public`** (Vite React + Clerk) | SPA `index.html`; routes in `src/App.tsx`. **Not** `sites/architect/app.jsx` (410). |
| `/architect/assets/*` | React build chunks (`index-*.js`, CSS) | Stale bundle = old dark-glass UI even when source on `main` is v3. |
| `/architect/qpo-detail.html`, `revisions.html`, `audit-*.html`, etc. | **`lib/scopify-runtime/sites/architect/`** static HTML | Legacy Babel/workflow pages; `?v3fixture=1` where implemented. |
| `/architect/app.jsx` | **410 Gone** | Retired legacy auth client. |
| `/architect/brand/v3/*` | Static under sites/architect (if present) | Reference CSS; React shell uses `src/index.css` + Clerk `appearance`. |

Wiring: `lib/scopify-runtime/index.cjs` → `createArchitectApp()` mounts React `dist/public` for auth routes, then `staticWithHostRewrite(root)` for HTML tools.

## Homeowner (`/`)

| URL pattern | Served by |
|-------------|-----------|
| `/`, `/:market` (21 slugs) | `lib/scopify-runtime/sites/homeowner/index.html` + in-page calc |
| `/qpo.html`, `/myscopify`, legal, etc. | `sites/homeowner/*.html` |
| `/brand/v3/*` | `sites/homeowner/brand/v3/` |

## Backend (`/backend/*`)

API/status under `sites/backend/` + Netlify function shims.

## QA implications

- **Auth shell QA** must target the **React artifact build**, not `scopify-auth-shell.css` on homeowner/static alone.
- **`scopify-os.html` design** maps to future/dashboard work; live `/architect/` is Clerk landing until CRM gate opens.
- Fixture JSON for architect HTML tools: files live at `/architect/fixtures/*.json`; several pages still `fetch('/fixtures/...')` (404 at site root on preview).