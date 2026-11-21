# Architect portal screen map (cursor/architect-portal-design-9e5e)

Design reference: `source/prototype-v2/Scopify Prototype v2.html` — markup, CSS, and copy for Scopify OS (`.demo` toolbar omitted in production).

PNG `3-architect-design-target.png` and `source/scopify3-design/` are legacy hints only. Do **not** use `source/prototype-v2/architect-portal/` (Pipeline board) as OS layout.

## Screen inventory

| # | Design screen | Target implementation | Source / API | ETA |
|---|---------------|----------------------|--------------|-----|
| 1 | Sign-in (`os-signin`) | `App.tsx` → `AuthFrame` + Clerk `SignIn` | Clerk + v2 split hero | shipped |
| 2 | Sign-up | `SignUpPage` | Clerk | T+15m |
| 3 | Post sign-in / portal | `UserPortalPage` → `ScopifyOsApp` | `/api/auth/session`, `get-qpos` | T+30m |
| 4 | Overview | `ScopifyOsApp` `OverviewView` | `get-qpos` / `?v3fixture=1` | T+45m |
| 5 | QPO inbox | `InboxView` | `get-qpos` | T+45m |
| 6 | Consultations board | `ConsultView` | `get-qpos` + `stages.ts` | T+60m |
| 7 | Clients | `ClientsView` | `get-qpos` | T+60m |
| 8 | My Practice | `PracticeView` (tabs) | `billing` + `update-profile` (read via fixture/live) | T+90m |
| 9 | Archive | `ArchiveView` | `get-qpos` | T+60m |
| 10 | Lead detail (`os-lead:L*`) | `QpoDetailView` + `/user-portal/deal/:dealId` | `get-qpo-detail`, `update-qpo`; fixture L2–L8 | shipped |
| 10b | Consultation room (`os-room`) | `ConsultationRoomView` + `/user-portal/room/:dealId` | UI shell; fixture L4 | shipped |
| 10c | Add card (`os:addcard`) | `AddCardModal` | Stripe/billing TBD | shell shipped |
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