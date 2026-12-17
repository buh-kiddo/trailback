# 4. Testing on your phone

Phones only share GPS with web pages served over **https**. The simplest way to get an https link is GitHub Pages, which this project is set up for: every push to `main` is checked and published automatically.

## Option A — GitHub Pages (recommended)

### One-time publish (Windows)

You need:

- **Git**: <https://git-scm.com/download/win>
- **GitHub CLI**: <https://cli.github.com> (or `winget install GitHub.cli`)
- a GitHub account
- *(optional)* **Node.js 22**: <https://nodejs.org>, so the exact package versions get pinned

Then double-click **`scripts\publish-to-github.cmd`** in the project folder, or run it from PowerShell in the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\publish-to-github.ps1
```

The script signs you in to GitHub (a browser window opens the first time), creates a public repository called `trailback`, switches on GitHub Pages and pushes the code. It ends by printing two links:

- **Build progress**: `https://github.com/<you>/trailback/actions`. Wait for the green tick (about 2 minutes).
- **App link**: `https://<you>.github.io/trailback/`. Open this on your phone.

### Updating later

```powershell
git add -A
git commit -m "describe the change"
git push
```

GitHub runs the type check, the tests and the build. If they pass, the new version goes live at the same link within a couple of minutes.

### Doing it by hand instead of the script

1. Create an empty **public** repository on github.com named `trailback`.
2. Repository → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. In the project folder:
   ```bash
   mkdir -p .github/workflows && cp ci/deploy.yml .github/workflows/
   git init -b main && git add -A && git commit -m "Initial version"
   git remote add origin https://github.com/<you>/trailback.git
   git push -u origin main
   ```

## The Android app (records with the screen locked)

Every push to `main` also builds the Android app. When the **Android app** run on the Actions page is green (about 6–8 minutes):

1. On your Android phone, open `https://github.com/<you>/trailback/releases` and tap **Trailback for Android (latest)** → `trailback.apk`.
2. Open the downloaded file. Android asks to allow installing from your browser or Files app: allow it, then **Install**.
3. Open Trailback and tap **Start recording**. Allow **Location** ("while using the app", **Precise** on) and **Notifications**.
4. Lock the phone and walk. A "Trailback is recording your route" notification stays while it records.

Newer builds install over the old one and keep your trips. If Android says the app "conflicts with an existing package", uninstall the old one first (that happens only with builds made before v0.3).

Battery savers can still stop background apps on some phones (Tecno, Infinix, Xiaomi, Samsung, …). If recording stops while locked, open **Settings → Apps → Trailback → Battery** and choose **Unrestricted** / **No restrictions**.

## Option B — your computer on the same Wi-Fi (developers)

`npm run dev` prints a Network address such as `http://192.168.1.20:5173`. The app opens on a phone at that address, but **GPS will be blocked** because it is not https. Demo mode works, so this is useful for checking layout and flows quickly. For real GPS on a development build, use a tunnel that provides https (for example `cloudflared tunnel --url http://localhost:5173`).

## On the phone

1. Open the app link in **Chrome** (Android) or **Safari** (iPhone).
2. Add it to the home screen: Chrome menu → **Add to Home screen / Install app**; Safari Share → **Add to Home Screen**. It then opens full-screen like an app.
3. The first time you tap **Start recording**, allow location access. Choose **precise** location if asked.

## Field-test checklist

Do a first run on foot somewhere familiar, then by car or motorbike.

