# 0016. Visual design: wayfinding signage

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The first design was clean but generic: blue gradients, glowing buttons, Inter from Google Fonts, rounded cards everywhere. A review found:
- the font failed offline, when the app matters most;
- some text and fills were below accessible contrast;
- the trip menu was 11 plain buttons, with "Close" styled as the main action;
- the "Saved" message covered dialogs;
- dates were in US format.

The owner asked for a more modern, striking look.

## Decision

Design from what Trailback is for: reading an instruction at a glance, outdoors, in Nairobi sunlight, often at a junction. Borrow from road and trail signage, and spend the boldness in one place.

- **The instruction sign** is the loud element:
  - a signal-yellow plate (`--sign` `#ffc93c`) with ink type (`#17202a`, 10.7:1) and an inset keyline, like a road sign;
  - red when off route, green on arrival.
- **Everything else is quiet:**
  - flat colour, no gradients or glows;
  - one shadow level for floating things;
  - corner radius by importance (panels 26 px, controls 12–18 px, pills only for chips and tags).
- **Colour has one meaning each:**
  - red `#d63027` is recording;
  - jacaranda violet `#6a4bf5` is the way back (after Nairobi's jacaranda trees);
  - green `#188544` is where you're heading;
  - yellow is "do this now".

  Fills carry white text at 4.5:1 or better. Coloured text uses `--record-text` and `--route-text`, tuned per theme.
- **Paper and ink:** a cool grey-green ground `#f3f4f0` (light) or `#121a22` (dark), instead of pure white or a warm cream.
- **Type:**
  - Anton (condensed, sign-like) only for distances, big numbers and the wordmark.
  - Fira Sans for everything else: designed for small screens, from a wayfinding lineage, with tabular figures.
  - Both are **bundled** (WOFF, subset to Latin, about 125 KB together), so they work offline.
- **Menus** group actions by purpose, separated by space rather than labels, with an icon per action. Closing is a quiet text button.

## Consequences

- The app has its own identity, and its most important element is also its most legible.
- Adding a colour means giving it a meaning; components keep using the tokens in `styles.css`.
- Anton is used only at large sizes; Fira Sans covers all small text.
- The app icon is redrawn to match (a yellow trail sign). The Android launcher icon is still Capacitor's default, so a matching Android icon is a later task.
