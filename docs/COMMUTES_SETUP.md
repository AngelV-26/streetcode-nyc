# StreetCode NYC: saved commutes and notifications

Release 2.1.0 • Prepared December 7, 2026 (New York time)

## What works after this release is deployed

- **My commutes:** save up to five named journeys, edit them, choose weekdays and departure time, pause watching, and remove them.
- **Check my route now:** compare your usual subway lines with up to three live alternatives, see trip steps and matching official MTA advisories, and compare predicted arrival times.
- **Save this commute:** carry a journey from the main planner into the new screen.
- Saved commutes live in this browser until notifications are enabled. No account, Gmail access or location tracking is required.

The app does not claim to predict incidents. It responds to official MTA advisories. It does not know whether someone has boarded a train. All comparisons are for **leaving now**, not a prediction for tomorrow's commute.

## Upload to GitHub and deploy on Hostinger

1. Extract the complete release ZIP. Open the extracted project folder containing `package.json`.
2. Back up any changes you have made since the release base commit, `d0d27f739dab8ec4cd465ac0d1ef810f4705a745`.
3. In your existing `AMV9978/streetcode-nyc` repository, replace files at the **same relative paths**. Upload the folder contents, not a containing folder or the ZIP. Include the new `lib/commutes`, `app/commutes`, `app/api/commutes`, `app/api/internal`, `migrations`, scripts and updated package files. Do not upload only `app` and `public`.
4. Commit the changes to the branch Hostinger deploys (`main` in your screenshots). Existing paths are replaced; correctly placed files do not create a second app. For many files, GitHub Desktop is easier than the browser upload screen.
5. In Hostinger, redeploy the latest commit. Keep Next.js, Node 24.x, root `./`, build `npm run build`, package manager `npm`, output `.next`.
6. Visit `/commutes` on your live domain. Save a trip, reload, and select **Check my route now**. The main planner, map and arrivals remain available.
7. Background notifications stay disabled with an explanatory message until the remaining steps below are complete. This is intentional; an unconfigured server must not promise to send alerts.

The files are prepared for your existing repository. This package does not itself change GitHub, DNS or Hostinger.

## Background notification requirements

| Setting | Purpose |
| --- | --- |
| `APP_ORIGIN` | Exact public origin, for example `https://streetcodenyc.angelovasquez.net`, without a trailing slash |
| `DATABASE_URL` | PostgreSQL connection string from a database you control; use its verified TLS instructions |
| `VAPID_PUBLIC_KEY` | Public web-push key generated with the command below |
| `VAPID_PRIVATE_KEY` | Corresponding private web-push key, kept server-side |
| `VAPID_SUBJECT` | Contact URI, such as `mailto:you@example.com` |
| `CRON_SECRET` | Random bearer secret of at least 32 characters used only by your scheduler |

A MySQL database is not compatible with this implementation. Choose a managed PostgreSQL service or an existing PostgreSQL instance. No paid service is required by the code, but provider quotas and pricing are your responsibility. Do not commit real credentials or prefix these variables with `NEXT_PUBLIC_`.

### 1. Prepare the database and keys

On a trusted computer with Node 24 and the extracted repository:

