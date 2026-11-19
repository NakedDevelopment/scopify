# Scopify product design (Scopify3)

These are the front-end designs for the whole product, built against the Scopify3 scope (Mike's 5 October bundle). They go in a new `design/` folder at the root of the Scopify3 repo.

**These are the visual source of truth.** The live screens (including `calculator-site/index.html`) should be rebuilt to look exactly like them, then wired to the existing Netlify functions and HubSpot. The backend doesn't change.

For the calculator, start with `docs/CALCULATOR-UI-SPEC.md` and the 12 screenshots in `docs/calculator-screens/`. The full prompt is in `docs/Scopify3 Build Brief.html`.

## What's in it

| File | Screen |
|---|---|
| `index.html` | **Start here.** Review hub linking every screen |
| `Scopify Landing.html` | Market landing page (11 markets; preview picker in the top bar) |
| `lead-magnet.html` + `lead-magnet/` | Cost calculator: home → goals → rooms → whole house → contact → "Show me the number" (10s calculating animation) → results |
| `qpo.html` | Project outline: cost range, cost of delay, top 3 architects, send, booking + $199 hold, reschedule, "Not right now" |
| `myscopify.html` | Homeowner account: email + last-4 sign-in, myProjects / myProperties / myProfile, draft contract comments, sign, video room |
| `scopify-os.html` | Architect side: Overview, QPO inbox, 7-stage consultations board, lead detail, Clients, My Practice, Archive |
| `qpo-email.html` | "Your outline is ready" email |
| `scopify-brand-id.html` | Brand identity: colors, type, logo rules, downloads |
| `scopify-app.css` / `scopify-app.js` | Shared brand tokens, components, icons, helpers |
| `assets/logos/`, `logo-export/` | Logo SVGs and PNGs (new one-line house mark) |
| `docs/` | Build brief (with copy-ready prompt) and scope-change impact report |

## Add it to the repo

From the root of your Scopify3 clone:

```bash
cp -R ~/Downloads/scopify3-design/design ./
git checkout -b design/scopify3-product
git add design
git commit -m "Add Scopify3 product design prototypes (landing, calculator, QPO, myScopify, Scopify OS, email, brand)"
git push -u origin design/scopify3-product
```

Then open a pull request on GitHub, or merge into `main`.

**In Replit:** upload the `design` folder at the repo root from the Files panel, then commit and push from the Git panel.

## Viewing

Open `design/index.html` in a browser, or serve the folder with `npx serve design`. The pages load React, Babel and the EB Garamond font from CDNs, so they need an internet connection.

**Deploys:** keep `design/` out of the production build. If Netlify publishes from the repo root, add it to the publish ignore list or set the publish directory to `calculator-site/`.

## Before it's real

Everything runs on sample data. These all need to come from the backend before launch:
- Room prices and sizes
- Architects and portfolio photos
- Booking availability
- Scopify OS numbers and billing statements
- Contract wording

The email logo also has to be hosted at a full web address.
