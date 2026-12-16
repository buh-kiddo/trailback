# 1. Product brief

## Problem

A person travels from point A through several places (B, C, D) by car, motorbike, bicycle or on foot. When they are done, they want to return **the same way they came**, not the route a map app would choose. Common reasons:

- They are in an unfamiliar area and only trust the road they have already seen.
- The usual map route is unsafe, closed, unpaved or unsuitable for their vehicle.
- They walked through places (markets, estates, paths, campuses) that map apps do not route through.
- They want to pass the same stops again on the way back.

## Users

- Drivers, riders and walkers in unfamiliar places
- Field workers who visit several sites in a day (surveyors, sales reps, delivery, site engineers)
- Hikers and visitors on paths not well covered by maps

## User stories (v0.1)

| # | As a… | I want to… | So that… |
|---|---|---|---|
| 1 | traveller | start recording with one tap | I don't have to plan before leaving |
| 2 | traveller | mark and name each place I stop | I can recognise them on the way back |
| 3 | traveller | see my path drawn as I go | I know it is recording |
| 4 | traveller | finish and save the trip with a name | I can find it later |
| 5 | traveller | be guided back along the same path, in reverse | I return exactly the way I came |
| 6 | traveller | hear turn prompts | I can keep my eyes on the road |
| 7 | traveller | be warned when I leave the path, and shown how to rejoin it | I don't get lost |
| 8 | traveller | not lose a trip if the app closes | a long recording isn't wasted |
| 9 | presenter | demo the app without travelling | I can show it to others anywhere |
| 10 | user | back up and move my trips | changing phones doesn't lose them |

## In scope for v0.1

- Recording, stops, saving, listing, renaming, deleting trips
- Reverse guidance with arrow, turns, stops, remaining distance, off-route warning, arrival
- Voice prompts (on/off)
- Demo mode for recording and for the way back
- GPX export, JSON backup and restore
- Installable on the home screen; opens offline; map tiles already seen stay cached

## Out of scope for v0.1 (see roadmap)

- Recording with the screen locked (needs a native app)
- Accounts, cloud sync and sharing trips with others
- Re-routing on roads when far off the path
- Downloading map areas in advance for offline use

## How success is measured

- A field test of a real trip with at least three stops: the way back reaches A without the user needing another map app.
- Off-route warnings appear within about 10 seconds of leaving the path, and clear once back on it.
- No trip lost when the app is closed mid-recording.
