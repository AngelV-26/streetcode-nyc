# StreetCode NYC 2.4 — update GitHub and Hostinger

> **Historical manual-upload guide, December 31, 2026.** The access limitation and original repository below describe the archive handoff at that time. The maintained fork is now `AngelV-26/streetcode-nyc`. Use [GITHUB_HOSTINGER_SYNC.md](GITHUB_HOSTINGER_SYNC.md) for the current synchronization and deployment record. Do not follow the original repository target below for future releases of the personal fork.

This guide updates the existing **AMV9978/streetcode-nyc** repository and the existing Hostinger Node.js site at **streetcodenyc.angelovasquez.net**. It does not create a second site, replace the personal WordPress site, or require a DNS change.

A ZIP is a package of source files. GitHub stores the source; Hostinger builds and runs it. Finishing an upload is only one part of the update.

**Recommended method: GitHub Desktop.** It makes a full-project update easier to inspect and keeps every changed path in one commit. Use the browser method only if you prefer it; both methods use the same existing repository and preserve its history.

**Current release handoff:** the GitHub connector rejected write access with HTTP 403. Hostinger completed the 2.4 source-archive deployment on December 31, 2026, and 20 public checks passed. **The site is already live; no additional Hostinger upload is needed.** Your signed-in GitHub account must still synchronize the source. Update GitHub first and avoid redeploying the older `main` in the meantime.

Verified deployment ID: `01a2ceef-9982-7195-90b1-34d8ac73d0f8`. Its existing `main` auto-deployment remains enabled. The full record and verification results are in `verification/2.4-deployment.json` and `verification/2.4-public.json`.

## 1. Check what is already deployed

Before uploading anything, open the existing Hostinger app and note its most recent successful deployment, source branch or archive, and commit when available. Open the public `/release.json` and record the version.

If a verified deployment already serves **2.4.0**, do not blindly repeat it. First confirm the source in GitHub matches that deployment. Otherwise, use the steps below.

This release was prepared from the saved 2.3 archive. During preparation, GitHub's `main` still pointed to `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`. Recheck it now: later teammate changes must be preserved and reviewed.

## 2. Back up and create an update branch

