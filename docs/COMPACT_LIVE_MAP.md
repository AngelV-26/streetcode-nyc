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

Version 2.4.1 is live on [the public app](https://streetcodenyc.angelovasquez.net/). Hostinger completed build `01a2d7cf-e48c-70ac-8939-7ff55fa436c1` from merge commit `318fec8c26a043153071c8e08fee27c776716129` on January 2, 2027, at 19:11:37 UTC (2:11:37 PM Eastern). The previous 2.4 source and a full hosting backup were preserved before the merge. [Production verification and rollback](PRODUCTION_2_4_1.md).

The isolated [Hostinger preview](https://rhythmic-magenta-lobster-06.hostingersite.com/) remains separate. Three desktop screenshot/refinement rounds and an additional preview regression preceded production. The following development/preview evidence retains its original tested source and scope; [the dated compact-map record](verification/2.4.1-compact-map.json) is not a replacement for the production record.

- 174 automated tests passed, including motion expiry, pause/resume selection, bounded fleet updates, cached feed normalization and malformed-response rejection.
- Production build and TypeScript passed after the latest overview-label and station-change UI fixes.
- 24 local HTTP smoke checks passed.
- 20 hosted site/API checks and 12 regional checks passed on preview commit `457284a00e7a2fcb6e02fa06e37dce7d22fd22ba`, build `01a2d7ba-3aee-7199-9285-466fc4d48d4c`. All eight subway feeds were fresh; both alert formats and two planner examples worked. Regional checks covered all three networks, the independent subway map, invalid requests and isolated expiry/refresh-failure cases using recorded official rail payloads. D and SI were present. See the [HTTP receipt](verification/2.4.1-preview-http-final.json) and [regional receipt](verification/2.4.1-preview-regional-final.txt). These hosted checks precede the last two local UI fixes.
- Geometry, cutaway and route-gap checks passed.
- Three actual desktop screenshot/refinement rounds are complete. Round 1 found label occlusion, oversized buildings and narrow fleet badges; revisions were checked in round 2. Round 2 found route annotations crossing detailed train models. Round 3 verified corrected Metro-North train-model depth and the NYC overview, then found an oversized overview label and a false stale warning during station changes. Those last two issues passed tests/build and the extra hosted regression on commit `1954431eb796008d5b33db6f5b091bcf3af7652b`, build `01a2d7c3-b774-796c-8d6e-786ef3f4ed3b` (completed January 2 at 18:58:20 UTC). Overview/reset, neutral station/network loading, pause/resume and train-model depth were verified.
- Responsive CSS was reviewed. Physical iPhone/iPad testing and hardware FPS measurement remain unperformed; complete mobile touch and WebGL recovery validation is not claimed. Automated checks do not establish a glitch-free application.
- The final hosted snapshot contained 222 subway estimates (34 moving), 27 LIRR vehicles and 25 Metro-North vehicles. These counts are transient. One initial `/rail-data.json` request returned HTTP 503 for an unknown reason; one retry succeeded, and the final hosted checks passed without retries.

After deployment, all 20 production site/API checks and 10 regional hosted endpoint checks passed. Two additional isolated expiry/refresh-failure tests using official railroad payloads passed. The production browser review covered the 3D scene, D-line selection, station search and train details, all three network boards, map controls, the commute setup message and a subway journey. No application console error was observed in the inspected sample; unrelated browser-extension errors were excluded. Official alerts showed a stale/unverified warning during the planner review: successful alert-format checks do not guarantee fresh source data.

Background push remains parked in `feature/2.5-commute-push` / PR #2. Its configuration was unchanged and notifications were not enabled by this release.

### Deployment and further verification

1. The previous source is preserved at `backup/production-2.4.0-2027-01-02`, pointing to `612981609e657a569a2d3a5eb1c0e24b31981f56`. Hostinger completed a full account files-and-databases backup before the merge, with snapshot time 19:09:35 UTC.
2. PR #3 was merged into `main`, and Hostinger deployed the verified source to the existing domain. The preview remains separate; no ZIP upload is required.
3. Production release, live endpoints and desktop interactions were checked after the deployment. Detailed evidence and rollback steps are in [PRODUCTION_2_4_1.md](PRODUCTION_2_4_1.md).
4. Physical iPhone/iPad touch, layout and performance checks remain needed. Induced browser offline/WebGL-context-loss recovery and comparative device-speed benchmarks are not claimed by these checks.
