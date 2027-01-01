# StreetCode NYC 2.4 — release verification

Review date: December 31, 2026 (America/New_York).

## What changed

- Selected LIRR and Metro-North trains now show their upcoming official stop predictions, track information when supplied, and a linked illustrative 3D train model.
- Departures link to a reported vehicle only when the trip and service-instance identifiers match unambiguously.
- The fleet is drawn with shared instanced geometry. Idle views stop rendering; map countdowns no longer rebuild unchanged map geometry. Sustained slow render calls reduce pixel ratio and shadow resolution once; initial shader warmup and isolated stalls do not trigger that change.
- A local illustrated-building cutaway keeps followed trains visible at their reported map coordinates.
- Station searches, live boards and saved-commute responses are validated before rendering. Bounded requests and recovery screens keep failed requests recoverable.
- Manual refresh preserves the rider's paused-update setting.
- NYC branding, phone controls, narrow-screen spacing and the departure-column layout were refined.

## Checks completed

- Production build and TypeScript: passed.
- Automated unit/property/regression tests: 155 passed; see `verification/2.4-final-tests.txt`.
- HTTP live smoke: 42 checks passed, including eight subway arrival feeds, JSON and protobuf alerts, routing, elevator data, validation and security headers.
- Regional live checks: 11 passed against actual subway, LIRR and Metro-North responses, including recorded-payload expiry and upstream-failure behavior.
- Geometry checks: city, platform and all three train studies passed; route-gap and exact building-cutaway restoration checks passed.
- Dependency audit: zero reported vulnerabilities in the installed dependency graph at review time.
- Post-deployment public checks: 20 passed, including the 2.4 release marker, all eight subway feeds, both alert formats, routing, LIRR and Metro-North boards, headers, and absence of the preview harness/deployment archive from public paths.
- Hosted browser checks: city and train views, station search and selection, saving/unsaving a station, keyboard map controls, map clicks, manual refresh while paused, a live Union Square–Atlantic Avenue trip and its saved-commute handoff.
- Responsive checks: desktop, 820px iPad portrait, 1180px iPad landscape, 390px phone and 320px narrow layout. No horizontal overflow observed in checked views.

## Visual reviews

1. Reviewed city materials, train models and live train detail at desktop, phone and iPad widths. Fixed a departure column stretching into unused space beside a long train timeline.
2. Reviewed the compact phone controls and route-planning flow. Saved-commute forms and the smallest viewport remained readable. Verified that map interaction did not replace the app with a blank page.
3. Reviewed the final hosted build after adding conservative adaptive rendering. Verified the reported-train cutaway, LIRR next-stop details, phone train view, Metro-North model and iPad landscape layout. The checked phone and iPad layouts had no horizontal overflow; no application exception or white-screen failure was observed. The adaptive rendering code has 18 scene tests, but browser automation is not a physical-device performance benchmark.

Transient cloud-browser command timeouts occurred during scene changes. Subsequent pointer and keyboard actions succeeded, and no application exception was recorded. Browser-extension metadata errors are unrelated to the site's code. These observations do not establish an FPS measurement on a real device.

## Boundaries

This is a tested release, not a guarantee that every possible device or upstream failure is bug-free. Physical iPhone/iPad Safari and hardware frame-rate measurements were not available in this review.

MTA forecasts can change. Old or invalid reports are hidden rather than displayed as fresh. Subway arrival feeds do not provide exact underground GPS positions for this view. Railroad model equipment is illustrative. The city model covers central NYC; departure boards cover all cataloged regional stations. A full subway–railroad door-to-door planner is not included.

Background push alerts still require database, VAPID keys and a running monitor. The Hostinger configuration inspected during this review did not contain those environment variables. Background notification delivery is therefore not configured or certified by this release. Saved commutes and manual live comparisons remain usable independently of that setup.

## Release source

Working copy recovered from `StreetCode_NYC_2.3_Audited.zip`, then reviewed and changed for 2.4. GitHub `main` was observed at `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`; write access through the connector was rejected with HTTP 403. Hostinger source-archive deployment **01a2ceef-9982-7195-90b1-34d8ac73d0f8** completed successfully on December 31, 2026 (Eastern time). The public site serves **2.4.0**. Application source checksums match `verification/2.4-production-source.json`; final screenshots and documentation were added afterward. Production framing protections remain enabled, and the preview harness and uploaded source archive return 404.

GitHub and Hostinger can temporarily contain different versions after an archive deployment. Do not trigger a GitHub redeployment of the old `main` over a new archive release. Synchronize the complete 2.4 source, review and merge it, then verify the intended source before using GitHub auto-deployment again. No baseline files were removed relative to the saved 2.3 archive; unmatched remote files must be reviewed rather than deleted automatically.

## Observed upstream interruption

The first production check found Metro-North data over four minutes old. The app hid its predictions and positions and kept the station selected. A subsequent direct MTA fetch and public API check returned fresh data; the browser resumed predictions automatically. The final production run passed all 20 checks, including Metro-North. Both initial and final logs are retained. No freshness threshold was loosened to make a check pass.

## Evidence images

![Public train model and departures](images/2.4/live-train.jpg)

![Public central-NYC model](images/2.4/city-map.jpg)
