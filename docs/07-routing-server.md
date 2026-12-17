# Running your own routing server

Trailback uses an OSRM routing server for three jobs:
- snapping trips to roads (`match`);
- filling GPS gaps and planning the way back by road (`route`);
- re-routing a driver or rider who left the route (`route`).

By default it uses the free FOSSGIS community server at
`routing.openstreetmap.de`. That's fine for testing, but the server is shared,
asks for at most one request a second, and makes no promises about staying up.
Before Trailback has real users, it needs its own server or a paid service.

## What to run

[OSRM](https://github.com/Project-OSRM/osrm-backend) with Kenya's map data from
Geofabrik, one instance per travel mode:

| Mode | OSRM profile | Folder |
|---|---|---|
| Walk | foot | `foot/` |
| Ride | bicycle | `bike/` |
| Drive | car | `car/` |

For the car profile, on any machine with Docker (the commands are OSRM's own):

```sh
mkdir car && cd car
wget https://download.geofabrik.de/africa/kenya-latest.osm.pbf
docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-extract -p /opt/car.lua /data/kenya-latest.osm.pbf
docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-partition /data/kenya-latest.osrm
docker run -t -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend osrm-customize /data/kenya-latest.osrm
docker run -d --restart unless-stopped -p 5002:5000 -v "${PWD}:/data" ghcr.io/project-osrm/osrm-backend \
  osrm-routed --algorithm mld --max-matching-size 100 /data/kenya-latest.osrm
```

Do the same for `foot/` with `/opt/foot.lua` on port 5000, and for `bike/`
with `/opt/bicycle.lua` on port 5001. For Kenya, preparing the data takes
minutes and a few GB of memory. Serving needs well under 1 GB per profile.
A small cloud server (2 CPUs, 4 GB) is enough to start.

Refresh the map data every few weeks (download again and re-run the steps) to
pick up new roads, such as new expressway ramps.

## HTTPS and the paths Trailback expects

The website is served over https, so the routing server must be too. Put a
web server in front that adds HTTPS and maps one path per profile, for example
with [Caddy](https://caddyserver.com) (`Caddyfile`):

```
osrm.example.com {
  handle_path /foot/* { reverse_proxy localhost:5000 }
  handle_path /bike/* { reverse_proxy localhost:5001 }
  handle_path /car/*  { reverse_proxy localhost:5002 }
}
```

Check it works: `https://osrm.example.com/car/route/v1/driving/36.82,-1.29;36.89,-1.32`
should return `"code":"Ok"`.

## Pointing Trailback at it

In the GitHub repository, open Settings → Secrets and variables → Actions →
**Variables** and add:

| Variable | Value |
|---|---|
| `ROUTING_URL` | `https://osrm.example.com/{profile}` (`{profile}` becomes foot, bike or car) |
| `ROUTING_NAME` | e.g. `Trailback routing` (shown in the trip credits) |
| `ROUTING_GAP_MS` | `0` (your own server needs no pause between requests) |

The website, Android and iPhone builds read these variables (`ci/*.yml`;
copy them to `.github/workflows/` again after this change). Without the
variables, builds keep using the community server. For a local build, put the
same names with a `VITE_` prefix in a `.env.local` file.

## Alternatives

Paid services that speak the same OSRM API, or close to it, avoid running a
server yourself. Look for "OSRM API compatible" map-matching and routing
providers. Check that they offer the `match` service: not all do.
