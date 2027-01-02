# StreetCode NYC: compact live map

January 2, 2027. Version 2.4.1. Built on production commit `612981609e657a569a2d3a5eb1c0e24b31981f56`.

The goal is a small, useful live train layer inside StreetCode's existing map. It is not a separate Subwaze clone. The subway planner, LIRR/Metro-North boards, saved stops, group attribution and pending notification work remain separate and intact.

## Rider experience

Choose a network, optionally filter a subway line, and zoom into a station. Tap a station to open its arrival board. Tap a train or select it from the accessible list to see its destination and upcoming stop predictions. Use the subway planner link to continue with a journey. Pause motion without disabling arrival refresh. Two fingers pan/zoom on a touchscreen; one finger scrolls the page. Zoom buttons and keyboard controls provide alternatives.

## What is live

- Arrivals use official MTA feed predictions, checked every 30 seconds while the page is visible.
- Subway station anchors come from recent STOPPED_AT observations. A moving estimate requires a time-bounded segment supported by stop predictions, with a matching mapped route path.
- The backend can retain one recent prior stop snapshot when MTA drops a completed stop; it never carries an old prediction forward over a newly delayed stop.
- Estimates expire at the earlier of their arrival prediction or 90 seconds after their source feed. Future-only trips do not generate a fictitious moving train.
- Subway markers are explicitly labeled estimated, not GPS. LIRR and Metro-North continue using reported coordinates and do not invent movement between reports.
- Track paths and station coordinates come from the existing mapped source data. Buildings, shoreline details and train equipment are illustrations, not surveyed architecture or confirmed car assignments.

The public feeds cannot guarantee every train's exact underground position or equipment. Reroutes and missing updates can reduce the number of usable markers. No promised delay-prediction capability is implied.

## Keeping it responsive

The all-network map request is separate from the station departure request. Both share cached upstream MTA requests; map snapshots are coalesced and cached briefly. No new map SDK, large 3D model pack or texture download is required.

The renderer caps visible train instances at 240, prioritizing the selected train and nearby vehicles. Panning, zooming and completed camera movements refresh that selection using the existing GPU buffers. Shared geometry/materials update in place at up to 30 frames per second during supported movement. Selected detail appears only at close zoom. Offscreen rendering stops, pixel resolution is bounded on mobile, reduced motion is respected, and rendering failure leaves station search and arrivals available.

Geometry checks found 14 city meshes and 32 route/line draws after batching (119,635 vertices). These are geometry counts, **not measured mobile FPS**. Physical iPhone/iPad testing remains necessary.

## Research that informed the change

- [Subwaze](https://subwaze.io/) already advertises train following and address search. Those alone are not a differentiator.
- A small [r/nycrail discussion](https://www.reddit.com/r/nycrail/comments/1yqqqcc/frustrated_with_apple_and_google_maps_a_developer/) contains reports of visual bugs/stuttering and comments preferring existing travel apps. This is anecdotal, not a representative review sample or measured performance benchmark. Its rendered relative dates are inconsistent, so no exact comment date is asserted here.
- [MTA's subway reference](https://www.mta.info/document/134521), revised September 7, 2012, documents stop-based vehicle information and unused coordinate positions. Current feed payloads were also inspected; the implementation does not rely solely on that older document.
- [MTA developer resources](https://www.mta.info/developers) distinguish static schedules and real-time feeds. A map should make that distinction visible.

The opportunity is fast access to useful travel information, clear data uncertainty, and a restrained 3D view. This release does not claim to outperform Subwaze without comparative device measurements, and does not claim Subwaze lacks rail networks or features whose coverage changes.

## Validation and release status

The candidate is deployed to an isolated [Hostinger preview](https://rhythmic-magenta-lobster-06.hostingersite.com/) from `feature/compact-live-map`; the public app remains unchanged. Visual review is in progress. [Verification record](verification/2.4.1-compact-map.json).

- 173 automated tests passed, including motion expiry, pause/resume selection, bounded fleet updates, cached feed normalization and malformed-response rejection.
- Production build and TypeScript passed.
- 24 local HTTP smoke checks passed.
- 12 live regional HTTP checks passed, covering all three networks, the independent subway map, invalid requests and safe stale-data handling. All eight subway feeds responded in that snapshot; D and SI were present.
- Geometry, cutaway and route-gap checks passed.
- Visual review of this candidate is in progress; three screenshot/refinement rounds and physical iPhone/iPad testing are not yet complete. Automated checks do not establish visual polish or hardware frame rate.

The public app remains on 2.4. Background push remains parked in `feature/2.5-commute-push` / PR #2 and is not enabled by this map work.

### Release sequence

1. Deploy this feature branch to an isolated preview. Keep the existing notification test environment intact.
2. Review desktop, phone and tablet layouts; test tap selection, two-finger pan/zoom, line filters, pause, stale data and WebGL recovery. Complete three screenshot/refinement rounds and record actual results.
3. After checks pass, merge the reviewed branch into `main`, which is already connected to the existing Hostinger app.
4. Verify the Hostinger build source and public `/release.json` (`2.4.1`), then repeat live endpoint and interface checks. A successful GitHub commit alone is not a completed deployment.
