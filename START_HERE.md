# StreetCode NYC 2.5

This repository contains the complete source project. GitHub stores the source; Hostinger builds and runs the public app. A commit alone does not prove that deployment succeeded.

**2.5 release verification and production rollout are pending.** This update prepares saved-commute background notifications, Hostinger MySQL storage and clearer iPhone/iPad setup. It preserves the regional homepage, original 3D models, live railroad explorer and subway planner. The [Live Map roadmap](docs/LIVE_MAP_ROADMAP.md) describes future geographic-map and bus work separately.

## Start in the correct repository

The maintained fork is [AngelV-26/streetcode-nyc](https://github.com/AngelV-26/streetcode-nyc). [AMV9978/streetcode-nyc](https://github.com/AMV9978/streetcode-nyc) remains the original group repository. Preserve the team attribution and review teammate changes before merging.

The existing Hostinger app deploys the maintained fork’s `main` branch to [streetcodenyc.angelovasquez.net](https://streetcodenyc.angelovasquez.net). Keep that app, domain and existing environment values. Do not create a replacement website or overwrite its environment settings just to update source.

The [GitHub–Hostinger synchronization record](docs/GITHUB_HOSTINGER_SYNC.md) records the previously verified 2.4 migration and its test receipts. Those are historical results; they do not establish that 2.5 is deployed.

## Release and verify 2.5

1. Identify the currently successful Hostinger build and keep its source revision available for recovery.
2. Work on a review branch in the maintained fork. Include the full release: `app`, `public`, `lib`, `scripts`, `migrations`, tests, documentation, package files and configuration.
3. Run `npm ci`, `npm test` and `npm run build`. Run the smoke scripts against the running candidate. Use a separate staging database for MySQL integration tests; never point those tests at production.
4. Follow [COMMUTES_SETUP.md](docs/COMMUTES_SETUP.md) to configure the app-specific database, existing VAPID keys and private one-minute Hostinger scheduler. Preserve existing production secrets. Verify these on staging before production.
5. Merge the reviewed release into the fork’s `main`. Hostinger should build that commit. If a deployment is already running, inspect it instead of starting a duplicate.
6. Inspect the completed build and exact source commit. Confirm `/release.json` reports `2.5.0`; check the regional boards, live-train details, `/subway` and `/commutes`.
7. Check `/api/commutes/config`. `available: true` means notification configuration and database access are ready; `monitorRunning: true` means the background heartbeat is recent. Review any feed or delivery warning on **My commutes**.
8. On a physical iPhone and iPad, install the Home Screen app, save a commute there, enable notifications with a button tap, and use **Send a test**. Confirm it appears outside the app and opens StreetCode. Repeat on each device. A successful server response is not proof of display on a phone.

The one-minute scheduler checks official advisories during each saved subway commute’s selected days and time window. It does not predict incidents, guarantee a faster arrival or add railroad/bus commute alerts. There is no account or cross-device synchronization. See the setup guide for privacy, rate limits and failure recovery.

## If you are updating from a ZIP

Use GitHub Desktop or a local checkout for a complete release. Read the [detailed file-placement guide](docs/UPDATE_2_4.md) for extraction and folder placement, but treat its version and repository history as dated context.

1. Extract the ZIP to a temporary folder and open the folder containing `package.json`, `app`, `lib` and `public`.
2. Open your checked-out repository on the review branch. Copy the extracted folder’s **contents** into this repository root, preserving the same relative paths. Merge matching folders and replace only the intended files.
3. Do not upload the ZIP itself, create an enclosing release folder, or upload only `app` and `public`. Existing paths are updated; they do not create a second app when placed correctly.
4. Review the Git diff before committing. Do not delete extra remote files simply because they are absent from the ZIP. Preserve newer group changes and private host settings.
5. Commit the complete change, push the review branch, then follow the release checks above before merging to `main`.

Never commit `node_modules`, `.next`, `.git`, private environment files, credentials or backup ZIPs. [UPDATE_FILES.md](UPDATE_FILES.md) describes the historical 2.4-versus-2.3 changes, not a current 2.5 upload manifest.

Live railroad models represent fresh reported positions; next-stop times are MTA predictions. Subway locations are not invented. The new geographic Live Map and bus models are roadmap work, not a claim about this release.
