# StreetCode NYC 2.2 — GitHub and Hostinger update

> Historical 2.2 record. For the audited 2.3 update, use [UPDATE_2_3.md](UPDATE_2_3.md) and [AUDIT_2_3.md](AUDIT_2_3.md).
Prepared December 22, 2026. This package is a source update. Your public site has not been changed.

## Before replacing files

The build starts from your last verified saved project release, based on GitHub commit `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`. The current repository could not be cloned in this workspace because certificate verification failed. Compare against newer group changes before merging; this is particularly important if a teammate has edited the app since that release.

## 1. Put the update in GitHub

The most reliable method is GitHub Desktop:

1. Open GitHub Desktop and clone `https://github.com/AMV9978/streetcode-nyc` if you have not already. Fetch the latest changes.
2. Create a branch named `regional-rail-table`. This keeps the current production version available while you review.
3. Extract `StreetCode_NYC_Regional_Rail_2.2.zip` into a separate folder. The archive contains `package.json`, `app`, `lib`, `public` and the other project files directly at its root.
4. Copy those extracted files into the existing repository folder, replacing matching paths. **Do not copy the ZIP itself or create another nested streetcode folder.** Include all source folders and both package files—not just `app` and `public`.
5. Review GitHub Desktop's Changes tab. Preserve any newer teammate work and your real local environment files. Never commit `.env.local`, database passwords, VAPID private keys, `node_modules` or `.next`. The supplied `.env.example` contains placeholders.
6. Commit with the message `Add regional rail table and live railroad boards`, then publish the branch.
7. On GitHub, open a pull request from `regional-rail-table` to `main`. Check the changed paths and CI results. Merge when the group has reviewed the update. If Hostinger deploys another branch, use that branch as the target.

Replacing files at the same paths updates the existing app. It does not make a duplicate site. A nested parent folder would leave the old app at the root, so confirm `package.json` is still at the repository's top level.

## 2. Deploy the updated commit in Hostinger

Open the existing StreetCode Node.js application in hPanel. Keep its domain and choose the newly merged commit. If automatic deployment does not start, use **Save and redeploy**.

| Setting | Value |
| --- | --- |
| Framework | Next.js |
| Branch | `main` (or the branch already connected to production) |
| Node version | `24.x` |
| Root directory | `./` |
| Package manager | npm |
| Build command | `npm run build` |
| Output directory | `.next` |
| Install command, if shown | `npm ci` |
| Start command, if shown | `npm start` |

Keep existing production environment variables. No new map key is needed. The MTA feeds are fetched by the Node backend. Background commute notifications still need the existing PostgreSQL, VAPID and scheduler setup; this update does not activate them automatically. See `docs/COMMUTES_SETUP.md` in the source package.

Wait for both a successful build and a running application. Confirm that Hostinger shows the new GitHub commit; redeploying an old commit will keep showing the old design. No DNS change is needed for the current address.

## 3. Check the public release

1. Open `https://streetcodenyc.angelovasquez.net/` in a new private browser window. Look for **NEW YORK, IN MOTION.** and Subway / LIRR / Metro-North tabs.
2. Check live departures at Grand Central on the subway, Penn Station on LIRR and Grand Central on Metro-North. Feed timestamps should advance while the page remains visible. Predictions refresh about every 30 seconds; a fresh feed can legitimately have no departures.
3. Open **Meet your train** on every network, then return to **City view**. A train model is an illustration, not the location of a live service. **Follow a train** appears only when there is a fresh reported railroad position inside the central-NYC model.
4. On an actual phone and iPad, test station selection, station search, scrolling, two-finger map exploration and the Departures shortcut. These physical-device checks remain necessary; the delivered review used responsive browser widths.
5. Check `/subway` and `/commutes`. Your full subway planner and existing saved-commute workflow are retained. Combined subway-and-railroad itineraries are not included.
6. If deployment fails, use Hostinger's previous deployment or revert the new merge commit. Keep the build log; the first error is usually the useful one.

## Optional developer verification

With Node 24 installed, run from the project folder:

```sh
npm ci
npm test
npm run build
npm start
```

In another terminal, while that local app is running:

```sh
node scripts/regional-smoke.mjs http://localhost:3000 --require-live
```

After deployment, the same read-only smoke check can target the public site:

```sh
node scripts/regional-smoke.mjs https://streetcodenyc.angelovasquez.net --require-live
```

The package includes `docs/REGIONAL_VALIDATION.md`, `docs/VISUAL_REVIEW.md` and `docs/DESIGN_DIRECTION.md` so your group can explain what was built, how it was reviewed and what remains outside its scope.
