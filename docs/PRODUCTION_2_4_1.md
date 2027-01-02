# StreetCode NYC 2.4.1 production update

Version 2.4.1 is live at [streetcodenyc.angelovasquez.net](https://streetcodenyc.angelovasquez.net/). The compact live map was promoted from the reviewed preview after the previous production source and a full hosting backup were preserved. The existing public domain and GitHub-to-Hostinger connection remain in place.

## Deployment record

| Item | Verified value |
| --- | --- |
| Repository | `AngelV-26/streetcode-nyc` |
| Production branch | `main` |
| Reviewed pull request | [PR #3](https://github.com/AngelV-26/streetcode-nyc/pull/3) |
| Production merge commit | `318fec8c26a043153071c8e08fee27c776716129` |
| Hostinger build | `01a2d7cf-e48c-70ac-8939-7ff55fa436c1` |
| Deployment completed | January 2, 2027, 19:11:37 UTC / 2:11:37 PM Eastern |
| Public release marker | `/release.json` returned `2.4.1` after deployment |
| Merge CI | Passed, run `53344458268` |
| Separate preview | [Hostinger preview](https://rhythmic-magenta-lobster-06.hostingersite.com/) |

This identifies the first verified production deployment of this update. Later commits, including documentation-only commits, can trigger new Hostinger builds. Check the current deployment's source commit and status before taking further action; do not assume this historical build remains the newest forever.

## Backup preserved before deployment

- Previous production source: `612981609e657a569a2d3a5eb1c0e24b31981f56` (version 2.4.0).
- Preserved backup branch: [`backup/production-2.4.0-2027-01-02`](https://github.com/AngelV-26/streetcode-nyc/tree/backup/production-2.4.0-2027-01-02), pointing to that exact source.
- Hostinger completed a full account backup of files and databases **before** the merge. The snapshot time is January 2, 2027, 19:09:35 UTC / 2:09:35 PM Eastern.
- The old production site passed all 20 read-only baseline checks before replacement.

The source backup preserves code and version history; it does not contain hosting secrets or replace the Hostinger backup. The Hostinger snapshot is account-wide, so restoring it without choosing the correct scope could affect other websites or newer data. No restore was performed or tested during this release. Provider backup retention still applies.

## Checks after deployment

The production HTTP checks ran after Hostinger confirmed the completed build above. They passed without retries:

| Check group | Result and scope |
| --- | --- |
| Site/API | 20 of 20 passed: home, subway, commutes, release marker, notification readiness, eight arrival feeds, both alert formats, two journey examples, a station-filtered feed and invalid inputs |
| Regional endpoints | 10 of 10 passed: official station catalog, subway/LIRR/Metro-North boards, independent subway map and five invalid-input cases |
| Isolated failure behavior | 2 of 2 passed: fresh official railroad payloads were aged and their refresh made to fail in isolated service instances; no production cache or user records were changed |
| Automated development suite | 174 tests passed before promotion; production build and TypeScript passed |
| Desktop production browser | Scene rendering, D-line filter, Bryant Park keyboard selection, D-train details/model, LIRR/Metro-North live boards, map zoom/pause/resume/overview, commute setup state and subway planning checked |

All eight subway arrival feeds were fresh in the inspected snapshot, both alert formats returned data without fallback, and both HTTP journey examples found routes. The map included D and Staten Island trains with no missing feeds. A separate browser journey from Union Square to Grand Central returned an estimated 11-minute trip on the 6 with no changes. These are observations at test time, not permanent arrival times or service guarantees.

The planner displayed a stale/unverified warning for official alerts during the browser review. The alert endpoints returned valid data, but the source timestamp was older; passing the format check does not establish that every advisory is current. The warning remained visible instead of implying an all-clear.

No application console errors were observed in the inspected browser sample. Unrelated browser-extension errors were excluded. The deployment did not change user records or notification settings. Notification readiness still reported the background service and monitor as unavailable; this release does not enable background push.

The earlier preview review and its screenshots retain their own tested commits and scope in [the compact map notes](COMPACT_LIVE_MAP.md) and [the preview verification record](verification/2.4.1-preview-review.json).

Machine-readable evidence: [deployment receipt](verification/2.4.1-production-deployment.json), [site/API checks](verification/2.4.1-production-http.json), and [regional checks](verification/2.4.1-production-regional.json).

## Limits still requiring device checks

Physical iPhone/iPad touch behavior, complete Safari layout checks and hardware frame rates were not verified. Responsive CSS and automated tests are useful evidence but do not certify every device. Induced offline/WebGL-context-loss browser recovery and a measured speed comparison with Subwaze also remain unperformed. These checks do not establish a glitch-free application or future MTA availability.

Subway movement is estimated from fresh, bounded official stop predictions along mapped tracks; it is not underground GPS. Railroad markers use reported coordinates and remain at those coordinates between reports. Train equipment and city buildings are illustrations, not confirmed car assignments or surveyed architecture.

## Rollback without rewriting history

For an application regression, prefer a reviewed **new revert commit**. Do not force-push `main`, reset the remote branch to an old commit, or upload an old ZIP over the site.

1. Record the currently deployed Hostinger build and Git commit. Confirm whether the problem is the application or an upstream MTA outage; an upstream outage may not be fixed by rolling back code.
2. Open [PR #3](https://github.com/AngelV-26/streetcode-nyc/pull/3). If GitHub offers **Revert**, use it to create a revert pull request. Review the changes and any later commits before merging it.
3. If GitHub cannot create the revert, use a clean local checkout and create a separate rollback branch from the latest `origin/main`:

   ```sh
   git fetch origin
   git switch -c rollback/2.4.1 origin/main
   git revert -m 1 318fec8c26a043153071c8e08fee27c776716129
   npm ci
   npm test
   npm run build
   git push -u origin rollback/2.4.1
   ```

   `-m 1` retains the production side of the merge and reverses PR #3 through a new commit. If conflicts appear, stop and review them; do not discard newer work to force the revert through. Open a pull request from the rollback branch into `main` and inspect its complete diff.
4. Merge the reviewed revert pull request after its checks pass. Hostinger's existing `main` auto-deployment should build that new commit. Keep the production domain, build settings, environment variables and notification configuration unchanged.
5. Wait for Hostinger to report **completed**, then verify its source commit matches the revert commit. Check `/release.json`, the home/subway/commutes pages, all three network boards, both alert formats and the journey planner. A successful GitHub merge alone is not proof of a restored site.

The preserved backup branch provides an exact reference for the former 2.4.0 source if a targeted recovery is needed. Restoring hosting files or databases is a separate last-resort action: first inspect the backup contents and restore scope, protect any newer data, and select only the intended website/resources where the provider allows it. Do not run an account-wide restore as a routine code rollback. Restoration remains untested.
