# Trailback

Record a trip through several stops (A → B → C → D), then get guided back the exact way you came (D → C → B → A).

Trailback is a mobile web app (a Progressive Web App) with a full-screen map, turn-by-turn guidance and light and dark themes. It runs in the phone's browser, can be added to the home screen like a normal app, and needs no app store.

## What it does

| | |
|---|---|
| **Record** | Tracks your path with GPS while you walk, ride or drive. Your starting point becomes stop **A**. Tap **Mark stop** at each place you visit (B, C, D, …) and give it a name. |
| **Save** | Finish the trip and name it. Trips are kept on the phone. |
| **Take me back** | Reverses the saved path and guides you along it: a direction arrow, warnings before each turn ("Turn left in 80 m"), the next stop, distance remaining, spoken prompts, and a warning if you leave the path. |
| **Demo** | Replays a sample walk through Nairobi CBD, then simulates the way back, so the app can be shown without travelling. |
| **Backup** | Export one trip as GPX (opens in Google Earth, Strava, OsmAnd…) or all trips as a backup file; restore on another phone. |

## Quick start (developers)

Requires [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm install
npm run dev        # local dev server, also reachable from your phone on the same Wi-Fi
npm test           # unit tests
npm run check      # type-check + tests + production build (what CI runs)
```

GPS on a phone only works over **https**. To test on a phone, use the GitHub Pages link: see [docs/04-testing-on-your-phone.md](docs/04-testing-on-your-phone.md).

## Tech stack

- **TypeScript** with strict settings
- **React 18** for the interface, **Vite** for building
- **Leaflet** with **CARTO** basemaps on **OpenStreetMap** data (free, no API key)
- **Node's built-in test runner** for unit tests (no test framework needed)
- **GitHub Actions** checks every change and publishes to **GitHub Pages**

The reasons for each choice are recorded in [docs/decisions](docs/decisions).

## Project layout

```
src/
  domain/      Pure logic, no browser or React: geometry, recording, the way back, guidance, voice prompts.
               Fully unit-tested. This is the heart of the app.
  services/    Adapters to the outside world: GPS (real and simulated), storage, wake lock, speech, downloads.
  hooks/       Connect services to the domain logic and expose it to React.
  components/  Reusable UI pieces: map, dialog, GPS badge, stat tile.
  screens/     The three screens: Home, Recording, Way back.
  App.tsx      Screen flow and wiring.
public/        App icon, install manifest, offline service worker.
docs/          Product brief, architecture, decisions, development log, phone testing, roadmap.
ci/            GitHub Actions workflow (installed into .github/workflows by the publish script).
scripts/       One-step publish to GitHub (Windows and macOS/Linux).
```

## Documentation

1. [Product brief](docs/01-product-brief.md): the problem, who it's for, scope
2. [Architecture](docs/02-architecture.md): how the parts fit, and how the way back is computed
3. [Development log](docs/03-development-log.md): every step taken to build it
4. [Testing on your phone](docs/04-testing-on-your-phone.md): publish, open, field-test checklist
5. [Roadmap](docs/05-roadmap.md): known limits and what comes next
6. [Decision records](docs/decisions): why each technical choice was made

## Known limitations (v0.1)

- **Keep the screen on.** Browsers stop giving location to web pages when the phone locks. The app holds a screen wake lock where supported. A native build (see roadmap) removes this limit.
- **Trips live on one phone.** Use *Backup / restore* to move them.
- **It follows your recorded path.** It does not know about one-way streets; when driving, use judgement where the road rules differ in the opposite direction.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors · Basemap © [CARTO](https://carto.com/attributions).
