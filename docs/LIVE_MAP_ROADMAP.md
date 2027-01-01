# StreetCode NYC: Live Map roadmap

Research date: **January 1, 2027** · America/New_York

This document separates the deployed 2.4 foundation from proposed work. It is a design and engineering plan, not a claim that the features below are already implemented or tested. Notification configuration and its current verification results belong in the notification setup and release records.

## Recommended direction

Build **StreetCode Live Map**: a useful geographic NYC map with a train-following mode, address search and clear next-stop information. Keep the illustrated rail table as a separate showcase view. This gives riders real street context while preserving the project's distinctive 3D work.

[Subwaze](https://subwaze.io/) describes an experience where users can follow a train or search an address for a subway journey. Those interaction ideas are a reference for this plan. StreetCode should use its own design, code, models and data processing; this research did not inspect or obtain Subwaze's source code or assets. [1]

The memorable moment: a rider chooses **Follow this train**, the camera moves down toward a recognizable NYC corridor, and the selected train remains in view beside a readable **Next stop / Expected arrival** panel. The location's source stays visible: **Reported location** or **Estimated position**. Camera movement should be deliberate, cancellable and compatible with reduced-motion preferences.

## Current foundation versus proposed features

| Area | Current 2.4 foundation | Proposed next work |
| --- | --- | --- |
| City view | Original stylized central-NYC model with geographically placed stations | Geographic street map with neighborhoods, entrances, landmarks and optional 3D buildings |
| Rail data | Subway, LIRR and Metro-North departure boards | Shared map selection and station drawer across networks |
| Train explorer | Reported railroad positions, next-stop predictions and illustrated train models | Follow-camera mode and route progress with explicit position provenance |
| Subway routing | Existing subway planner and alternate comparisons | Address-to-station access and comparison of several nearby stations |
| Saved commutes | Saved subway journeys and notification implementation requiring server configuration | Clear installation, opt-in, health and delivery feedback; verify configuration separately |
| Buses | No live bus integration | A small Bus Time route pilot before broader coverage |
| Cross-network trips | No combined subway–railroad itinerary | A separate routing project after data and transfer coverage are established |

Current implementation observations are based on the 2.4 source, including `app/components/regional/RailScene.tsx`, `lib/scene/`, `lib/rail/` and the project README. A search-engine copy of the public site was older than the deployed regional interface and was not used as evidence of current behavior.

## A modern NYC visual direction

Use charcoal station-sign surfaces, warm off-white text, restrained metallic details and route-specific color. The line color should communicate the selected service; it should not become a rainbow background or replace readable text. Use the [MTA's published line-color reference](https://www.mta.info/document/168976) as the color source. The reference also warns against white text on yellow. [2]

Retain StreetCode's original **NYC** wordmark and independent-project attribution. MTA's developer page distinguishes its free data feeds from its logos, maps and symbols, for which it describes a licensing process. Confirm the applicable permissions before introducing official branded artwork; this roadmap is not a rights clearance. [3]

On a phone, prioritize one primary map, a compact search field and a bottom sheet for the selected station or train. On iPad, use a map with a side panel when there is room, and a bottom sheet in narrower layouts. Arrival information, alerts and a station list must remain useful when 3D is unavailable. Keep controls large enough to tap, provide keyboard alternatives and avoid forcing riders to navigate a 3D scene to perform an ordinary search.

## Technical architecture

Keep **Next.js, React and the existing Three.js assets**. Add **MapLibre GL JS** for geographic rendering, labels, map camera and layer management. MapLibre documents custom layers that share the map's WebGL context and camera, including 3D depth-buffer integration and context-loss handling. It also publishes a Three.js integration example. [4][5]

Prototype the integration behind a feature flag and use a single WebGL context where feasible. Do not migrate to another 3D framework solely to use a tool. Keep transit state outside meshes: a normalized vehicle record should hold identity, network, route, timestamp, next stops and position provenance; rendering should consume that record.

**A map renderer is not a map-hosting service.** MapLibre does not by itself provide unlimited production basemap tiles, building data, geocoding or walking directions. Choose a licensed tile provider or a self-hosted NYC tile archive, document attribution and usage conditions, and measure bandwidth and cache behavior before rollout. Preserve a fallback for tile outages. This plan does not assume a free unlimited hosting entitlement.

For NYC addresses, [NYC GeoSearch](https://geosearch.planninglabs.nyc/docs/) offers search and autocomplete. Its documentation recommends throttling typeahead requests and handling out-of-order responses. It is a geocoder, not a pedestrian route engine. Accurate walking time to multiple station entrances requires a separately selected walking-network data source or routing service. Do not describe straight-line distance as an actual walking route. [6]

## Tell riders what the data can establish

| Data shown | Rule |
| --- | --- |
| Reported railroad or bus coordinate | Display its report timestamp; reject stale or invalid positions |
| Subway stop progression | Use available stop/status/timestamp information and predictions |
| Inferred movement between observations | Label it estimated; never describe it as GPS or an exact underground location |
| Missing position | Keep valid departures available without fabricating a vehicle marker |
| Missing or stale prediction | Show unavailable or outdated status instead of a fresh countdown |
| Original 3D vehicle model | Explain that it represents a network or vehicle style unless exact equipment is independently known |

The legacy subway reference linked by MTA lists the `VehiclePosition.position` field as unused, while describing stop, status and timestamp information. It does not establish continuous underground geographic tracking. Validate current payloads and extensions before building a movement estimator; the reference is old and should not be treated as a complete description of every current feed. [7]

MTA distinguishes regular subway GTFS from supplemented GTFS, which is updated hourly and includes most service changes for the next seven days. That can improve a future routing model, but coverage is incomplete. Alert text should not automatically become a track closure or a guaranteed delay duration. [3]

## Performance and mobile acceptance criteria

These are proposed acceptance criteria, not measured results:

- Render only vehicles and detailed buildings relevant to the current viewport and zoom.
- Reuse geometry and materials; use instancing and lower-detail models for distant vehicles.
- Keep data refresh independent of camera animation; do not rebuild the entire scene for each feed update.
- Cap resolution and shadow quality according to measured device performance.
- Pause unnecessary rendering and polling while hidden; recover after returning to the app.
- Preserve request cancellation, stale-response protection and bounded retries.
- Handle WebGL context loss, orientation changes, reduced motion and low-memory fallback without a blank page.
- Run browser checks for selection, panning, zoom, searching, navigation and accessibility. Then test on a physical iPhone and iPad; emulation cannot prove device GPU performance or push delivery.
- Record load time, frame-time distribution, memory behavior and failure recovery on named devices. Set budgets from that baseline and report measured results rather than promising a universal frame rate.

## Bus pilot

Start with a small, deliberately selected set of routes. Add static bus GTFS, a server-side Bus Time adapter, centralized caching, stop selection and arrival boards before adding 3D vehicles.

MTA's Bus Time GTFS-Realtime documentation lists **TripUpdates**, **VehiclePositions** and **Alerts** endpoints and requires a **Bus Time developer API key**. This is separate from the key-free subway and railroad feeds already used by StreetCode. Store the key on the server, not in frontend source or a public repository. [3][8]

Bus Time's SIRI VehicleMonitoring documentation warns against repeated requests for the entire fleet at intervals shorter than 30 seconds and recommends considering route or vehicle filtering. Centralize ingestion rather than issuing a fleet request for every visitor. Source reporting frequency, API polling permission and animation smoothness are different things. [9]

Use original lightweight bus models. Match the model to an equipment type only when reliable metadata supports that choice; a reported bus coordinate alone does not establish its exact body or livery. Validate detours, missing reports, route identifiers and service dates before expanding the pilot. A bus map is not yet a complete bus-and-rail journey planner.

## Tools and working methods

No additional ChatGPT plugin is required for the first geographic map prototype. The existing GitHub and Hostinger connections support source review, staging and deployment; browser tooling supports interaction checks. Three.js, MapLibre and data adapters belong in the application itself.

Useful development capabilities are geographic rendering, 3D asset optimization, touch interaction testing, GPU profiling and transit-data contract tests. The available asset workflow can prepare GLB/glTF models with consistent units, pivots, material reuse and intentional compression. Keep generated artwork separate from precise transit data.

A plugin-directory search on January 1, 2027 found no MapLibre/Mapbox-specific result. **Meshy 3D** was discoverable with model-generation, remeshing and export capabilities, but it is optional asset assistance, not a live transit or mapping service. Existing procedural models may be more consistent and economical. No plugin was installed or purchased for this research.

## Three implementation prompts

### 1. Geographic map foundation

> Build StreetCode Live Map on a feature branch using MapLibre with the existing Three.js assets. Preserve current APIs, saved commutes and the illustrated rail-table view. Add NYC streets, stations, entrances, route colors and a mobile station drawer. Select and document the tile source, attribution and hosting requirements. Provide a usable 2D/list fallback and handle WebGL context loss. Test phone and iPad layouts, then deploy the candidate to staging before production.

### 2. Train-following with honest location labels

> Add a follow-train camera and next-stop timeline. Distinguish reported coordinates from inferred subway positions in the data contract and interface. Never call interpolation GPS. Hide or freeze stale vehicles, support missing observations and reroutes, and test trip identity across service dates. Preserve reduced-motion support. Profile the actual rendering path, record the tested devices and fix frame-time or memory regressions before adding effects.

### 3. Live bus pilot

> Add a server-side MTA Bus Time adapter using a protected developer key, static bus GTFS, centralized caching and a limited set of routes. Show reported position, destination, next-stop prediction and source time. Use original lightweight bus models with lower detail at distant zoom levels. Respect provider request guidance, test stale and missing data, and keep the current subway and railroad features intact. Expand only after the pilot works on physical iPhone and iPad devices.

## Delivery sequence

1. Finish and verify saved-commute notifications, including real-device opt-in and delivery.
2. Prototype the geographic map on a feature branch, with existing boards as the fallback.
3. Test one train-following corridor and the reported-versus-estimated interface.
4. Add address search and a validated walking-access comparison.
5. Run the bus pilot after obtaining its developer key.
6. Expand coverage and consider combined-network routing as a separately scoped milestone.

Each milestone should have an explicit test report and staging deployment. Do not replace the public experience merely because a screenshot looks finished.

## Sources

Research checked January 1, 2027. Provider documentation and terms can change.

1. Subwaze product page and attribution: https://subwaze.io/
2. MTA line-color reference: https://www.mta.info/document/168976
3. MTA developer resources, feed descriptions and licensing overview: https://www.mta.info/developers
4. MapLibre custom-layer interface: https://maplibre.org/maplibre-gl-js/docs/API/interfaces/CustomLayerInterface/
5. MapLibre Three.js integration example: https://maplibre.org/maplibre-gl-js/docs/examples/add-3d-tiles-3d-objects-and-models-using-threejs/
6. NYC GeoSearch API documentation: https://geosearch.planninglabs.nyc/docs/
7. MTA subway GTFS-Realtime reference, version 1.1 dated September 7, 2012, particularly page 12: https://www.mta.info/document/134521
8. MTA Bus Time GTFS-Realtime support: https://api.prod.obanyc.com/developers/gtfs-realtime/
9. MTA Bus Time SIRI VehicleMonitoring: https://app.prod.obanyc.com/developers/siri/vehicle-monitoring/
10. MTA's developing GTFS implementation documentation: https://github.com/nymta/gtfs-documentation

