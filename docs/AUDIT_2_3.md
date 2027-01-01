# StreetCode NYC 2.3 — audit and validation

Release prepared: 22 December 2026. Status: source package prepared for review; not pushed to GitHub or deployed to Hostinger.

## What was examined

This audit reviewed the active regional interface, 3D scene lifecycle and interaction code, subway pointer handling and planner state, regional rail decoding and caching, refresh/reconnection behavior, saved-commute storage, branding and responsive CSS. Automated tests also exercised the existing routing, alerts, elevators, rate limits and commute services. Generated geographic data is checked programmatically; this is not a claim that every data row was manually verified or that no undiscovered bugs can exist.

The starting point was the verified saved 2.2 source archive. Current GitHub `main` was not reconciled: its connection failed certificate verification. No certificate bypass, push, DNS change or production deployment was performed. Compare the package with later teammate changes before merging.

## Corrections

| Area | Finding and correction |
| --- | --- |
| Subway white-page path | A queued pan update could read `drag.current` after pointer release had cleared it. Snapshot the gesture before the updater runs, and handle cancellation/lost capture safely. |
| 3D gestures | Track pointers independently; exclude pinch, cancelled, long-press and drag gestures from station taps. Larger touch hit targets and occlusion checks prevent accidental selection through buildings. |
| Rendering work | Idle city rendering stops scheduling frames. Offscreen/background scenes sleep; model motion is capped near 30 fps while camera/input work retains its normal cadence. This cap is not a measured 30-fps guarantee on every device. |
| GPU load | City route objects reduced from 171 to 12 batches; water strokes from 39 to one. Pixel buffers are bounded; shadows update only when needed. Vehicle meshes do not rebuild merely because a countdown clock ticked. |
| 3D recovery | Added an asset timeout, resource cleanup and a scene-only retry. Departure controls remain available if WebGL or city geometry fails. Camera interaction survives late geometry loading. |
| Camera and description | Added desktop train framing space so the front cab is not cut off. Train mode describes an illustrated model instead of instructing users to tap stations. |
| Regional board | Reselecting the current station preserves a paused board. Requests are single-flight and react to visibility and connectivity. Invalid API shapes fail clearly. |
| Keyboard use | Station search supports Arrow keys, Enter, Escape and Tab. Focus returns to usable controls after selection or closing saved stops. |
| Feed joins | Match trip cancellations and vehicle data by service date. Retain valid intermediate stops in partial updates and respect explicit NO_DATA termini. |
| Feed failures | Validate freshness after asynchronous requests, isolate malformed entities, reject empty query parameters, and recover from synchronous transport failures without permanently poisoning a pending cache. |
| Subway planner | Initialize from the selected station after the catalog resolves; retain a chosen alternate when refreshed results change order. Commute links open the subway planner. |
| Local commutes | Optional notification-service failures do not block locally saved commutes. A corrupt entry does not discard valid sibling entries. |
| Identity and CSS | Clear NYC wordmark, favicon and installed-app icons; larger touch controls, safe-area spacing, improved small-screen navigation and station-search emphasis. Removed redundant overridden declarations without changing their final cascade. |

## Three screenshot → critique → correction rounds

1. **Desktop baseline:** the NYC mark was too small and controls lacked visual strength. Enlarged the NYC identity and improved control legibility and focus behavior.
2. **Phone and iPad widths:** reviewed both city and train layouts; clarified touch instructions, tightened the smallest layout and corrected paused selection/focus/state churn found during the accompanying interaction review.
3. **320px planner and commute pages:** found horizontal overflow in the old navigation. Reworked it into a narrow-screen grid and verified the document width no longer exceeded the viewport. Rechecked the production views and train framing.

The responsive review used browser frames at 320, 375/390 and 834 CSS-pixel outer widths. Scrollbars and frame borders reduce the inner viewport; for example the 320px frame had a 301px content viewport, with `scrollWidth === clientWidth` after the navigation fix. These are browser layout checks, not physical iOS emulation or device certification.

## Recorded validation

| Check | Result |
| --- | --- |
| Automated tests | 124 passed; zero failed or skipped. Includes gesture, refresh, parsing, routing, stale-data, commute and failure cases. |
| Production build | Passed from a clean build cache, including TypeScript and all 20 generated pages. Temporary responsive QA route removed; production security headers restored. See `verification/build.txt`. |
| Scene geometry | City, table, Subway, LIRR and Metro-North geometry passed; route-gap bridging check passed. |
| Dependency advisory scan | `npm audit` reported zero known vulnerabilities at audit time; not a guarantee about future advisories. |
| Production HTTP smoke checks | 24 passed, including page serving, input validation, security headers and notification-disabled behavior. |
| Direct live route checks | 11 checks passed against official feeds for the normalized Subway/LIRR/Metro-North contracts, input rejection and recorded-payload expiry. This is separate from hosting transport validation. |
| Production browser interactions | Subway and railroad departures loaded; system and scene switches, 3D drag/reset, reported-train following, keyboard search, paused current-station reselection and responsive navigation were exercised. |
| Subway trip flow | Selected Union Sq → Times Sq, computed a live trip, inspected its steps/advisory, and exercised map zoom/pan without reproducing the white-page crash. Predictions and times were point-in-time observations. |
| Commutes | Saved local example remained available and usable when background push configuration was unavailable. |

Verification outputs are under `docs/verification/`. Final captures are in `docs/images/2.3/`. Browser extension-origin errors observed in the test browser were distinguished from app errors; old development-session logs are not evidence of a new production error.

## Limits that remain explicit

- No physical iPhone/iPad Safari run, sustained battery/memory test, load test, formal accessibility certification or uptime guarantee was completed. Complete the short device checklist in the update guide before wide sharing.
- MTA predictions and connectivity can change; stale/empty/partial feeds must remain visible states. Thirty-second refresh requests cannot make upstream data newer.
- The city and train models are original illustrations. Subway positions are not invented from arrival predictions. Railroad positions appear only when reported and fresh.
- Journey planning and saved-commute comparisons remain subway-only. This release does not calculate a combined subway/LIRR/Metro-North itinerary or railroad fares.
- Local saved commutes work without an account. Background notifications still require the configured database, VAPID keys, scheduler, HTTPS and device permission; end-to-end production push was not certified in this audit.
- Static railroad catalogs need maintenance when timetables change. Production environment variables, server reachability and current GitHub changes must be checked during deployment.

## Update and rollback

Use [UPDATE_2_3.md](UPDATE_2_3.md). Extract the source archive and merge its contents into the existing repository root. Review the changed-file manifest, run checks on the combined branch, merge the reviewed pull request, and redeploy the existing Hostinger app. Verify both its commit and `/release.json` version `2.3.0` before sharing. Keep the previous deployment available for rollback.
