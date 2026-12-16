# 0001. Installable web app with React, TypeScript and Vite

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

The app had to be testable on a phone the same day, by anyone with a link, without app-store review. It needs GPS, a map, local storage and speech. A native build should stay possible later for background tracking.

Options considered:

| Option | Same-day phone test | Background GPS | Notes |
|---|---|---|---|
| **Web app (PWA)** | Yes, any phone via an https link | No, screen must stay on | One codebase; installable to the home screen |
| React Native / Expo | Needs Expo Go plus a dev server on the same network, or a store build | Yes, with a development build | Testing through a shared link is not possible |
| Flutter / Kotlin / Swift | Needs device builds and installs | Yes | Slowest to first test; separate stack per platform for native |

## Decision

Build a **Progressive Web App** in **TypeScript** (strict mode) with **React 18**, built by **Vite**.

- TypeScript: the routing maths and data model benefit from types; mistakes surface at build time.
- React: the most widely known UI library, so anyone picking up the project can work on it.
- Vite: fast builds, simple configuration, first-class TypeScript support.

## Consequences

- Anyone can test from a link; updates go live on push.
- Recording stops when the screen locks. Mitigated with a screen wake lock and an on-screen note. The planned fix is wrapping the same code with Capacitor ([roadmap](../05-roadmap.md)), which is why GPS sits behind an interface ([0002](0002-pure-domain-and-ports.md)).
