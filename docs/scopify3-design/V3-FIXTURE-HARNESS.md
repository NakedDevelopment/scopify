# V3 screenshot harness (local only)

Use `?v3fixture=1` on pages that require auth or live CRM data. Fixtures live under `lib/scopify-runtime/sites/architect/fixtures/`.

| Screen | URL (local static server) |
|--------|---------------------------|
| Calculator steps | `/?v3fixture=1&calcStep=1` … `calcStep=7` (1=welcome … 7=review), `submitting=1` |
| Homeowner QPO | `/qpo.html?v3fixture=1`, `/send.html?v3fixture=1` |
| Architect OS dashboard | `/architect/user-portal?v3fixture=1` (static fixture payload; no Clerk) |
| Architect QPO detail | `/qpo-detail.html?v3fixture=1` |
| Revisions | `/revisions.html?v3fixture=1&dealId=fixture` |
| Cost audit editor | `/audit-editor.html?v3fixture=1&dealId=fixture` |
| Cost audit print | `/audit-print.html?v3fixture=1` |

No production publish; query params are ignored unless you run the static site locally.