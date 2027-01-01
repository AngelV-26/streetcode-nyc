# GitHub and Hostinger source synchronization

Prepared January 1, 2027 (America/New_York).

## Source of truth

- Maintained fork: https://github.com/AngelV-26/streetcode-nyc
- Original group repository: https://github.com/AMV9978/streetcode-nyc
- Existing public app: https://streetcodenyc.angelovasquez.net/
- Application release: **2.4.0**.

The fork preserves the original repository history and group credits. Its initial `main` commit was `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`, containing version 2.0.0. The synchronization branch restores the newer 2.4 source already deployed on Hostinger, rather than deploying that older GitHub version.

## Verified source recovery

The saved `StreetCode_NYC_2.4_Source.zip` was recovered without changing its bytes. Its SHA-256 is `3596408a54b3ed39598c1986f0661db09013df3e3cce1fdafb625f2b63fbb795`. All 184 entries recorded in its release manifest matched. All 103 application files recorded in `verification/2.4-production-source.json` matched the previously deployed source. Migration changes are documentation and release bookkeeping; application behavior and dependencies remain at 2.4.

## Deployment process

1. Verify write access on `release/2.4-hostinger-sync` in the personal fork.
2. Restore the complete source and retain files from the group repository that are outside the release package.
3. Run unit tests, the production build/type checks, local HTTP checks and the dependency audit.
4. Build the verified branch on the existing Hostinger staging website before replacing the production deployment source.
5. Merge the reviewed release into the fork's `main` and connect the existing production app to that verified branch.
6. Verify the public release marker, routes and live feed responses. Record the resulting Git commit and Hostinger build below.

## Status at source commit

- GitHub write access verified by creating and updating `release/2.4-hostinger-sync`.
- Complete release uploaded in commit `f33e1f7e5b41af8b35a0a70673fccf1712cf390a`; all 186 file hashes matched.
- Pull request: https://github.com/AngelV-26/streetcode-nyc/pull/1
- Validation: 155 tests, production build and TypeScript checks, 24 local HTTP checks and zero dependency-audit findings.
- The existing production deployment passed 21 live HTTP checks before migration; receipt: `verification/2.4-github-sync-baseline.json`.
- GitHub Actions were enabled on the fork. The inherited scheduled map-refresh workflow remains disabled until deliberately enabled.
- Hostinger staging deployment did not start: its active Git installation could not find `AngelV-26/streetcode-nyc`. Authorize that repository in Hostinger before switching production. The original production app and its Git settings were not changed.
- This is a hosting authorization blocker, not a failed application build.


The original archive deployment remains the production baseline until the verified Git build is completed. Baseline: Hostinger build `01a2ceef-9982-7195-90b1-34d8ac73d0f8`, deployed from `streetcode-production-2.4.zip`. This record does not claim that a source commit alone completed deployment. Consult the deployment receipt added after verification and Hostinger's current deployment panel for the active source.

The old uploaded archive is no longer available in the website document root. The recovered source package and synchronization branch preserve the 2.4 application for recovery; rebuilding still depends on hosting and package availability.

## Settings to retain

| Setting | Value |
| --- | --- |
| Production domain | `streetcodenyc.angelovasquez.net` |
| GitHub repository after migration | `AngelV-26/streetcode-nyc` |
| Production branch | `main` |
| Framework | Next.js |
| Node | 24 |
| Root | `.` |
| Package manager | npm |
| Build script | `build` (`npm run build`) |
| Output directory | `.next` |
| Runtime | Node |

Preserve any existing environment variables, database credentials and VAPID keys. The migration does not configure background notifications, change DNS, create a second production site or alter the personal WordPress website.

## Future updates

Create a feature branch in the maintained fork, review its changes, run the checks and test the candidate before merging to `main`. Once Git deployment is connected, a push to `main` triggers Hostinger to build and deploy it. Confirm both the build result and the public app; a successful push alone is not proof of a successful deployment. Dated audit files remain historical evidence rather than guarantees of current service availability.
