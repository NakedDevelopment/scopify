# Scopify v3 screen mapping (confirmed against repo)

| Design prototype | Starter file(s) | Notes |
|---|---|---|
| `Scopify Landing.html` | `lib/scopify-runtime/sites/homeowner/index.html` + `market-copy.js` | Market routes reuse `index.html` |
| Calculator steps 1–12 | `index.html` (in-page steps) | Structure unchanged; v3 CSS via `brand/v3/*` |
| `qpo.html` | `qpo.html`, `send.html`, `success.html`, `nj-success.html` | Shared QPO flow |
| `myscopify.html` | `myscopify.html`, `myscopify-shell.js`, `contract.html`, `consult-wrapup.html` | Sign-in gate unchanged |
| `scopify-os.html` | `architect/app.jsx`, `qpo-detail.html`, `audit-editor.html` | Legacy Babel dashboard + detail pages |
| Architect auth | `artifacts/scopify-architect/src/` | Clerk behavior unchanged |
| `qpo-email.html` | `backend` + `architect` `notification-helpers.js` / templates | Inline HTML email chrome only |
| `scopify-brand-id.html` | Reference in `docs/scopify3-design/design/` | Not served in production |