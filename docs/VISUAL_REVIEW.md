# Visual review — StreetCode NYC 2.2

> Historical 2.2 record. For the audited 2.3 update, use [UPDATE_2_3.md](UPDATE_2_3.md) and [AUDIT_2_3.md](AUDIT_2_3.md).
Review date: **December 22, 2026**.

The regional experience went through three screenshot-driven review cycles before delivery. Each cycle included inspecting the rendered interface, identifying specific defects and changing the implementation. These checks concern the release in the review workspace; they do not establish that the Hostinger site has been updated.

## Cycle 1 — desktop composition and useful information

**Observed:** the departure panel was too dense beside the 3D scene. Several useful labels were undersized. The interface did not make partial subway coverage sufficiently clear, used a rail freshness limit that differed from the server, and exposed opaque trip IDs where riders needed public train numbers.

**Changed:** reduced the initial departure list from five trains to three, with an explicit expansion control. Increased useful text sizes. Aligned the displayed freshness rules with the backend, surfaced partial-data warnings and used the available public railroad train number.

**Reviewed again:** the board had a clearer visual hierarchy, and the distinction between current predictions, partial coverage and unavailable data was visible without opening developer tools.

## Cycle 2 — phone and tablet layout

**Observed:** at a 390px phone width, system tabs and controls felt cramped. At an 834px tablet width, keeping the board beside the scene made the map unnecessarily narrow. Camera framing did not adequately account for the narrow view.

**Changed:** stacked the scene and departure panel below the 1000px breakpoint; adjusted responsive camera fitting; prevented awkward tab-label wrapping; added quicker navigation to the practical controls; enlarged the relevant touch targets to 44px.

**Reviewed again:** phone and tablet screenshots showed the revised layouts. In the phone-width review, the station search found Bryant Park, selecting it showed the D/F/M services, saving a stop worked, and pause/resume plus manual refresh remained usable. LIRR and Metro-North switching and the model view were also exercised.

These were browser viewport checks, not tests on a physical iPhone or iPad.

## Cycle 3 — scene clarity and final details

**Observed:** a caption over the detailed city competed with the model. The tablet heading left awkward whitespace. Railroad icons needed better contrast against their colored backgrounds.

**Changed:** replaced the overlapping caption treatment with a paper-map key, corrected the tablet heading spacing and improved rail-icon contrast.

**Reviewed again:** the final phone and tablet screenshots were inspected. The desktop **Follow a train** action switched the scene to a current reported coordinate. The model view retained its explicit distinction from a live location.

## Interaction and rendering safeguards

The scene review also addressed instance-mesh disposal, redraws after returning from a background tab or off-screen viewport, keyboard-triggered redraws and renderer failure handling. Station search and departures remain available independently of the 3D renderer.

## What this review does not establish

- No physical iOS device or Safari test was completed.
- No measured frame-rate, load-time, memory-budget or uptime benchmark was completed.
- A successful screenshot and interaction check does not prove the absence of every browser-specific defect.
- The release has not been pushed to GitHub or deployed to Hostinger by this build process.

Before public rollout, repeat the key station-selection, scroll, orbit, pinch, departure-refresh and model-view actions on the group's actual phones and iPads. Verify the deployed commit and MTA timestamps separately from the visual checks.

## Final screenshots

- [City table](images/StreetCode_NYC_City_View.jpg)
- [Train showcase](images/StreetCode_NYC_Train_View.jpg)
- [Train detail](images/StreetCode_NYC_Train_Detail.jpg)
- [Phone and tablet responsive review](images/StreetCode_NYC_Phone_Tablet.jpg)

The desktop screenshots show the production build with live data observed during review. Phone/tablet screenshots use a temporary development-only review harness, which was removed from the release. Runtime counts and countdowns are time-specific.
