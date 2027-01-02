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

The candidate is deployed to an isolated [Hostinger preview](https://rhythmic-magenta-lobster-06.hostingersite.com/) from `feature/compact-live-map`; the public app remains unchanged. Three desktop screenshot/refinement rounds and an additional hosted regression pass are complete. [Verification record](verification/2.4.1-compact-map.json).

- 174 automated tests passed, including motion expiry, pause/resume selection, bounded fleet updates, cached feed normalization and malformed-response rejection.
- Production build and TypeScript passed after the latest overview-label and station-change UI fixes.
- 24 local HTTP smoke checks passed.
- 20 hosted site/API checks and 12 regional checks passed on preview commit `457284a00e7a2fcb6e02fa06e37dce7d22fd22ba`, build `01a2d7ba-3aee-7199-9285-466fc4d48d4c`. All eight subway feeds were fresh; both alert formats and two planner examples worked. Regional checks covered all three networks, the independent subway map, invalid requests and isolated expiry/refresh-failure cases using recorded official rail payloads. D and SI were present. See the [HTTP receipt](verification/2.4.1-preview-http-final.json) and [regional receipt](verification/2.4.1-preview-regional-final.txt). These hosted checks precede the last two local UI fixes.
- Geometry, cutaway and route-gap checks passed.
- Three actual desktop screenshot/refinement rounds are complete. Round 1 found label occlusion, oversized buildings and narrow fleet badges; revisions were checked in round 2. Round 2 found route annotations crossing detailed train models. Round 3 verified corrected Metro-North train-model depth and the NYC overview, then found an oversized overview label and a false stale warning during station changes. Those last two issues passed tests/build and the extra hosted regression on commit `1954431eb796008d5b33db6f5b091bcf3af7652b`, build `01a2d7c3-b774-796c-8d6e-786ef3f4ed3b` (completed January 2 at 18:58:20 UTC). Overview/reset, neutral station/network loading, pause/resume and train-model depth were verified.
- Responsive CSS was reviewed. Physical iPhone/iPad testing and hardware FPS measurement remain unperformed; complete mobile touch and WebGL recovery validation is not claimed. Automated checks do not establish a glitch-free application.
- The final hosted snapshot contained 222 subway estimates (34 moving), 27 LIRR vehicles and 25 Metro-North vehicles. These counts are transient. One initial `/rail-data.json` request returned HTTP 503 for an unknown reason; one retry succeeded, and the final hosted checks passed without retries.

The public app remains on 2.4. Background push remains parked in `feature/2.5-commute-push` / PR #2 and is not enabled by this map work.

### Release sequence

1. Keep this feature branch on the isolated preview and leave production and the existing notification test environment intact.
2. Review the deployed preview on physical phones/tablets. Validate touch selection, two-finger pan/zoom, pause, stale data and WebGL recovery; keep physical-device limits explicit. Desktop checks are complete; device certification is not claimed.
3. After checks pass, merge the reviewed branch into `main`, which is already connected to the existing Hostinger app.
4. Verify the Hostinger build source and public `/release.json` (`2.4.1`), then repeat live endpoint and interface checks. A successful GitHub commit alone is not a completed deployment.