```sh
npm ci
npm run push:keys
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The first command installs dependencies. The second prints the public/private VAPID pair. The third prints a random cron secret. Store these securely. Keep the same VAPID keys across deployments or existing subscriptions may need to be re-enabled.

Copy `.env.example` to `.env.local` and enter your real values locally. This file is excluded by Git. Run:

```sh
npm run db:migrate
```

This creates three idempotent tables: device settings, notification fingerprints and a monitor lease/heartbeat. It does not delete pre-existing tables. Use a database role scoped to this app, and apply your provider's TLS requirements. Do not disable certificate checks to resolve connection problems.

### 2. Configure the hosted app

Enter the six variables above in Hostinger's app environment-variable settings and redeploy. A successful build alone does not validate database access. Visit `/api/commutes/config`: `available: true` means the app can reach the migrated database and sees the required settings. `monitorRunning` stays false until a scheduled check completes.

### 3. Run a scheduler once per minute

The scheduler calls:

```http
POST https://YOUR-DOMAIN/api/internal/monitor
Authorization: Bearer YOUR_CRON_SECRET
```

Use a scheduler that supports POST and a private Authorization header. **Do not put the secret in a URL.** The included command is an alternative for a scheduler with Node access:

```sh
npm run commutes:monitor
```

It reads `APP_ORIGIN` and `CRON_SECRET` from environment variables or a local `.env.local`. Configure these separately in the scheduler if its environment does not inherit the web app's variables. For a shell-based cron, use absolute paths to Node, the project directory and a private environment file; the exact paths depend on your Hostinger account. Do not upload a secrets file into a publicly served folder. If the Node hosting product does not expose suitable scheduled jobs, use a separate HTTPS scheduler with protected headers.

Run one check manually first, then schedule it every minute. `/api/commutes/config` should show both `available: true` and `monitorRunning: true`. Refresh the commute page after initial setup. A heartbeat older than five minutes is shown as paused.

### 4. Verify a real device

1. Use the **HTTPS production domain**, save a commute, and open My commutes.
2. On iPhone/iPad, add the site to the Home Screen and open that installed version. Web Push requires iOS/iPadOS 16.4 or later; the permission request must follow the rider's button tap.
3. Select **Turn on notifications**, accept the device prompt, then **Send a test**.
4. Confirm that the notification appears and opens the correct page. Check browser permission and OS Focus settings if it does not appear.
5. Verify a scheduled run during the saved commute window. Real advisories are sent only when official MTA data matches; the app does not manufacture a delay for testing.
6. Pause the commute or turn notifications off and verify the server no longer sends for it. Turning notifications off deletes this device's server record while retaining local saved trips.

A successful push-service response is not proof a device displayed the notification. Actual phone delivery cannot be certified without testing your deployed configuration on those devices.

## How matching and comparisons work

- Alerts watch 15 minutes before through 30 minutes after the saved departure, only on selected days, using New York time and daylight saving changes.
- Each GTFS informed-entity selector is considered separately. Route, stop, direction and trip constraints within a selector are combined. An unknown direction is treated as a possible match, not as proof an alternate is unaffected.
- A live itinerary is matched against the alert's active periods and ride legs. If there is no live itinerary, the app can still match saved lines and endpoint stations, but cannot identify every intermediate stop or direction.
- Preferred lines are an allowed set, not a fixed sequence of transfers. Leave them blank to compare against the quickest current trip. If your usual trip is unavailable, alternatives can still appear, but no savings are invented against a missing baseline.
- Alternative trips use the existing RAPTOR engine. The search includes waiting, the chosen platform buffer and station transfers. It excludes street walking and entrance navigation and searches the feed's next-hour horizon.
- A switch is recommended only when the alternative is at least five full minutes earlier, no matching advisory is found on it, all eight train feeds passed freshness checks, alerts are fresh, the static reference is in date and any requested elevator checks passed.
- Known alerts remain visible when train data is incomplete. Missing or stale alerts never become an all-clear. A displayed comparison older than 90 seconds is marked for refresh.

## Privacy, operations and limits

- Device ownership uses a random HttpOnly, SameSite cookie; the database stores only its hash. This release has no email account or cross-device synchronization.
- Enabling push saves commute names, station IDs, days/times and the push subscription on the server. Notification text on the lock screen omits commute names and station names. The browser's push provider handles delivery.
- Removing a commute updates its server copy. Turning notifications off deletes the device record and delivery history. A notification already in flight cannot be recalled.
- Records expire after 90 days without saving settings, and delivery fingerprints after seven days, **when the scheduled cleanup runs**. If the scheduler is stopped, deletion is delayed. Clearing browser data can remove the cookie needed to manage the old record; the owner can remove it from the database or wait for scheduled expiry.
- Duplicate advisory sets are suppressed per commute per New York calendar day. A device receives at most one commute notice per run, with at least 15 minutes between successful sends. Changed advisories can trigger a new notice after that cooldown.
- A shared database lease prevents overlapping monitor runs. Each run checks at most 25 devices in oldest-check order, with a 45-second work budget. Larger audiences need more capacity and a durable queue; this first implementation is intended for a small pilot. With more than 25 devices, a full pass may take multiple scheduler ticks.
- Dead subscriptions (HTTP 404/410) are disabled. Other delivery failures can retry. A worker crash after claiming a notice can suppress that notice; guaranteed exactly-once delivery is not promised. Monitor logs/heartbeat and database backups are operational responsibilities.
- Polling, upstream publication timing, internet access, device permissions and OS power management affect delivery time. This is advance awareness of reported service changes, not a guarantee of avoiding every delay.
- No live response is cached by the service worker. Offline browsing and App Store distribution are not implemented; the existing Home Screen web app is the first release path.

## Files to understand

| Location | Responsibility |
| --- | --- |
| `app/commutes/page.tsx` | Rider dashboard, editing, local saves, permission flow, comparisons |
| `lib/commutes/model.js` | Validation, New York windows, alert matching and savings rules |
| `lib/commutes/check.js` | Existing route engine + live data + advisory annotations |
| `lib/commutes/store.js` | PostgreSQL persistence, ownership, cooldowns, lease |
| `lib/commutes/monitor.js` | Scheduled checks and push delivery |
| `lib/commutes/security.js` | Origin checks, cookie identity, bounded payloads, endpoint allowlist |
| `app/api/commutes/*` | Browser-facing API |
| `app/api/internal/monitor` | Protected scheduler endpoint |
| `public/sw.js` | Push reception and safe notification navigation |
| `migrations/001_commutes.sql` | Database schema |
| `tests/commutes.test.js` | Matching, time windows, comparisons, database and worker tests |

## References

- MTA developer feeds: https://www.mta.info/developers
- WebKit Home Screen Web Push requirements: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- Web Push library: https://github.com/web-push-libs/web-push
- Hostinger cron documentation: https://www.hostinger.com/support/1583544-how-to-set-up-a-cron-job-at-hostinger/
