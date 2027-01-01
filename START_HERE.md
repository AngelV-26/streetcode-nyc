# StreetCode NYC 2.4

This repository contains the complete source project. GitHub stores the source; Hostinger builds and runs the public app. An upload or commit alone does not prove that deployment succeeded.

**Start with the [current GitHub–Hostinger synchronization record](docs/GITHUB_HOSTINGER_SYNC.md).** It records the verified source branch, commit, deployment and any remaining steps. The maintained fork is [AngelV-26/streetcode-nyc](https://github.com/AngelV-26/streetcode-nyc); [AMV9978/streetcode-nyc](https://github.com/AMV9978/streetcode-nyc) remains the original group repository.

Version 2.4.0 was first deployed and verified on December 31, 2026, through a Hostinger source archive. The personal fork now contains that application source, and the existing Hostinger app deploys from its `main` branch. The first Git deployment passed 21 production HTTP checks after the same source tree passed 21 staging checks. The public address is unchanged. No additional ZIP upload is needed for this migration.

1. Read the synchronization record and identify the current successful Hostinger build before making changes.
2. Work on a review branch in `AngelV-26/streetcode-nyc`. Keep the original group credits and review any teammate changes.
3. Run `npm ci`, `npm test`, `npm run build` and `npm run test:smoke`. Validate the candidate on staging before switching the production source.
4. Merge the reviewed, complete release into the fork's `main`. A push to that configured branch triggers Hostinger to build and deploy it.
5. Inspect Hostinger's build result and exact source commit. If an automatic deployment is already running, inspect it instead of starting another one.
6. Confirm the live `/release.json` says `2.4.0`, then test the map, live-train details, all three departure boards, `/subway` and `/commutes`.

If recovering from a ZIP, read [the detailed file-placement guide](docs/UPDATE_2_4.md). Extract it and copy its **contents** into the project root containing `package.json`, `app`, `lib` and `public`. Merge matching folders and replace the intended files on a review branch. Do not create an enclosing release folder or treat an older guide's repository target as the current deployment configuration.

[UPDATE_FILES.md](UPDATE_FILES.md) describes changed paths against the saved 2.3 release. Historical 2.3 audit documents are retained as historical evidence.

Include `lib`, package files, tests, scripts and documentation as well as `app` and `public`. Never upload `node_modules`, `.next`, `.git`, private environment files, credentials, or backup ZIPs into the repository.

No source files from the saved 2.3 package need to be deleted for this update. Do not delete existing folders before copying, and do not remove extra remote files merely because the ZIP does not contain them. Review newer group changes first.

Live railroad models represent fresh reported positions. Their next-stop times are MTA predictions. Subway locations are not invented, and background push is not configured by installing this update.
