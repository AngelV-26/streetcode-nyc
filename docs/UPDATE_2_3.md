# StreetCode NYC 2.3 — GitHub and Hostinger update guide

This guide installs the complete 2.3 source update into your existing `AMV9978/streetcode-nyc` repository, reviews it on a separate branch, and deploys the approved version to Hostinger.

**Nothing has been pushed to GitHub or deployed to Hostinger as part of preparing this package.** Your public site changes only after you merge and deploy it.

## 1. Protect the group’s current work

This package was prepared from the saved 2.2 release. That release traces back to GitHub commit `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`. The current remote `main` branch could not be verified because the attempted connection failed with a TLS error. The package may therefore overlap with changes your teammates made later.

Before copying files:

1. Open **GitHub Desktop** and select `AMV9978/streetcode-nyc` under **Current repository**. If it is not on your computer, use **File → Clone repository**, choose that repository, and select a local folder.
2. Check the **Changes** tab. If you already have edits, save them on their own branch and commit them, or make a separate backup before continuing. Do not discard a teammate’s or your own unfinished work.
3. Switch **Current branch** to `main`, select **Fetch origin**, then **Pull origin** if offered. This gets the latest version available to your signed-in GitHub account.
4. Open **History** and record the current `main` commit ID. This is your comparison and recovery point.
5. Make a backup copy of the current project folder outside the repository. Keep any private configuration in a secure location. Do not upload the backup or its secrets.
6. Create a branch named **`streetcode-2-3-audit`** from this updated `main` using **Branch → New branch**.

The branch keeps the proposed update separate while your group reviews it. Do not force-push or replace the repository’s history.

## 2. Put the extracted files in the correct place

1. Download and **extract** the release ZIP on your computer.
2. Open the extracted source folder. Find the folder containing `package.json`, `app`, `lib`, and `public`.
3. In GitHub Desktop, use **Repository → Show in Explorer / Show in Finder** to open your existing repository folder.
4. Copy the **contents** of the extracted source folder into that repository folder, preserving their relative paths. `package.json` must be at the repository root, alongside `app`, `lib`, `public`, and the other project files.
5. Merge folders and replace matching source files when prompted. Then review the differences in the next section before committing.

Use the complete source update, including the package files, `lib`, tests, scripts, and configuration. Uploading only `app` and `public` can leave the application with incompatible supporting code.

**Do not put the ZIP into GitHub, and do not nest a second project folder inside the repository.** Correctly replacing `app/subway/page.tsx`, for example, updates that file; it does not create a duplicate app.

Keep these items safe:

| Item | What to do |
| --- | --- |
| `.git` | Keep the existing repository metadata. Never replace or delete it. |
| `.env.local` and other private environment files | Keep your existing values locally. Never commit them. |
| Hostinger environment variables | Keep the existing hosted values; they are not supplied by the source ZIP. |
| `.env.example` | This is a template and may be updated. It must contain examples, not your real credentials. |
| `node_modules`, `.next`, local logs, and backups | Do not commit them. Dependencies and build output are generated locally or by the host. |
| Later teammate changes and unrelated project files | Compare and preserve them. The package is not proof they should be removed. |

## 3. Compare before committing

In GitHub Desktop, open **Changes** and inspect the changed files:

1. Confirm that the paths start with normal project folders such as `app/` and `lib/`, rather than an extra enclosing release folder.
2. Review each change that overlaps with work added after the saved 2.2 release. Use your editor and the backup to combine the intended changes. Do not accept an older package version just because it was copied last.
3. Ask the teammate responsible for an overlapping area to review it. Keep group credits and any later content or functionality the team wants to retain.
4. Confirm that no credentials, private environment files, dependency folders, build output, or backup archives appear in the commit.
5. If the comparison shows a major unexplained reversal, stop the update and resolve that difference on this branch. Your deployed site can remain on its current version while you do so.

## 4. Check the combined project locally

Use Node.js **24.x** for consistency with your Hostinger settings. In GitHub Desktop, open the repository in a terminal through the **Repository** menu. Run these commands one at a time from the folder containing `package.json`:

```sh
npm ci
npm test
npm run build
```

- `npm ci` installs the exact dependencies recorded in the lockfile.
- `npm test` runs the project’s automated checks.
- `npm run build` verifies that the combined source can produce a production build.

If a command fails, fix that failure before proceeding. Do not delete the lockfile or add credentials to source code to make a command pass.

After a successful build, start the app:

```sh
npm start
```

Open the local address printed by the terminal, normally `http://localhost:3000`, and perform the checks in section 8. Keep that terminal open while testing; press **Ctrl+C** when finished. Live MTA checks also depend on your computer’s internet access and the upstream feeds.

## 5. Push a reviewed branch and merge a pull request

1. Return to GitHub Desktop and confirm **Current branch: `streetcode-2-3-audit`**.
2. Review the final file list once more. Enter a commit summary such as **`Improve mobile maps and regional departure reliability`**. Include the checks you actually completed in the description.
3. Select **Commit to streetcode-2-3-audit**.
4. Select **Publish branch** if it is new, or **Push origin** if it already exists.
5. Select **Create Pull Request** or **Preview Pull Request** and open it on GitHub. Set the base branch to **`main`** and the comparison branch to **`streetcode-2-3-audit`**.
6. Describe the visible changes, your test results, and any remaining limits. Request a group member’s review, particularly for files with overlapping changes.
7. If GitHub reports conflicts or new changes on `main`, resolve them on the update branch, preserve the team’s changes, and repeat the local checks.
8. Merge the approved pull request into `main`. Record the resulting commit ID on `main`; with a merge or squash, this may differ from the earlier branch commit.

