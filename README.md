# Trailback

Record a trip through several stops (A → B → C → D), then get guided back the exact way you came (D → C → B → A).

Trailback is a mobile web app (a Progressive Web App) with a full-screen map, turn-by-turn guidance and light and dark themes. It runs in the phone's browser, can be added to the home screen like a normal app, and needs no app store.

## What it does

| | |
|---|---|
| **Record** | Tracks your path with GPS while you walk, ride or drive (pick one, or leave it on *Auto*). Your starting point becomes stop **A**. Tap **Mark stop** at each place you visit (B, C, D, …) and give it a name. |
| **Save** | Finish the trip and name it. Trips are kept on the phone, with room for hundreds of them. |
| **Snap to roads** | After saving, the trip is matched to real streets and footpaths, so the way back follows the roads rather than GPS drift. |
| **Offline maps** | Save the map along a trip so the way back works with no signal. |
| **Notes & photos** | Give each stop a note and a photo so you recognise it on the way back. If you pause for 3 minutes, the app offers to mark the spot as a stop. |
| **In your pocket** | Vibrates before and at each turn (left = 2 pulses, right = 3), so you needn't look at the screen. |
| **Take me back** | Reverses the saved path and guides you along it: a direction arrow, warnings before each turn with street names ("Turn left onto Moi Avenue in 80 m", earlier when driving), the next stop, distance remaining and spoken prompts. If you leave the path it tells you which side it is on ("The path is on your right") and draws a dashed line back to it. |
| **Compass mode** | The map turns so the way you're facing or going is up. Tap the needle button again for north up. |
| **Appearance** | Light, dark, or match the phone's setting. |
| **Edit** | Trim the start or end of a trip, remove GPS spikes, drop stops. |
| **Share** | Send a trip as a link (WhatsApp, SMS…). Whoever opens it can add the trip and **follow it from the start**. You can also follow your own trips forward, and open GPX files from other apps. |
| **Demo** | Replays a sample walk through Nairobi CBD, then simulates the way back, so the app can be shown without travelling. |
| **Backup** | Export one trip as GPX (opens in Google Earth, Strava, OsmAnd…) or all trips as a backup file; restore on another phone. |

## Install on Android

Open the **Releases** page of the GitHub repository on your phone, download `trailback.apk` from **Trailback for Android (latest)**, and open it. The Android app keeps recording with the screen locked. Details: [docs/04-testing-on-your-phone.md](docs/04-testing-on-your-phone.md).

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
- **MapLibre GL JS** with **OpenFreeMap** vector maps (free, no API key, offline downloads allowed)
- **OSRM** map matching (FOSSGIS community server) for snap-to-roads
- **Capacitor** for the Android app, with background GPS
- **Node's built-in test runner** for unit tests (no test framework needed)
- **GitHub Actions** checks every change, publishes the web app to **GitHub Pages** and builds the Android APK

The reasons for each choice are recorded in [docs/decisions](docs/decisions).

## Project layout

```
src/
  domain/      Pure logic, no browser or React: geometry, recording, the way back, guidance, voice prompts.
               Fully unit-tested. This is the heart of the app.
  services/    Adapters to the outside world: GPS (browser, Android background, simulated), storage, map cache and
               offline download, road matching, wake lock, speech, downloads.
  hooks/       Connect services to the domain logic and expose it to React.
  components/  Reusable UI pieces: map (mapEngine.ts wraps MapLibre), dialog, GPS badge, icons, stat tile.
  screens/     The three screens: Home, Recording, Way back.
  App.tsx      Screen flow and wiring.
public/        App icon, install manifest, offline service worker.
docs/          Product brief, architecture, decisions, development log, phone testing, roadmap.
ci/            GitHub Actions workflows: web deploy and Android APK (installed into .github/workflows).
assets/        Android app icon sources.
android-signing/  Signing key for test builds (see ADR 0009 before distributing widely).
capacitor.config.ts  Android app settings.
scripts/       Publish to GitHub (Windows and macOS/Linux); configure-android.mjs for the APK build.
```

## Documentation

1. [Product brief](docs/01-product-brief.md): the problem, who it's for, scope
2. [Architecture](docs/02-architecture.md): how the parts fit, and how the way back is computed
3. [Development log](docs/03-development-log.md): every step taken to build it
4. [Testing on your phone](docs/04-testing-on-your-phone.md): publish, open, field-test checklist
5. [Roadmap](docs/05-roadmap.md): known limits and what comes next
6. [Decision records](docs/decisions): why each technical choice was made

## Known limitations

- **In the browser, keep the screen on.** Browsers stop giving location to web pages when the phone locks. The Android app does not have this limit.
- **Trips live on one phone.** Use *Backup / restore* to move them.
- **It follows your recorded path.** It does not know about one-way streets; when driving, use judgement where the road rules differ in the opposite direction.

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors · Maps: [OpenFreeMap](https://openfreemap.org), © OpenMapTiles · Road matching: [OSRM (FOSSGIS)](https://routing.openstreetmap.de/about.html).

## Fonts

Anton and Fira Sans are bundled in `src/assets/fonts` under the SIL Open Font License 1.1 (licence texts alongside).
