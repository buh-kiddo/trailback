# 0013. Share trips as self-contained links

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Users want to send a trip to someone else, who then follows the same path, for example directions to a home or a meeting point that maps can't give. Trailback has no server or accounts, and adding them for this would bring hosting costs, privacy obligations and sign-up friction.

## Decision

- **The link carries the trip.** A trip is packed into the fragment of a link: `https://buh-kiddo.github.io/trailback/#trip=z<data>`. Browsers never send the part after `#` to the server, so nothing is uploaded; the link is the trip.
- **Packing:**
  - The path the trip follows (snapped when available) is simplified with Douglas–Peucker at 2 m. That keeps bends and drops points on straight stretches.
  - It is then encoded as a polyline at 1e-5° (about 1 m). Stops, notes and travel mode go alongside as JSON.
  - The JSON is deflate-compressed (`CompressionStream`) and written as URL-safe base64.
  - If the link exceeds 6,000 characters, it is rebuilt with a coarser tolerance (4, 8, 15, 30 m).
  - Measured: about 300 characters for a 3 km walk, about 2,800 for a 40 km winding drive.
- **Not included:** photos (too large; they stay on the sender's phone), GPS timings and raw points.
- **Receiving:**
  - The app reads `#trip=`, offers to add the trip, then removes the fragment from the address bar so a reload doesn't offer it again.
  - Links are untrusted input. Coordinates are validated and texts and counts are capped (`tripFromPath`). Names are only ever shown as text, never as HTML.
- **Following forward:** shared trips are followed from their first stop, by building the same guidance on the reversed trip.
- **Sending:**
  - In the Android app: the `@capacitor/share` plugin's share sheet.
  - In browsers: the Web Share API.
  - Otherwise: the clipboard, then a dialog showing the link to copy.
- **Android app receiving:** links open in the browser version. *Paste a shared link* adds a trip inside the app.

## Consequences

- Sharing works with no server, no account and no cost, offline-first, in any messaging app.
- Whoever has the link can see the path and stop names, which may include a home. The share dialog says so before sending.
- Links can't be revoked or updated; sharing again makes a new link.
- Opening links directly in the Android app (Android App Links) would need a verified domain. That is on the roadmap.
