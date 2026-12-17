# 0004. Leaflet with OpenStreetMap tiles

- **Status:** Superseded by [0007](0007-vector-maps-with-offline-download.md) in v0.3
- **Date:** 2026-12-16

## Context

The app needs a map that shows the track, stops and the user's position, and works on low-end phones. No budget, account or API key should be needed to test.

## Decision

Use **Leaflet 1.9** with standard **OpenStreetMap** tiles. Leaflet is wrapped in one React component (`MapView`) that creates the map once and updates layers from props.

## Consequences

- Free and keyless, small (about 40 KB), and very mature on mobile.
- OpenStreetMap coverage of Kenyan towns and paths is good, and often better than commercial maps for footpaths.
- The public OSM tile servers have a fair-use policy that suits testing and light use. For a public launch, switch the tile URL to a provider with a plan (MapTiler, Stadia, Thunderforest), a one-line change in `MapView.tsx`.
- Map markers are drawn as HTML (`divIcon`), so no image assets are needed.

## Amendment (v0.2): CARTO basemap style

For a cleaner, modern look the tiles now come from **CARTO basemaps** (*Voyager* by day, *Dark Matter* at night, switched automatically with the phone's light/dark setting). They are drawn from the same OpenStreetMap data and need no key. CARTO's free basemaps are intended for low-volume and non-commercial use; before a public launch, take a CARTO plan or switch provider. The URLs are two constants at the top of `MapView.tsx`.

## Amendment (v0.2.1): back to OpenStreetMap tiles, styled in CSS

On the first phone test the CARTO tiles showed "API key required": CARTO's basemaps now need a key. The app is back on the keyless **OpenStreetMap standard tiles**. For the modern look, CSS filters on `.leaflet-tile-pane` soften the colours by day and invert them at night for a dark map. Only the tiles are filtered, so routes and pins keep their true colours. A keyed provider can still be added later if a custom style is wanted.
