# StreetCode NYC · 2.5

**New York, in motion.** StreetCode NYC brings subway, Long Island Rail Road and Metro-North departures into one regional rail table: an original 3D city, detailed train studies and practical station information for everyday riders.

Team Project 13 for the NYU LeetCode BootCamp.

**Public app:** [streetcodenyc.angelovasquez.net](https://streetcodenyc.angelovasquez.net) · **Maintained fork:** [AngelV-26/streetcode-nyc](https://github.com/AngelV-26/streetcode-nyc) · **Original group repository:** [AMV9978/streetcode-nyc](https://github.com/AMV9978/streetcode-nyc)

**Version 2.5 prepares background alerts for saved subway commutes, including iPhone and iPad setup. Release verification and production rollout are pending.** The existing Hostinger app builds `AngelV-26/streetcode-nyc` → `main`; it keeps the same public address and regional interface. The [GitHub–Hostinger synchronization record](docs/GITHUB_HOSTINGER_SYNC.md) records the previously verified 2.4 deployment. Its test counts and the [2.4 audit](docs/AUDIT_2_4.md) describe that historical release, not proof of this release’s deployment or device delivery.

![StreetCode NYC 2.4 — original Metro-North model and official departure predictions](docs/images/2.4/live-train.jpg)

## What is new

Version 2.5 adds Hostinger-compatible MySQL/MariaDB storage alongside PostgreSQL, a private once-per-minute notification worker, and clearer installation, permission and recovery guidance. Riders explicitly opt in on each device. Alerts are based on relevant official MTA service advisories; they do not predict incidents. The worker continues checking saved commute windows when the page is closed. Configuration, a running scheduler and real-device delivery must be verified before announcing notifications as operational. See [notification setup](docs/COMMUTES_SETUP.md).

The retained 2.4 live-train experience connects reported railroad locations to a useful rider view: choose a live train, inspect its original 3D model, see its next predicted stops, and open a stop’s departure board. A matching station departure can lead to that train when MTA supplies a fresh location. Train details retain the service date and start time, so repeated trip IDs cannot silently join the wrong journey. Slow requests now have bounded cancellation and recovery. The NYC mark, readable station boards and existing subway planner remain part of the experience.

The homepage is now a regional experience. Switch between the subway, LIRR and Metro-North, search a station, save regular stops on this device, copy a station link and check official departure predictions. The illustrated city and train models can be inspected independently of the departure board, so a device that cannot display 3D can still show station information.

| Feature | What it does |
| --- | --- |
| Regional departure boards | Separate subway, LIRR and Metro-North boards with source timestamps and clear unavailable-data states |
| Illustrated rail table | An original 3D interpretation of central NYC with geographic station coordinates, material surfaces and orbit/zoom controls |
| Train studies | Original subway and commuter-rail models for inspection; visual interpretations rather than exact engineering replicas |
| Live train explorer | Select a reported LIRR or Metro-North train; see up to four upcoming stops in the interface, predicted times and supplied track information |
| Reported railroad positions | Recent official vehicle coordinates where available; old positions are omitted, and movement between reports is not fabricated |
| Your stops | Locally saved regional station shortcuts, with no account required |
| Full subway companion | The existing interactive map, route planner, favorites, arrivals, service alerts and elevator information at `/subway` |
| My commutes | Saved subway journeys, estimated alternate-route savings and opt-in official MTA alerts at `/commutes`; each device has its own setup |
| Algorithms | Educational subway graph-search comparisons at `/algorithms` |

## What is live — and what is illustrated

**Live:** departures come from official MTA GTFS-Realtime feeds. The regional page refreshes about every 30 seconds while visible. Railroad coordinates are reported positions, not proof of continuous GPS coverage: a train may have predictions but no recent location. Stale data is not presented as a fresh countdown. Upcoming-stop forecasts are the provider’s arrival/departure predictions, not a promise of an exact arrival time. No predicted GPS movement is generated between reports.

**Illustrated:** the city is a stylized central-NYC model, not a complete street map or a surveyed building database. A model may be linked to a selected live trip, but it does not identify that train’s exact equipment or car configuration. Reported coordinates come from the feed; the model is a visual representation. Subway stop predictions do not establish exact underground positions, so the subway board does not invent GPS markers.

The station catalog covers each supported network beyond the city-model bounds. A station outside the model can still be searched and its departures checked.

**Routing remains subway-only.** This release does not compute a combined subway–LIRR–Metro-North itinerary, compare railroad fares, or claim a best route across all three networks. Metro-North coverage follows its MTA feed; Port Jervis and Pascack Valley schedules are supplied through NJ TRANSIT and are not included.

## Existing subway and commute features

The full subway experience is preserved at `/subway`. Its journey planner uses current predictions to compare estimated arrival times and transfers, with a step-free option and relevant advisories. The educational graph algorithms remain available separately. Saved station keys and saved-commute keys are retained, so existing browser preferences are not deliberately reset by this update.

At `/commutes`, riders can save regular subway journeys, choose days and departure times, and compare their usual lines with fresh alternatives. Estimated savings are conditional on the available predictions; a service alert does not predict an exact future delay duration.

Saved commutes and in-app checks work without an account or database. **Background push uses MySQL/MariaDB or PostgreSQL, VAPID keys, an automatic one-minute scheduler and explicit device permission.** The Hostinger setup uses an app-specific local MySQL database and its private environment configuration. Keep existing secrets and VAPID keys when redeploying; a source commit alone does not configure the database or scheduler. Subway commutes are supported; LIRR, Metro-North and bus commute notifications are not included.

On **iPhone and iPad with iOS/iPadOS 16.4 or later**, open the HTTPS site in Safari, choose **Share → Add to Home Screen**, then open the new StreetCode icon. In **My commutes**, save the trip, tap **Turn on notifications**, allow permission and choose **Send a test**. Safari and the installed app may have separate saved data; set up the commute inside the installed app. Repeat on each device. There is no login or cross-device synchronization. The operating system controls delivery, so an accepted push request is not proof the device displayed it.

The scheduled worker checks only selected commute days, from 15 minutes before to 30 minutes after departure in New York time. Official advisories are matched to the trip; alternate savings compare predictions for **leaving now**. They are not a promise to avoid a delay. [COMMUTES_SETUP.md](docs/COMMUTES_SETUP.md) covers setup, verification, privacy, limits and recovery.

For the next visual phase, see the [StreetCode Live Map roadmap](docs/LIVE_MAP_ROADMAP.md): geographic NYC streets, train-following, clear reported-versus-estimated position labels and a future Bus Time pilot. Those are proposed milestones, not features added by version 2.5.

## Run locally

Use Node.js 24.x, or Node.js 22.x at version 22.13 or later. The package requires Node below 25.

Extract this release into a working directory, then run:

```sh
npm ci
npm run dev
```

Open the development URL printed by Next.js, normally `http://localhost:3000`.

To run the production build locally:

```sh
npm run build
npm start
```

No paid map service or map API key is required for the original scene. MTA feed reads do not require an API key. The optional notification configuration is documented in `.env.example`; never commit a file containing real secrets.

## Test and maintain

```sh
npm test
npm run build
```

With the application running locally:

```sh
npm run test:smoke
npm run test:live
node scripts/regional-smoke.mjs http://localhost:3000 --require-live
```

The existing smoke scripts cover the subway app; the regional smoke script checks the additional contracts. Live checks require outbound access to MTA. A successful local build does not verify Hostinger's network access or future service availability. Final 2.5 release validation is pending and belongs in the release documentation; historical validation files retain their original dates. The MySQL integration test requires `STREETCODE_MYSQL_TEST_URL` pointing to a dedicated database whose name contains `test` or `stage`; it must not use the production database. Browser emulation does not certify physical iPhone/iPad push delivery.

The static rail catalog can be rebuilt from official MTA GTFS archives:

```sh
python3 scripts/build-rail-data.py
```

Review and commit the generated catalog and trip metadata when MTA changes its timetable. Static data is descriptive; it is not used to fabricate live departures. The existing weekly GitHub workflow refreshes **subway** reference data by opening a pull request; it does not automatically refresh railroad data or merge changes.

## Main APIs

| Endpoint | Purpose |
| --- | --- |
| `GET /api/region-subway?station=L03&direction=N` | Normalized subway board with independent freshness checks for all relevant feed groups |
| `GET /api/rail?system=lirr&station=ID` | LIRR departures and recent reported vehicle positions |
| `GET /api/rail?system=mnr&station=ID` | Metro-North departures and recent reported vehicle positions |
| `GET /api/arrivals?feed=l&stop=L03` | Existing subway feed API; `format=protobuf` returns the raw feed |
| `GET /api/alerts?format=json&routes=L,4` | Subway alerts; protobuf normalization is also supported |
| `GET /api/journey?from=&to=&readyIn=3` | Subway trip options and relevant advisories |
| `GET /api/elevators?station=L03` | Station elevator information |
| `GET /api/graph` | Live subway graph for the educational views |
| `GET /api/reliability` | In-memory countdown comparison summary |
| `POST /api/commutes/check` | Saved subway trip checks and alternate-route comparisons |
| `GET /api/commutes/config` | Notification setup readiness and scheduler heartbeat |
| `GET/POST/DELETE /api/commutes/device` | Device-owned notification settings |
| `POST /api/commutes/test` | Explicit notification test for the subscribed device |
| `POST /api/internal/monitor` | Protected scheduler endpoint |

Rail station IDs are listed in `public/rail-data.json` and are scoped to their railroad. They must not be mixed with subway IDs or another railroad's IDs. Fresh feed results can legitimately contain no predictions. Cached failures and old predictions are identified explicitly rather than treated as an all-clear.

## Project organization

| Path | Responsibility |
| --- | --- |
| `app/components/regional/` | Regional interface, styles and 3D scene integration |
| `lib/scene/` | Original city geometry and train models |
| `lib/rail/` | Railroad catalog, GTFS-Realtime decoder and shared feed service |
| `lib/regional-subway.js` | Normalized subway-board filtering and freshness rules |
| `app/subway/page.tsx` | Preserved full subway companion |
| `app/components/JourneyPlanner.tsx` | Subway station selection, map and journey presentation |
| `lib/transit/` | Subway decoding, routing, alerts, elevator and reliability logic |
| `app/commutes/` and `lib/commutes/` | Saved journeys, relevant alerts, comparisons and optional push delivery |
| `public/rail-data.json` | Generated railroad station and display-geometry catalog |
| `scripts/` | Data generation, smoke checks and notification maintenance |
| `tests/` | Feed, routing, freshness, failure and notification tests |
| `docs/` | Deployment instructions, decisions and dated validation records |

## GitHub and Hostinger

Development continues in [AngelV-26/streetcode-nyc](https://github.com/AngelV-26/streetcode-nyc), a fork of the original group repository. Keep changes on a review branch, run the tests and production build, then merge the reviewed changes into `main`. Hostinger is connected to this fork, so pushes to its configured `main` branch trigger a build. A commit or upload alone does not prove that deployment succeeded.

The migration restored the complete 2.4 source, verified it on the existing staging site and then deployed the same source tree to the existing public app. Follow [GITHUB_HOSTINGER_SYNC.md](docs/GITHUB_HOSTINGER_SYNC.md) for the recorded builds and verification receipts. The [ZIP update guide](docs/UPDATE_2_4.md) remains useful for file placement and manual recovery; check its dated context before using older repository settings.

| Hostinger setting | Value |
| --- | --- |
| Repository | `AngelV-26/streetcode-nyc` |
| Framework preset | Next.js |
| Production branch | `main` |
| Node.js | `24.x` |
| Root directory | `./` |
| Package manager | `npm` |
| Install command, if requested | `npm ci` |
| Build command | `npm run build` |
| Start command, if requested | `npm start` |
| Output directory | `.next` |

The Node process uses the port provided by the host; do not hardcode a production port. Keep existing `APP_ORIGIN`, database, VAPID and scheduler settings when configured. No DNS change is needed to update the existing Hostinger application.

After deployment, verify the exact GitHub commit in Hostinger's completed build, that the live `/release.json` says `2.5.0`, all three system boards, feed timestamps, `/subway`, `/commutes` and the scene on a real phone/iPad. Also verify notification configuration, a recent scheduler heartbeat and a real test notification on each target device. A green heartbeat confirms completed background checks, not guaranteed notification delivery. Keep a tested source version available for recovery. GitHub stores the source; Hostinger's Node service runs the application. Do not upload dependencies, build output, private environment files or backup ZIPs to the repository.

## Source provenance and deployment status

The historical 2.4 release started from the recovered, verified saved **StreetCode_NYC_2.3_Audited.zip** (SHA-256 `90235bc9d61f302e7eea73c3874324adbc7b03604f99d308cc24ac407edf7f7a`). That release traces back through 2.2 to GitHub commit `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`.

The personal fork initially pointed to the same group commit. Its 2.4 synchronization uses the saved **StreetCode_NYC_2.4_Source.zip** (SHA-256 `3596408a54b3ed39598c1986f0661db09013df3e3cce1fdafb625f2b63fbb795`). All 103 files in the original production-source record matched when recovered. The migration preserves the application code, group attribution and repository history; documentation records the new source ownership and deployment lifecycle. `UPDATE_FILES.md` compares the release with the saved 2.3 archive, not with every possible remote branch.

Hostinger completed the original source-archive deployment `01a2ceef-9982-7195-90b1-34d8ac73d0f8`. The public release marker, live feeds, headers, routing and pages were verified afterward. The application's source checksums are retained in `docs/verification/2.4-production-source.json`, with the original deployment record in `docs/verification/2.4-deployment.json`. Screenshots, reports and handoff documentation were finalized after that deployment. Read [the synchronization record](docs/GITHUB_HOSTINGER_SYNC.md) for subsequent GitHub and Hostinger verification rather than treating this historical archive receipt as the latest build.

## Sources and limitations

- [MTA developer resources](https://www.mta.info/developers) and [realtime feed portal](https://api.mta.info/)
- [LIRR realtime feed](https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/lirr%2Fgtfs-lirr)
- [Metro-North realtime feed](https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/mnr%2Fgtfs-mnr)
- [LIRR static GTFS](https://rrgtfsfeeds.s3.amazonaws.com/gtfslirr.zip) and [Metro-North static GTFS](https://rrgtfsfeeds.s3.amazonaws.com/gtfsmnr.zip)
- [GTFS-Realtime reference](https://gtfs.org/documentation/realtime/reference/)

Predictions can change. Missing predictions do not prove that service has stopped. Subway accessibility is an approximation based on available elevator data, not a guarantee of a complete step-free path. Service advisories are shown but are not automatically converted into closed tracks. In-memory caches and reliability records reset when the process restarts; they are not shared across multiple server instances.

The visual concept takes inspiration from the usefulness of interactive train-following maps, including Subwaze. The scene and train models are original work; this release does not redistribute Subwaze source code or assets.

## Team

| Name |
| --- |
| Mannah Mohamed |
| Angelo Vasquez |
| Rea Ara |
| Colin Stephenson |
| Zhining Yu |

StreetCode NYC is an independent student group project. It is not affiliated with or endorsed by the Metropolitan Transportation Authority. For official service information, visit [mta.info](https://www.mta.info).