1. Open [the GitHub repository](https://github.com/AMV9978/streetcode-nyc).
2. Select **main** in the branch selector near the top left.
3. Select **Code → Download ZIP**. Keep this backup outside your project folder. Do not upload it into the repository.
4. Open the latest commit and record its ID. Keep the prior successful Hostinger deployment available as well.
5. Open the branch selector, enter **streetcode-2-4-update**, and create that branch from `main`. If the branch already exists, inspect it first; do not overwrite unrelated work.
6. Confirm the page now shows **streetcode-2-4-update**. All source uploads in this guide go to that branch until review is complete.

A review branch keeps the current site on its existing source while you inspect the update. Do not force-push or delete repository history.

## 3. Extract the new release

1. Download the 2.4 source ZIP to your computer.
2. On Windows, right-click it and choose **Extract All**. On macOS, double-click it.
3. Open the extracted folder. Find the level containing **package.json**, **app**, **lib**, **public**, **tests**, and **docs**.
4. That level is the project root. Select the files and folders **inside** it when uploading. Do not select the enclosing release folder, and do not upload the ZIP itself to GitHub.

For example, `app/page.tsx` must remain `app/page.tsx`. Paths such as `StreetCode_NYC_2.4/app/page.tsx` or `app/app/page.tsx` are incorrect nesting.

Replacing a file at the same path updates it. Uploading it inside a different folder creates another path; GitHub does not infer that you meant to replace the original.

## 4. Choose one way to update GitHub

### Option A: GitHub Desktop — easier for a full project

1. Open GitHub Desktop and choose `AMV9978/streetcode-nyc` under **Current repository**. If it is missing, use **File → Clone repository**.
2. Select `main`, choose **Fetch origin**, then **Pull origin** if offered. Save any existing local edits before continuing.
3. Switch to the **streetcode-2-4-update** branch created above, or create it from the freshly updated `main` if you did not use the browser steps.
4. Use **Repository → Show in Explorer / Show in Finder** to open the existing local repository.
5. Copy the extracted release's **contents** into that folder. Merge matching folders and replace matching source files. Keep the repository's existing `.git` metadata and your private `.env.local` untouched.
6. Open GitHub Desktop's **Changes** tab. Review the changed paths and combine overlapping teammate work before committing. Copying files last does not make them the correct version automatically. You should see ordinary paths such as `app/components/...`, `lib/...` and `package.json`, with no enclosing release folder.
7. In a terminal opened at this project root, run the three commands in section 5, one at a time.
8. In **Changes**, keep all intended release changes selected, including package files, backend code, tests, scripts and documentation. Do not select only `app` and `public`. Uncheck private files or unrelated unfinished work; resolve any unexpected change before continuing.
9. Enter a commit summary such as **Add live train details and improve regional map interaction**. Select **Commit to streetcode-2-4-update**, then **Publish branch** or **Push origin**. A commit saves the changes locally; publishing/pushing sends that commit to GitHub.
10. Open the branch on GitHub and confirm the commit appears, then continue to section 6. Pushing the review branch does not merge it into `main`.

**Deletions:** none are required relative to the saved 2.3 source. Do not delete the old `app`, `lib` or `public` folders before copying. Folder merging replaces same-path files and retains other files. If the current GitHub repository contains files absent from this package, review their purpose and any teammate ownership before deciding whether they are obsolete. A ZIP upload does not delete those files automatically.

### Option B: GitHub in the browser — upload in batches

GitHub's web uploader has a file-count limit. Use two batches for this package instead of selecting everything at once. Do not mix this path with an unfinished Desktop update.

**Batch 1: application source**

1. In GitHub, confirm the branch is **streetcode-2-4-update**.
2. Return to the repository's root. The page should list `package.json` beside `app`, `lib`, and `public`; you should not be inside `app`.
3. Select **Add file → Upload files**.
4. In the extracted release folder, select these **three whole folders**: `app`, `lib`, and `public`.
5. Drag those folders into GitHub's upload area. Wait for the upload list to finish loading.
6. Confirm the displayed paths preserve their folders. Enter **Update app, backend, and public assets for 2.4** as the commit message.
7. Commit to the current **streetcode-2-4-update** branch.

**Batch 2: supporting files**

1. Return to the repository root on the **same branch**.
2. Select **Add file → Upload files** again.
3. In the extracted folder, select all remaining files and folders **except** `app`, `lib`, and `public`. On Windows, Ctrl+A followed by Ctrl-clicking those three folders deselects them.
4. This includes package files, configuration, `tests`, `scripts`, `migrations`, `docs`, `.github`, the release instructions, `.gitignore`, and the provided `.env.example` template. Enable hidden-item display if your file manager hides dotfiles.
5. Drag that selection into GitHub, wait for all files, and confirm the paths are at the repository root.
6. Commit to **streetcode-2-4-update**, using **Update dependencies, tests, and release documentation for 2.4**.
7. If a browser still reports too many files, split this remaining batch into smaller groups, always at the same root and on the same branch. Finish every group before judging the final checks.

A CI check on the first partial upload may fail because supporting files are not uploaded yet. Review checks for the **last commit after both batches**. Do not merge a partial upload.

Do not upload `.git`, `node_modules`, `.next`, private `.env` files, credentials, logs, or backup ZIPs. `.env.example` is a safe configuration template only while it contains placeholders.

## 5. Verify the combined source

Use Node.js **24.x**. From the directory containing `package.json`, run:

```sh
npm ci
npm test
npm run build
```

Run each command separately and stop if it fails. `npm ci` installs the locked dependencies, `npm test` runs automated checks, and `npm run build` creates the production application.

After a successful build:

```sh
npm start
```

Open the local URL shown by the terminal, normally `http://localhost:3000`. Keep that terminal open while testing; press **Ctrl+C** when finished.

If using browser uploads without a local Node setup, inspect the final GitHub Actions run. It must be checking the final branch commit. A green automated check does not replace the rider checks after deployment.

## 6. Review and merge the update

1. In GitHub, check that `package.json` and `public/release.json` both say **2.4.0**.
2. Open **Compare & pull request**, or create a pull request with **base: main** and **compare: streetcode-2-4-update**.
3. Read **Files changed**. Check for unexpected deletions, a nested release folder, missing directories, secrets, or changes that undo another group member's work.
4. Compare against `UPDATE_FILES.md`, which lists differences from the saved 2.3 package. It does not overrule newer team changes.
5. Wait for checks on the final commit, and have a group member review overlapping work when applicable.
6. Merge the completed pull request into `main`. Record the resulting commit ID. A merge or squash commit may have a different ID from the earlier branch commit.

After merging, return to the repository's `main` branch and reopen `package.json`, `public/release.json` and the changed application folders. They must show the complete update. If you use GitHub Desktop, switch back to `main`, choose **Fetch origin**, then **Pull origin** so your local main matches the merged source.

## 7. Deploy the existing Hostinger Node.js app

Open **Websites** in Hostinger and choose **streetcodenyc.angelovasquez.net**, then its Node.js deployment settings. Make sure you are not editing `angelovasquez.net`'s WordPress installation.

For the GitHub-connected deployment, keep:

| Setting | Value |
| --- | --- |
| Repository | `AMV9978/streetcode-nyc` |
| Branch | `main` after the reviewed merge |
| Framework | Next.js |
| Node version | 24.x |
| Root directory | `./` |
| Package manager | npm |
| Build command | `npm run build` |
| Output directory | `.next` |
| Start command, if requested | `npm start` |
| Environment variables | Preserve the existing values |

Only use the GitHub deployment action after section 6 confirms the complete 2.4 source is on `main`. If a source-archive deployment already made 2.4 public while GitHub remained old, a GitHub redeploy before synchronization can undo the update. If the reviewed merge already triggered an automatic build, inspect that build instead of starting duplicate deployments. Otherwise choose the existing app's **Redeploy** or **Save and redeploy** action. Wait for completion and verify that it used the intended `main` commit. Open build/runtime logs if it fails.

You do **not** upload the source again to Hostinger's file manager when the app deploys from GitHub. Hostinger fetches the selected branch and builds it.

If an authorized deployment instead uses a source archive, that archive must have `package.json` at its root and exclude dependencies, build output, private `.env` files, and `.git`. Use the existing Node.js app's archive-deployment flow, not WordPress upload. Record which archive was deployed. **Keep GitHub synchronized:** a later GitHub auto-deployment of older source can replace a newer archive deployment.

Do not replace the environment-variable set merely to deploy new source. In particular, preserve any existing database, `APP_ORIGIN`, VAPID, and scheduler values. Do not hardcode the production port.

## 8. Verify the public release

1. Open [the public release marker](https://streetcodenyc.angelovasquez.net/release.json?check=2.4.0). It must show **2.4.0**.
2. Confirm the exact commit or archive in Hostinger's successful deployment record. The marker alone does not identify every source change.
3. Open [the homepage](https://streetcodenyc.angelovasquez.net/) in a private browser window.
4. Reload `/subway` and `/commutes` directly as well.
5. Perform the rider checks below before sharing the update widely.

| Area | Expected check |
| --- | --- |
| All three systems | Subway, LIRR and Metro-North have separate station searches and boards. |
| Live trains | On LIRR/Metro-North, choose a reported train. See its destination, next predictions when available, and the illustrated 3D model. |
| Stop details | Select a stop in a train's upcoming list; its station board opens in the correct railroad. |
| Position honesty | Missing/stale positions are not shown as live. The app never claims underground subway GPS from station predictions. |
| Map interaction | Drag, zoom, tap stations/trains, reset, and switch views. Scroll the surrounding page without a white screen. |
| Updates | Pause, manually refresh, resume, and return after backgrounding the tab. Wait for at least one normal refresh. |
| Search and saved stops | Use mouse, touch and keyboard; save a station and confirm it survives a reload. |
| Subway planner | Find a trip between different stations and inspect the estimated arrival, changes and advisories. |
| Commutes | Open a saved commute, check alternatives, and confirm unavailable optional notifications do not prevent local use. |
| Mobile/iPad | Test portrait and landscape, narrow screens, and real touch gestures. A desktop responsive preview does not certify physical Safari behavior. |

Official feeds can legitimately return no upcoming trains or no fresh coordinates. Read the displayed data status and timestamp before treating an empty result as a bug. Predictions may change and are not an arrival guarantee.

## 9. Background notifications are a separate setup

Saved commutes and in-app checks work locally. Background push requires PostgreSQL, VAPID keys, a scheduled monitor, HTTPS, and device permission. This release does not configure those services automatically. See [COMMUTES_SETUP.md](COMMUTES_SETUP.md).

If production already has that configuration, preserve it and test it deliberately after deployment. If it has not been configured, do not advertise background notifications as ready. Do not regenerate VAPID keys for an ordinary source update.

## 10. Roll back if the deployed update fails

Keep the pre-update commit and previous successful deployment until verification is complete.

1. If Hostinger offers a restore/rollback action for the earlier known-good deployment, use it and verify the public pages afterward.
2. Otherwise revert the merged update in GitHub with a reviewed revert pull request, then redeploy the resulting `main` commit. Resolve conflicts with later team work rather than force-resetting repository history.
3. If the current deployment came from an archive, retain and redeploy the prior known-good source archive through the same Node.js flow when needed.
4. Preserve database contents, saved configuration and secrets. A code rollback does not require deleting user data.
5. Recheck `/release.json`, the deployment record, the homepage and the rider flows after recovery. Record the failing behavior before preparing another update.