Do not create a second repository. Hostinger should keep using your existing `AMV9978/streetcode-nyc` repository.

## 6. Deploy the merged version on Hostinger

Open the existing Hostinger Node.js application for `streetcodenyc.angelovasquez.net`. Use its GitHub connection and deployment/settings screen.

Keep the build settings used for this project:

| Setting | Value |
| --- | --- |
| GitHub repository | `AMV9978/streetcode-nyc` |
| Branch | `main` |
| Framework preset | `Next.js` |
| Node version | `24.x` |
| Root directory | `./` |
| Build command | `npm run build` |
| Package manager | `npm` |
| Output directory | `.next` |
| Start command, if the screen provides one | `npm start` |
| Environment variables | Preserve the existing app settings and secrets |

If a deployment started automatically after the merge, inspect that deployment first. Otherwise, use **Save and redeploy** or the existing app’s redeploy action to build the latest `main` commit.

Wait for the deployment to complete. Open the build/runtime logs if it fails. Confirm that the deployment is for the commit recorded in section 5, rather than an older successful commit. Do not change DNS, replace the WordPress site, or upload source files into WordPress to update this Node.js app.

## 7. Confirm which release is public

1. Open [the live site](https://streetcodenyc.angelovasquez.net/) in a new tab.
2. Open [the release marker](https://streetcodenyc.angelovasquez.net/release.json). Confirm that its `version` is **`2.3.0`**. If necessary, request `/release.json?check=2.3.0` to avoid reusing a cached copy of that response.
3. Confirm the deployed commit in Hostinger as well. The version marker identifies the packaged release; it does not replace checking the exact commit.
4. Check `/`, `/subway`, and `/commutes` directly, including a reload on each page.

If the marker is missing or still shows an older version, inspect the selected branch, repository root, commit, and deployment logs. Re-uploading the ZIP as a file in GitHub will not update the application.

## 8. Run a short rider check before sharing widely

Use both a desktop browser and a narrow phone-sized view, including **320 CSS pixels** wide. Then repeat the touch checks on a real phone and iPad when available.

| Area | What to check |
| --- | --- |
| Regional networks | Switch between Subway, LIRR, and Metro-North. Each should show its own station search and departure board. |
| Station search | Search a name, choose a result, and reselect the same station. Use Arrow keys, Enter, Escape, and Tab as well as touch. |
| Saved stops | Save a station, reload, and reopen it from Your stops. Closing the panel should return you to a usable control. |
| Subway directions | Change Northbound/Southbound and confirm the board refreshes for the selected direction. |
| Updates | Pause, manually refresh, and resume. Let a refresh cycle complete. Stale or unavailable feeds should be explained rather than shown as reliable live countdowns. |
| City and train views | Switch between City view and Meet your train on each network. Try reset and pause/resume motion. Model studies must remain clearly identified as illustrations. |
| Touch and navigation | Scroll the page, select stations, and try the supported map gestures and zoom/pan controls. The page should remain usable without a white screen or horizontal clipping. |
| Subway trip planner | Open `/subway#planner`, choose different endpoints, find a trip, and inspect its steps. Try the planner’s map zoom/pan controls and search fields. |
| Saved commutes | Open `/commutes`, save or open a trip, reload, and use Check my route now. Review clear handling of notification-service or feed outages. |
| Railroad positions | Where fresh reported positions exist, try Follow a train. No positions or departures may be available for a particular service window; do not treat an empty feed as proof of a UI failure. |

Desktop responsive previews are useful, but **they do not certify physical iPhone/iPad Safari behavior**. In particular, verify touch scrolling, map interaction, tab backgrounding/return, and notification permissions on the actual devices you plan to use.

## 9. Keep notification setup intact

Local saved commutes and route checks do not mean background notifications are configured. Existing cloud push needs the PostgreSQL database, VAPID keys, app origin, and scheduled monitor described in [COMMUTES_SETUP.md](COMMUTES_SETUP.md).

Preserve those existing Hostinger values and the monitor’s configuration. Do not regenerate VAPID keys for an ordinary code update. Verify the notification status and a real test notification on a configured device after deployment. If that setup has not been completed, the app should explain that background notifications are unavailable; this release does not silently create the missing services.

## 10. Roll back if the public update fails

Keep the previous known-good deployment and the pre-update commit recorded in section 1 available until the checks pass.

- If Hostinger offers a previous-deployment restore action for this app, select the known-good deployment and verify its public behavior.
- For a source rollback, use GitHub’s **Revert** action on the merged pull request when available, review the resulting revert pull request, and merge it into `main`. Deploy that reverted commit. If it conflicts with later work, resolve those conflicts with the group before merging.
- Preserve environment variables, database contents, and teammate commits. Reverting the application code does not require deleting saved commute data or replacing the repository history.

After rollback, confirm the deployment commit, open the public pages again, and document what failed before preparing another update.
