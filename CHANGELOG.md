# Changelog

## 2.4.1 — 2027-01-02

- Deployed the reviewed update to the existing public domain at 19:11:37 UTC (2:11:37 PM Eastern), after preserving the previous source and a full Hostinger backup.
- Production verification passed 20 site/API checks, 10 regional hosted checks and 2 isolated expiry/failure tests; desktop browser interactions were checked after deployment. See [the production record and rollback guide](docs/PRODUCTION_2_4_1.md).
- Added a compact, independently refreshed subway train layer inside the existing NYC map.
- Estimated movement follows mapped track paths only when fresh stop predictions bound a segment. Recent station reports remain station anchors, not invented GPS.
- Added a line filter, zoom/north/NYC controls, train next-stop details, motion pause, and a smaller responsive layout.
- Expanded geographic route coverage and reused train geometry; detailed selected models appear only at close zoom.
- Refined the compact city to shallow building relief, readable station labels and circular subway markers; improved keyboard focus, loading messages and map recovery controls.
- Kept saved-commute push work separate in its existing branch. No notification service, credentials or production schedule changed.
- See [scope and validation](docs/COMPACT_LIVE_MAP.md). Physical iPhone/iPad performance remains an explicit manual validation item.

## 2.4.0 — 2026-12-31

### Live train explorer

- Linked fresh reported LIRR and Metro-North train positions to the matching live trip's next stops, arrival/departure predictions, and available track information.
- Added a selectable live-train list, train details, station links, and a connection between station departures and the corresponding reported train where available.
- Expanded the original 3D experience with selectable railroad train models and clearer map labels. Models illustrate the network's equipment; they do not certify the physical train type.
- Preserved service date and start time when matching trains. Ambiguous matches, canceled trips, expired locations and unavailable stop predictions do not become invented live data.
- Improved request cancellation and timeout handling so navigation, slow responses and unavailable services cannot leave requests running indefinitely.

- Added instanced fleet rendering, idle-frame suspension and an adaptive pixel/shadow budget for sustained slow render calls.
- Preserved paused updates during manual refresh; added validated response boundaries and a friendly application recovery screen.

### Release evidence and limits

- 155 automated tests passed. Final output is recorded in `docs/verification/2.4-final-tests.txt`.
- Direct route checks verified fresh official subway, LIRR and Metro-North responses, invalid-input handling, and safe expiry/failure behavior during development.
- Hostinger production deployment completed; 20 public checks passed after the upstream Metro-North feed recovered. Three browser visual-review rounds covered desktop, phone and iPad-sized layouts. Physical iPhone/iPad Safari and hardware FPS were not tested.
- Upcoming times are MTA predictions. Train positions are reported observations; this release does not invent movement between reports or underground subway GPS.
- Background notifications are not configured by this source update. They require the existing PostgreSQL/VAPID/scheduler setup and the rider's permission.
- See [the 2.4 update guide](docs/UPDATE_2_4.md) for installation, verification and rollback.

## 2.3.0 — 2026-12-22

### Fixed and polished

- Fixed a queued subway-map pointer update reading a cleared gesture after pointer release, a path that could blank the page.
- Preserved paused departure boards on current-station reselection, keyboard focus after selection, and chosen alternate routes after refreshed ordering.
- Made regional refreshes single-flight, with visibility and connection recovery, and guarded malformed API responses.
- Fixed railroad trip/date cancellation matching, partial stop updates, realtime-route destination matching and synchronous transport cache failures.
- Kept local saved commutes usable when optional notification setup fails; preserved valid entries when one local entry is corrupt.
- Added a clear NYC identity to the app mark, favicon and installed-app icons; improved narrow navigation, touch targets and station-search keyboard behavior.
- Reduced 3D idle rendering and scene-object churn, batched city routes and water geometry, limited pixel buffers, and added robust touch/cancel handling and 3D-only recovery.

### Validation and rollout

- 124 automated tests passed; five scene/model geometry checks passed; npm audit reported no vulnerabilities.
- Reviewed desktop, phone and iPad-size layouts through three screenshot/critique/fix rounds.
- Production-build and deployment details are recorded in [AUDIT_2_3.md](docs/AUDIT_2_3.md).
- This package is not a physical-device certification or an uptime/performance guarantee. It has not been pushed or deployed.

## 2.2.0 — 2026-12-22

### Added

- Regional homepage with subway, LIRR and Metro-North departure boards, station search, saved stops and shareable station links.
- Original illustrated 3D NYC rail table and separate subway/commuter-rail train studies, with orbit controls, responsive camera framing and renderer fallback.
- LIRR and Metro-North GTFS-Realtime integration, generated railroad station metadata and recent reported vehicle coordinates.
- `/api/rail` and `/api/region-subway`, with freshness rules, partial/unavailable states and normalized departure information.
- Regional smoke checks, decoder comparisons and release documentation.

### Changed

- Preserved the full subway companion at `/subway`, including its map, journey planner, station favorites, alerts and elevator information.
- Retained saved subway commutes and optional notification setup at `/commutes`.
- Revised desktop, phone and tablet layouts through three screenshot-driven review cycles; improved departure readability, touch targets and model annotations.
- Displayed public railroad train numbers where available and separated reported positions from illustrated models.

### Fixed

- Client/server railroad freshness mismatch and missing partial-feed warnings.
- Scene instance-mesh disposal and redraw behavior after background/viewport changes or keyboard interaction.
- Cramped system tabs, narrow tablet map layout, overlapping scene captions and railroad-icon contrast.

### Validation and rollout

- Final automated suite: 94/94 passed; TypeScript and production build passed.
- Direct route-handler smoke checks: 11/11 against real feeds, distinct from public HTTP transport testing.
- Compared 4,977 stop updates and 92 vehicle coordinates with an independent decoder for the inspected sample.
- See [regional validation](docs/REGIONAL_VALIDATION.md) and [visual review](docs/VISUAL_REVIEW.md) for evidence and limits.
- Not yet pushed or deployed by this build process. No physical iOS/Safari test or formal performance/uptime benchmark was completed.

Transitive semver dependency updated to clear the observed moderate advisory; the final npm audit reported no vulnerabilities.

## 2.0.0 — November 2026

The full audit is in [docs/AUDIT-2026-11.md](docs/AUDIT-2026-11.md).

### Added
- `/algorithms`: BFS, Dijkstra, A* and fewest-changes compared on a live graph of the whole subway, with an animated replay.
- RAPTOR trip planner with Pareto options (fastest vs fewer changes) and search statistics.
- Step-free trip option and per-station elevator status from MTA's elevator feeds.
- Countdown-accuracy tracking (`/api/reliability`).
- Reason codes and a typical-time estimate when no live trip is found.
- Destination labels on arrivals and direction buttons.
- New endpoints `/api/graph`, `/api/elevators` and `/api/reliability`; `stop`, `routes` and `format=protobuf` filters.
- Security headers, rate limiting, web manifest, icons, Open Graph image, robots.txt and a sitemap.
- GitHub Actions: CI, and a weekly map-data refresh pull request.
- 23 new tests (53 total).

### Fixed
- Trains dwelling at the platform were dropped.
- Irrelevant advisories appeared on trips and stations.
- Express route IDs (`7X`) did not match alerts for the base line.
- Expired static data had no warning, and the import script failed on station changes.
- The lab feed inspector was blocked by CORS.
- A dependency had a critical security advisory (Next.js 16.3.4 → 16.4.6).

### Changed
- The planner searches whole station complexes; the platform picker was removed.
- The arrivals board downloads only the selected station (~2 KB instead of up to hundreds of KB).
