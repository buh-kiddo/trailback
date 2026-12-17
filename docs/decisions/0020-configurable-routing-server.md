# 0020. The routing server is a build setting

- **Status:** Accepted (amends [0008](0008-snap-to-roads-with-osrm.md))
- **Date:** 2026-12-17

## Context

Matching, the way back by road and re-routing all use the FOSSGIS community OSRM server. It is free and good for testing, but:
- it is shared;
- it asks for one request a second;
- it can change or go down without notice.

A public release needs its own server or a paid service, without code changes.

## Decision

- One module, `services/matching/routingServer.ts`, builds every OSRM URL from a template with `{profile}` (foot, bike, car):
  - the default is `https://routing.openstreetmap.de/routed-{profile}`;
  - the build variables `VITE_ROUTING_URL`, `VITE_ROUTING_NAME` and `VITE_ROUTING_GAP_MS` override the address, the credit name and the pause between requests.
- The website, Android and iPhone workflows pass the repository variables `ROUTING_URL`, `ROUTING_NAME` and `ROUTING_GAP_MS` through. Without them, nothing changes.
- [docs/07-routing-server.md](../07-routing-server.md) explains how to run OSRM with Kenya's map data behind HTTPS.

## Consequences

- Moving to an own server is a configuration change and a rebuild.
- The server must speak the OSRM HTTP API, including `match`. Not all hosted routing services offer it.
