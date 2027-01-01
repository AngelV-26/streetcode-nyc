# Regional release validation — StreetCode NYC 2.2

> Historical 2.2 record. For the audited 2.3 update, use [UPDATE_2_3.md](UPDATE_2_3.md) and [AUDIT_2_3.md](AUDIT_2_3.md).
Validation date: **December 22, 2026**.

This record covers the regional release prepared in the review workspace. It distinguishes source/build checks, direct API-handler checks and browser observations from deployment and device acceptance tests.

## Completed checks

| Check | Result | What it establishes |
| --- | --- | --- |
| `npm test` | **94 of 94 passed** | The automated suite passed for the final tested source, including regional feed, subway, routing and commute behavior |
| `npx tsc --noEmit` | **Passed** | TypeScript checking passed after the production build regenerated route types and removed references to deleted QA routes |
| `npm audit --audit-level=high` | **Passed; 0 reported vulnerabilities** | The registry advisory check was clear after a transitive semver patch update; this is not a guarantee of future security |
| `npm run build` | **Passed** | The production application compiled, including `/`, `/subway`, `/commutes`, `/api/rail` and `/api/region-subway` |
| Direct regional handler smoke check | **11 of 11 passed against real feeds** | Actual route-handler logic returned the expected contracts using real MTA data; this was **not an HTTP transport test** |
| Independent decoder comparison | **4,977 stop updates and 92 vehicle coordinates compared** | The decoded values agreed with an independent decoder for the inspected feed sample; this is a sample comparison, not a claim of exhaustive feed-format coverage |
| Three screenshot-driven review cycles | **Completed** | Desktop composition, phone/tablet layout and final scene details were inspected and revised; see [VISUAL_REVIEW.md](VISUAL_REVIEW.md) |

Live-feed counts vary over time. The sample sizes above identify the comparison performed during this validation; they are not permanent service counts or values displayed as product statistics.

## Browser interactions checked

The phone-width review used a **390px** viewport, and the tablet review used **834px**. Saved screenshots were inspected after layout changes.

The reviewed interactions included:

- searching for Bryant Park and selecting the result, with D/F/M service identifiers shown;
- saving a station;
- pausing and resuming updates;
- manually refreshing departures;
- switching between subway, LIRR and Metro-North;
- switching to and inspecting the train-model view;
- using **Follow a train** on desktop to switch to a current reported coordinate.

The scene audit also corrected instance-mesh disposal, redraws when returning from a background tab or off-screen viewport, keyboard redraw behavior and renderer-failure fallback. These are implementation safeguards, not a measured performance certification.

## Data boundaries verified by the implementation and tests

The regional subway board evaluates the freshness of each required feed independently. Missing groups are identified as partial coverage, old predictions are not shown as current countdowns, and a fresh empty board is distinct from a failed feed. Express route variants and the B/D/F/M feed group are covered by the normalization tests.

Railroad stations and routes remain scoped to LIRR or Metro-North. The rail service omits stale vehicle coordinates even when the surrounding feed is current, filters canceled or deleted entities and skipped/no-data stops, bounds upstream reads and coalesces concurrent requests. The client displays a public train number where one is available.

The illustrated city and train-model studies are labeled separately from reported locations. The regional release does not claim subway GPS coverage, continuous railroad tracking, a combined subway–railroad itinerary or railroad commute notifications.

## Not completed here

| Remaining check | Why it is separate |
| --- | --- |
| Real iPhone/iPad and Safari acceptance | Browser viewport checks do not reproduce every device's GPU, memory, browser or touch behavior |
| Quantitative performance and uptime benchmarks | No formal frame-rate, response-latency, memory or uptime measurement was performed |
| Hostinger deployment and HTTP transport acceptance | The source was built locally; the direct handler smoke test does not test the public web server, reverse proxy, DNS or TLS configuration |
| Production notification delivery | Background push still requires the existing database, VAPID keys, scheduler and rider permission to be configured and verified in production |
| Reconciliation with newer GitHub commits | The current remote clone failed TLS verification; source provenance is recorded below |

Before public rollout, deploy the reviewed commit, run the HTTP regional smoke check against the public origin, inspect all three boards and their feed timestamps, and repeat the key interactions on the group's devices. A successful build does not establish outbound MTA access from Hostinger or future feed availability.

## Source provenance

The working copy was recovered from the verified prior Library release **StreetCode_NYC_Commute_Watch.zip**, based on GitHub commit `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`. The current remote repository could not be cloned because TLS certificate verification failed. Certificate verification was not disabled.

This package has not been reconciled with later remote commits and has **not been pushed to GitHub or deployed to Hostinger** by this build process. Review the current repository diff before uploading, particularly if another group member has made changes.

Older validation documents retain their original dates and describe earlier releases. Their results should not be presented as new evidence for this release.
