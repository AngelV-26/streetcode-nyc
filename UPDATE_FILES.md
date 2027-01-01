# Files changed in StreetCode NYC 2.4

Comparison base: the saved `StreetCode_NYC_2.3_Audited.zip`. This list is for review; the complete source ZIP includes unchanged files too. Reconcile any later teammate work before merging. The final `RELEASE_MANIFEST.json` records the packaged files and checksums.

| Path | Change |
| --- | --- |
| `.htaccess` | New |
| `CHANGELOG.md` | Updated |
| `README.md` | Updated |
| `START_HERE.md` | Updated |
| `app/commutes/page.tsx` | Updated |
| `app/components/JourneyPlanner.tsx` | Updated |
| `app/components/regional/LiveTrainPanel.tsx` | New |
| `app/components/regional/RailScene.tsx` | Updated |
| `app/components/regional/RegionalHome.tsx` | Updated |
| `app/components/regional/regional.module.css` | Updated |
| `app/error.module.css` | New |
| `app/error.tsx` | New |
| `app/subway/page.tsx` | Updated |
| `docs/AUDIT_2_4.md` | New |
| `docs/UPDATE_2_4.md` | New |
| `docs/images/2.4/city-map.jpg` | New |
| `docs/images/2.4/live-train.jpg` | New |
| `docs/verification/2.4-build.txt` | New |
| `docs/verification/2.4-deployment.json` | New |
| `docs/verification/2.4-final-build.txt` | New |
| `docs/verification/2.4-final-scene.txt` | New |
| `docs/verification/2.4-final-smoke.txt` | New |
| `docs/verification/2.4-final-tests.txt` | New |
| `docs/verification/2.4-http-live.txt` | New |
| `docs/verification/2.4-live-feeds.txt` | New |
| `docs/verification/2.4-npm-audit.json` | New |
| `docs/verification/2.4-production-source.json` | New |
| `docs/verification/2.4-public-checks.txt` | New |
| `docs/verification/2.4-public-initial-checks.txt` | New |
| `docs/verification/2.4-public.json` | New |
| `docs/verification/2.4-tests.txt` | New |
| `lib/client/live-trains.js` | New |
| `lib/client/regional-data.js` | New |
| `lib/client/request.js` | New |
| `lib/commutes/client-state.js` | Updated |
| `lib/rail/service.js` | Updated |
| `lib/scene/city.ts` | Updated |
| `lib/scene/cutaway.js` | New |
| `lib/scene/fleet.js` | New |
| `lib/scene/labels.ts` | New |
| `lib/scene/quality.js` | New |
| `lib/transit/client-data.js` | New |
| `next.config.ts` | Updated |
| `package-lock.json` | Updated |
| `package.json` | Updated |
| `public/release.json` | Updated |
| `scripts/check-scene.mjs` | Updated |
| `tests/client-data.test.js` | New |
| `tests/client-request.test.js` | New |
| `tests/live-trains.test.js` | New |
| `tests/rail.test.js` | Updated |
| `tests/regional-client-data.test.js` | New |
| `tests/scene.test.js` | Updated |
| `tests/ui-state.test.js` | Updated |
| `UPDATE_FILES.md` | Regenerated review manifest |
| `RELEASE_MANIFEST.json` | Regenerated release manifest |

## Files to delete

No deletions are required relative to the saved 2.3 source.
Do not delete the existing app, lib, or public folders before copying. Merge folders and replace files at the same paths. Files added later by teammates are outside this comparison; review them instead of treating every unmatched remote file as obsolete. Browser uploads do not delete old files automatically.

## What to upload

Upload the complete release **contents** into the existing repository root, where package.json already lives. Do not upload the ZIP itself to GitHub and do not create an enclosing release folder. Do not upload only app/ and public/: backend, tests, scripts, dependencies metadata and documentation belong to the same release. Select all intended release changes when committing in GitHub Desktop. The step-by-step sequence is in [docs/UPDATE_2_4.md](docs/UPDATE_2_4.md).

Never upload private environment files, dependencies, build caches, repository metadata or backup archives. A source upload does not prove a successful production deployment. The maintained repository is now `AngelV-26/streetcode-nyc`; see [the GitHub and Hostinger synchronization record](docs/GITHUB_HOSTINGER_SYNC.md) for the current migration status. This file compares release 2.4 with the saved 2.3 package, not with every later GitHub commit.
