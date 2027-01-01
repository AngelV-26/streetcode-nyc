# GitHub and Hostinger source synchronization

Migration verified January 1, 2027 (America/New_York).

## Source of truth

- Maintained fork: https://github.com/AngelV-26/streetcode-nyc
- Original group repository: https://github.com/AMV9978/streetcode-nyc
- Existing public app: https://streetcodenyc.angelovasquez.net/
- Application release: **2.4.0**.

The fork preserves the original repository history and group credits. Its initial `main` commit was `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`, containing version 2.0.0. The synchronization branch restored the newer 2.4 source already deployed on Hostinger. The existing public app is now connected to the personal fork's `main` branch, with its URL and application behavior preserved.

## Verified source recovery

The saved `StreetCode_NYC_2.4_Source.zip` was recovered without changing its bytes. Its SHA-256 is `3596408a54b3ed39598c1986f0661db09013df3e3cce1fdafb625f2b63fbb795`. All 184 entries recorded in its release manifest matched. All 103 application files recorded in `verification/2.4-production-source.json` matched the previously deployed source. Migration changes are documentation and release bookkeeping; application behavior and dependencies remain at 2.4.

## Deployment process

1. Verify write access on `release/2.4-hostinger-sync` in the personal fork.
2. Restore the complete source and retain files from the group repository that are outside the release package.
3. Run unit tests, the production build/type checks, local HTTP checks and the dependency audit.
4. Build the verified branch on the existing Hostinger staging website before replacing the production deployment source.
5. Merge the reviewed release into the fork's `main` and connect the existing production app to that verified branch.
6. Verify the public release marker, routes and live feed responses. Record the resulting Git commit and Hostinger build below.

## Verified migration

- GitHub write access verified by creating and updating `release/2.4-hostinger-sync`.
- Complete release uploaded in commit `f33e1f7e5b41af8b35a0a70673fccf1712cf390a`; all 186 file hashes matched.
- Reviewed and merged pull request: https://github.com/AngelV-26/streetcode-nyc/pull/1
- Validation: 155 tests, production build and TypeScript checks, 24 local HTTP checks and zero dependency-audit findings.
- The existing production deployment passed 21 live HTTP checks before migration; receipt: `verification/2.4-github-sync-baseline.json`.
- GitHub Actions were enabled on the fork. The inherited scheduled map-refresh workflow remains disabled until deliberately enabled.
- Hostinger's GitHub authorization was updated to access the personal fork. The earlier repository-access blocker was resolved before deployment.
- The existing staging site completed Git build `01a2d0fd-4f2e-7dc2-962c-ca46f482b01a` from `release/2.4-hostinger-sync` and passed 21 HTTP checks.
- Production completed its first Git build `01a2d100-59a7-7a0c-b7b3-bf0229e651af` from `main` commit `0970fa54a96fb7dd3e9c5fe3f6e785d5daef3d5d` on January 1, 2027, at 06:27:11 Eastern (11:27:11 UTC).
- Staging and that production commit used the same Git tree: `9535ebd769bfa3c87e624bf705698d83ca2db525`.
- Production passed all 21 HTTP checks after the Git deployment: release 2.4.0, home/subway/commutes, all eight subway feed groups, both alert formats, a sample journey, all three regional boards, security headers and blocked archive/review paths.
- Background notifications remain unconfigured. No application-code, dependency, database or notification-configuration changes were needed for this migration.

Verification records:

- [Migration deployment receipt](verification/2.4-github-hostinger-migration.json)
- [Production before migration](verification/2.4-github-sync-baseline.json)
- [Staging Git deployment HTTP checks](verification/2.4-github-sync-staging.json)
- [First production Git deployment HTTP checks](verification/2.4-github-sync-production.json)

These records identify the first verified Git deployment. A later documentation commit or application update can trigger another automatic build. Consult Hostinger's current deployment panel for the active commit and build; do not assume that this historical build ID always remains current. HTTP checks do not establish continuous MTA availability or physical iPhone/iPad performance.

## Historical archive baseline

Before this migration, production used Hostinger build `01a2ceef-9982-7195-90b1-34d8ac73d0f8`, deployed from `streetcode-production-2.4.zip`. Its original receipt remains in `verification/2.4-deployment.json`; the dated audit and checks have not been rewritten as evidence for the Git deployment.

The old uploaded archive is no longer available in the website document root. The recovered source package and synchronization branch preserve the 2.4 application for recovery; rebuilding still depends on hosting and package availability.

## Settings to retain

| Setting | Value |
| --- | --- |
| Production domain | `streetcodenyc.angelovasquez.net` |
| GitHub repository | `AngelV-26/streetcode-nyc` |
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

Create a feature branch in the maintained fork, review its changes, run the checks and test the candidate before merging to `main`. Git deployment is connected: a push to `main` triggers Hostinger to build and deploy it. Confirm both the build result and the public app; a successful push alone is not proof of a successful deployment. Dated audit files remain historical evidence rather than guarantees of current service availability.
