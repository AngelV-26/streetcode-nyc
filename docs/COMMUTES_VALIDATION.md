# Commute release validation

Release 2.1.0 • December 7, 2026, New York time

Based on GitHub commit `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`.

## Verified

| Check | Result |
| --- | --- |
| Automated suite | 74 tests passed, zero failures |
| Production build | Passed on Node 24.22.3; Next.js 16.4.6; TypeScript passed |
| Dependency audit | Zero reported vulnerabilities at check time |
| Live HTTP checks | 42 checks passed, including all eight arrival feeds, both alert formats, live comparisons, elevators, graph, and protected/unconfigured endpoints |
| Browser workflow | Created a commute, reloaded to verify persistence, compared live D and Q trips, paused/resumed, edited the name and saved it |
| Data integrity | Official GTFS rebuilt: 496 station entries, 444 complexes, 29 route entries, 613 transfers; published validity through May 15, 2027 |
| Notification decision logic | Quiet hours, weekday/DST/midnight cases, direction/stop/trip selectors, duplicate suppression, cooldown and stale-data protections tested |
| Database logic | Actual PostgreSQL-compatible SQL tested with PGlite for isolation, lease, deduplication, cooldown and cascading deletion |
| Push payload | Real web-push library encrypted and signed a payload offline; service worker tested for expiry and same-origin navigation |

The earlier browser request-origin mismatch behind the development proxy was fixed and rechecked successfully. A live comparison showed a faster Q option alongside the saved D route. When alerts were not fresh, the screen withheld a switch recommendation and explained the missing information.

## Not yet verified on the deployed site

- PostgreSQL provider connectivity with production credentials and TLS.
- Scheduled execution in the user's Hostinger/scheduler environment.
- Push delivery to actual Android, iPhone or iPad devices, including locked-screen/background behavior.
- Physical iPhone/iPad touch behavior. The new screen has responsive CSS, but this release's manual browser check was desktop Chrome.
- Production load or notification latency for a large subscriber base.

No test notification was sent to a real person. No synthetic MTA disruption was shown as a live event. This release has not been uploaded to GitHub or deployed to Hostinger by this build process.

## Repeat the checks

```sh
npm ci
npm test
npm run build
npm run test:smoke
npm run test:live
npm audit --audit-level=high
```

Live feeds change continuously. A later live check can legitimately fail because MTA or network access is unavailable; inspect the response rather than replacing it with demonstration data.

See `COMMUTES_SETUP.md` for the production activation and real-device checklist. Older validation files in this repository describe earlier releases and are retained as project history.
