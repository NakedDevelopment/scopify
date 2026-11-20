# Architect portal screen map (cursor/architect-portal-design-9e5e)

Design reference: `/cursor/stores/bot/scopify-starter-design-1120/3-architect-design-target.png` (layout source of truth).

**Not** layout source: `source/scopify3-design/` (legacy) — colors/fonts only if needed. Prototype v2 export under `source/prototype-v2/architect-portal/` is reference for tokens, not page structure.

## Screen inventory

| # | Design screen | Target implementation | Source / API | ETA |
|---|---------------|----------------------|--------------|-----|
| 1 | Sign-in | `src/App.tsx` → `SignInPage` (Clerk) | Clerk + `VITE_CLERK_*` | T+15m |
| 2 | Sign-up | `SignUpPage` | Clerk | T+15m |
| 3 | Post sign-in / portal | `UserPortalPage` → `ScopifyOsApp` | `/api/auth/session`, `get-qpos` | T+30m |
| 4 | Overview | `ScopifyOsApp` `OverviewView` | `get-qpos` / `?v3fixture=1` | T+45m |
| 5 | QPO inbox | `InboxView` | `get-qpos` | T+45m |
| 6 | Consultations board | `ConsultView` | `get-qpos` + `stages.ts` | T+60m |
| 7 | Clients | `ClientsView` | `get-qpos` | T+60m |
| 8 | My Practice | `PracticeView` (tabs) | `billing` + `update-profile` (read via fixture/live) | T+90m |
| 9 | Archive | `ArchiveView` | `get-qpos` | T+60m |
| 10 | Homeowner / QPO detail | `QpoDetailView` + route `/user-portal/deal/:dealId` | `get-qpo-detail`, `update-qpo` | T+75m |
| 11 | Audit editor | Legacy `lib/.../audit-editor.html` | existing static (linked from clients) | T+120m (parity pass) |
| 12 | Revisions | Legacy `revisions.html` | existing static | T+120m |
| 13 | Landing (signed out) | `Home` in `App.tsx` | static | T+30m |

## Legacy runtime (reference only; production serves React SPA per `LIVE-ROUTING.md`)

| File | Role |
|------|------|
| `lib/scopify-runtime/sites/architect/app.jsx` | Full legacy OS (410 on `/app.jsx`) |
| `qpo-detail.html` | Old detail layout |
| `index.html` | Redirect to React build |

## QA artifacts

Playwright: `scripts/qa-architect-design-screenshots.mjs` → `/opt/cursor/artifacts/architect-design/` (`*-1440.png`, `*-390.png`).

## QA artifacts (this PR)

Screenshots: `/opt/cursor/artifacts/architect-design/*-{1440,390}.png`  
Design reference copy: `/opt/cursor/artifacts/architect-design/design-target-3-architect-design-target.png`

## Match status (v3fixture=1, PORT=3000, BASE_PATH=/)

| Screen | Matched |
|--------|---------|
| Overview | Partial — layout/stats aligned; cycle dates optional |
| QPO inbox | Yes |
| Consultations board | Yes |
| Clients | Yes |
| My Practice (tabs) | Partial — read-focused; save wires to existing APIs next |
| Archive | Yes |
| Homeowner detail (James Okafor) | Yes — primary QA vs `3-architect-design-target.png` |
| Sign-in / Sign-up (Clerk) | Partial — v3 chrome; Clerk host unchanged |
| Landing (signed out) | Partial — functional; marketing refresh not in scope |
| Legacy audit-editor / revisions | Unchanged HTML routes |