| # | Check | Pass? |
|---|---|---|
| 1 | Demo: record a walk, then *Take me back → Simulate*. Guidance runs to "You're back at A". | |
| 2 | Start recording. The GPS badge turns green or amber within about 30 s outdoors. | |
| 3 | The red line follows you; distance and time increase. | |
| 4 | Mark at least three stops with names; each shows on the map. | |
| 5 | Close the browser mid-trip, reopen: "Unfinished recording found" is offered. | |
| 6 | Finish and name the trip; it appears under *Saved trips*. | |
| 7 | *Take me back → Start*. The route is blue, from your last stop to A. | |
| 8 | Turn prompts arrive before the turns, on the correct side. | |
| 9 | Step 50 m off the path: the red off-route warning appears and the arrow points back to the line. | |
| 10 | Rejoin the path: the warning clears. | |
| 11 | Stops are announced as you pass them. | |
| 12 | Arrival at A is announced. | |
| 13 | Export GPX opens in Google Earth or another GPS app. | |
| 14 | *Backup → Save backup*, then restore on another phone. | |
| 15 | After saving a trip with internet, the card shows **On roads**, and the line follows the streets. | |
| 16 | Trip menu → **Save map for offline use**; the card shows **Offline map**. Turn on aeroplane mode: the map along the route still shows. | |
| 17 | Android app: start recording, lock the phone for 10 minutes while walking; the track has no gap. | |
| 18 | On the way back with the phone in a pocket: a light buzz before each turn, then 2 pulses at a left turn and 3 at a right turn. | |
| 19 | Drag the bottom panel down: the map shows more and the key line stays visible; tap the handle to bring it back. | |
| 20 | While recording, stand in one place for 3 minutes: the phone buzzes and offers to mark a stop. | |
| 21 | Mark a stop with a note and a photo from the camera. On the way back, the card for that stop shows both. | |
| 22 | Trip menu → *Stops, notes & photos*: add a note to an older stop; it shows on the way back. | |
| 23 | After updating from v0.6: all your old trips are still listed. | |
| 24 | On the way back, walk 50 m away from the path: the banner turns red and says which side the path is on; a dashed line points to it; the voice says it once. | |
| 25 | Tap the compass button (needle) while walking or recording: the map turns so the way you face is up, and the needle shows north. Tap again: north up. | |
| 26 | Compass mode in a car or on a bike: the map follows the road direction, not the way the phone is held. | |
| 27 | Trip menu → *Share trip* → *Send link*: the share sheet opens (Android app with `@capacitor/share`), or the link is copied. Send it to yourself on WhatsApp. | |
| 28 | Open that link on another phone: it offers to add the trip; the card says *Shared with you* and has *Follow trip*. | |
| 29 | *Follow trip* → *Simulate*: guidance runs from A to the last stop; the last stop's pin is green; arrival says *Arrived at…*. | |
| 30 | In the Android app: *Backup & import* → *Paste a shared link*, paste the WhatsApp message: the trip is offered. | |
| 31 | *Backup & import* → *Restore or open GPX*: pick a .gpx from another app; it appears as a trip to follow. | |
| 32 | Record a walk on named streets, save it (with signal), take it back: turns say "onto <street>" and the banner shows "Continue on <street>". | |
| 33 | An older snapped trip: trip menu shows *Snap again to add street names*; after it, names appear. | |
| 34 | Trip menu → *Edit*: drag *Cut from the start*; the cut part turns grey on the map. Untick a stop, save: stops are re-lettered. | |
| 35 | While recording, pick *Drive*: the saved trip's menu says *Driving*, and on the way back the first turn warning comes about 400 m before. | |
| 36 | *Appearance* → *Light* with the phone in dark mode: screens and map turn light, and stay light after closing the app. *Match phone* follows the phone again. | |
| 37 | Record a drive **in the Android app** on a road with a central divider, with the screen off. No gaps; after saving, the trip shows *Way back by road*. | |
| 38 | *Take me back* on that drive: the route runs on the other carriageway, with the correct exits and ramps, and turns are legal. | |
| 39 | Trip menu → *Way back: retrace my exact line instead*: the route goes back to your recorded line. | |
| 40 | On the website, record, lock the screen for a minute, unlock: *Recording paused while the screen was off* appears. After saving, the gap is filled by road. | |
| 41 | After any recording or way back, the trip menu has **Export field-test log**; on the phone it opens the share sheet (or downloads). | |
| 42 | Drive or ride a way back and leave it on purpose (take a wrong turn). Within about 10 s: *Finding a new route…*, then "New route." and directions back onto the way. | |
| 43 | A drive whose way back has a shorter alternative: **Take me back** asks *Which way back?* with both on the map; the choice is used for directions. | |
| 44 | With GPS dropping out (an underpass), the *Can't find you yet* help appears at most once per recording or way back. | |
| 45 | On the way back, under the distance: *Arrive about 19:42*; the time is sensible for how you travelled out. | |
| 46 | With poor GPS (indoors, under trees): *Weak GPS (±… m)* under the sign while guiding, and *Weak GPS ±… m* on the chip while recording. It goes away outside. | |
| 47 | **Android app** (after installing the speech plugin): directions are spoken. | |
| 48 | **iPhone website**, first recording: the *Keep Trailback on screen* tip appears once. | |

Record problems with the phone model, browser and what happened. The thresholds that control behaviour are listed under "Tuning values" in [02-architecture.md](02-architecture.md).

## Known phone behaviour

- **Vibration** works on Android (browser and app). iPhones do not let web pages vibrate.

- **Screen lock pauses GPS for web apps.** Keep the screen on. The app asks the phone to keep it awake (Chrome on Android; Safari 16.4 and later).
- **iPhone voice**: Safari only speaks after a tap on the page; the *Start* tap normally counts.
- **First fix indoors** can take a minute or fail. Start outdoors.
