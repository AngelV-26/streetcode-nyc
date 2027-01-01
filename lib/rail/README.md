# Regional rail data

`GET /api/rail?system=lirr|mnr&station=<agency-stop-id>` returns a departure board and fresh, **reported** train coordinates. Omitting `station` returns the upcoming departures across that railroad. IDs are scoped to their railroad: `lirr:1` and `mnr:1` are different stations.

Useful defaults:

- LIRR Penn Station: `system=lirr&station=237`
- Metro-North Grand Central: `system=mnr&station=1`

The response uses Unix seconds for `sourceTimestamp`, departure `time`, and vehicle `timestamp`; `fetchedAt` is Unix milliseconds. `status` is `live`, `stale`, or `unavailable`. Clients should refresh every 30 seconds while visible. The server coalesces concurrent requests and caches each feed for 25 seconds.

## Truthfulness and limits

- Vehicle points are accepted only when the feed and the individual position timestamp are at most 120 seconds old (30 seconds of future clock skew tolerated). Older coordinates are omitted, even when the overall feed is fresh.
- An outdated feed or failed refresh returns empty live lists with an explanation. A transport failure is retried after a short backoff, including when a fetch adapter throws synchronously. Static data is never relabeled as live data.
- GTFS `TripUpdate.timestamp` measures the last observed vehicle progress; it can be old for future scheduled trips. It is not treated as a vehicle-position timestamp. The feed timestamp controls departure publication freshness, while `VehiclePosition.timestamp` controls coordinate freshness.
- GTFS-Realtime does not guarantee a location for every train. Metro-North often includes vehicle records without coordinates. Those records are not drawn on the map.
- The 3D vehicle is an illustrative model. Coordinates describe reported locations, not a guarantee of exact car placement or consist/model identity.
- Canceled trips, deleted entities, skipped stops, and `NO_DATA` predictions are excluded. Cancellation and vehicle joins retain service date and start time so repeated trip IDs do not cross service instances.
- Known timetable termini are excluded from departure boards, even when the provider supplies both arrival and departure times there. Partial updates keep their intermediate boarding stops. If no trustworthy timetable terminus can be resolved, the last supplied stop is conservatively treated as arrival-only. `NO_DATA` endpoint records are retained for this decision but never shown as boardable predictions.
- `trainNumber` is the public train number where it can be resolved. `tripId` is an internal feed identifier and should not be presented as the passenger-facing train number.
- `mode: "replacement-bus"` identifies a timetable headsign explicitly marked `(Bus)`; do not label these services as trains.
- The API offers the next two hours of absolute departure/arrival predictions. Delay-only updates without an absolute timestamp are not invented into departures.
- Track assignments and `trainStatus` are provider-supplied and may change. A numeric delay and the provider's status string can disagree; do not promise a train is on time merely because one field says so.
- This addition provides railroad boards and positions. It does not claim end-to-end routing between subway, LIRR, and Metro-North.
- Port Jervis and Pascack Valley schedules are supplied by NJ TRANSIT and are outside this feed's coverage.

## Static catalogue

`public/rail-data.json` contains official station coordinates, branch colors, and simplified GTFS display shapes. `lib/rail/trip-data.json` is the server-side trip description lookup. These are descriptive data, not an offline timetable or a realtime fallback.

Refresh with:

```sh
python3 scripts/build-rail-data.py
```

The script downloads both official static archives with verified TLS. For repeatable builds from saved archives:

```sh
python3 scripts/build-rail-data.py --archives /path/containing/lirr.zip/and/mnr.zip
```

## Sources

- MTA developer resources: https://www.mta.info/developers
- LIRR static GTFS: https://rrgtfsfeeds.s3.amazonaws.com/gtfslirr.zip
- Metro-North static GTFS: https://rrgtfsfeeds.s3.amazonaws.com/gtfsmnr.zip
- LIRR realtime: https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/lirr%2Fgtfs-lirr
- Metro-North realtime: https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/mnr%2Fgtfs-mnr
- Railroad extension schema: https://raw.githubusercontent.com/OneBusAway/onebusaway-gtfs-realtime-api/master/src/main/proto/com/google/transit/realtime/gtfs-realtime-MTARR.proto
- GTFS-Realtime schema: https://github.com/google/transit/blob/master/gtfs-realtime/proto/gtfs-realtime.proto

The parser intentionally accepts Metro-North's observed legacy version string `1` as well as `1.0` and `2.0`. Unknown fields are skipped; differential feeds are rejected rather than incorrectly merged.

## Endpoint verification

Run against a reachable local or deployed server:

```sh
node scripts/regional-smoke.mjs http://127.0.0.1:4173 --require-live
```

When a managed browser preview has a separate loopback network, run the actual route handlers directly instead:

```sh
node scripts/regional-smoke.mjs --direct --require-live
```

Direct mode uses native Node TypeScript stripping on the source GET handlers, resolves their original relative imports, and adds Node's required JSON import attributes. It verifies endpoint status codes, all three network response contracts, station validation, and expiry/failure behavior using recorded official payloads. It does **not** verify HTTP transport, deployment routing, or browser behavior; those require the preview/browser and production smoke checks.
