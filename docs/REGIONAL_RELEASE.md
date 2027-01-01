# StreetCode NYC — regional rail release

The regional homepage brings the subway, Long Island Rail Road and Metro-North into one StreetCode experience. It adds an original illustrated 3D city and train models while retaining the full subway journey planner and saved-commute workflow.

## Where everything lives

| Address | Purpose |
| --- | --- |
| `/` | Regional experience, station selection and departures |
| `/subway` | Existing subway map, journey planner, station favorites, live arrivals, service alerts and elevator information |
| `/commutes` | Existing saved subway commutes, relevant alerts and alternative subway route comparisons |
| `/algorithms` | Educational subway routing demonstrations |
| `/api/region-subway?station=L03&direction=N` | Normalized subway departure board |
| `/api/rail?system=lirr&station=ID` | LIRR departures and available reported vehicle positions |
| `/api/rail?system=mnr&station=ID` | Metro-North departures and available reported vehicle positions |

Rail station IDs come from `public/rail-data.json`; they are scoped to their railroad. IDs from different systems are not interchangeable. The existing eight subway feed APIs and both alert formats remain available.

## What the views mean

- The city is an **illustrated model**, not a survey or a complete street map. Its buildings and materials are visual representations.
- Train models are original visual interpretations, not exact engineering replicas. A train-model preview is not a live vehicle location.
- Reported rail vehicle positions come from the official feeds. Some active trains have no position, and old positions are omitted. A position-less train can still have valid departure predictions.
- Subway stop predictions do not establish an exact underground position. The subway board does not invent vehicle coordinates.
- A current feed with no predictions is different from an unavailable feed. It does not mean that all service has stopped.
- Each system retains its identity. This release does **not** calculate a single combined subway–LIRR–Metro-North itinerary or compare rail fares.
- Metro-North coverage follows its MTA feed. Port Jervis and Pascack Valley schedules are supplied separately through NJ TRANSIT and are outside this integration.

The subway regional board checks every relevant line group independently. Only predictions from feeds no more than 90 seconds old, and no more than 30 seconds ahead of the server clock, qualify as fresh. A failed group produces a partial-data message instead of hiding fresh predictions from the other groups. Old data never becomes an apparently live countdown.

## Preservation and notifications

The `/subway` page retains the existing station favorites and last-station browser storage keys. Moving the screen does not create a new account or delete these local preferences. New share links point to `/subway?station=...&direction=...`.

Saved commutes and alternate subway comparisons continue at `/commutes`. Background push delivery still requires the previously documented PostgreSQL database, VAPID key pair and scheduler. This regional release does not provision those services, create notifications for rail commutes, or silently enable notification permission. Keep existing production secrets and VAPID keys when redeploying. See `COMMUTES_SETUP.md` for setup and limits.

For this audit release, use the detailed [2.3 update guide](UPDATE_2_3.md) and [audit evidence](AUDIT_2_3.md).

## Update GitHub and Hostinger

1. Back up the current repository or make a new branch before replacing source files.
2. Extract the new release archive. Copy its **contents** into the root of the existing repository: the directory that already contains `package.json`. Do not place the entire extracted parent folder inside the repository.
3. Include the changed `package.json` and `package-lock.json`, the complete `app`, `lib`, `public`, `scripts`, `tests` and `docs` directories, and the root configuration files. Do not upload `node_modules`, `.next` or real `.env` files.
4. Review the diff in GitHub Desktop or Git. Commit and push to the branch Hostinger deploys. The update replaces matching paths; it does not create a second website when placed at the correct root.
5. In the existing Hostinger Node.js application, deploy that new commit. Keep the Next.js preset, Node 24.x, root `./`, npm, build `npm run build` and output `.next`. Retain production environment variables.
6. Wait for a successful build **and** a running application, then inspect the public address. A successful build alone does not prove MTA connectivity from the hosting server.
7. Confirm the new regional homepage, `/subway` and `/commutes`; select a station in each system; inspect the feed timestamp and unavailable/partial states if applicable. Test station touches, orbit controls, train previews and narrow-screen scrolling on a real phone and iPad.
8. If the new deployment fails, restore the previous known-working commit while investigating its deployment logs.

No new paid map provider or map API key is required by the original scene. GitHub stores the code; the existing Hostinger Node process runs the live API routes. Uploading a source archive does not itself deploy a site or change DNS.

## Validation evidence

The new `tests/region-subway.test.js` tests these boundaries without live-network dependencies:

- D-group, express-service and Staten Island feed selection;
- invalid station/direction rejection;
- platform and time filtering, current dwelling trains and deduplication;
- partial feed failure;
- stale/future timestamps and cached-failure exclusion;
- an honest unavailable response with no guessed times;
- a fresh, empty prediction board;
- timestamp reporting across multiple fresh feeds.

Deployment and device checks should be recorded separately from unit-test results. Historical documents in this repository retain their original validation dates; they are not evidence that a new release has already been deployed.

## Sources

- MTA developer resources and static GTFS: https://www.mta.info/developers
- MTA realtime feeds: https://api.mta.info/
- LIRR: https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/lirr%2Fgtfs-lirr
- Metro-North: https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/mnr%2Fgtfs-mnr

StreetCode NYC is an independent group project. It is not affiliated with the MTA. Original visual work is inspired by the usefulness of train-following maps; it does not redistribute Subwaze source code or assets.
