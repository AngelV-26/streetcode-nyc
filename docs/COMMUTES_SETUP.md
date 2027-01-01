# StreetCode NYC: saved commutes and notifications

Release 2.5.0 • Updated January 1, 2027 (New York time)

**Release verification and production rollout are pending.** These instructions describe the implementation and intended Hostinger configuration. Do not treat historical test results or the existence of this guide as proof that a device receives notifications.

## What the app supports

- **My commutes:** save up to five named journeys, edit them, choose weekdays and departure time, pause watching, and remove them.
- **Check my route now:** compare your usual subway lines with up to three live alternatives, see trip steps and matching official MTA advisories, and compare predicted arrival times.
- **Save this commute:** carry a journey from the main planner into the new screen.
- Saved commutes live in this browser until notifications are enabled. No account, Gmail access or location tracking is required. An installed Home Screen app and a browser tab can have separate storage; each device needs its own setup.
- **Background notifications:** after server setup and explicit rider opt-in, a one-minute scheduled worker checks relevant official MTA advisories during saved subway commute windows, even when the page is closed. The browser push service and operating system control delivery.
- LIRR, Metro-North and buses are not included in saved-commute notifications. The existing regional departure boards and railroad train explorer remain available.

The app does not claim to predict incidents. It responds to official MTA advisories. It does not know whether someone has boarded a train. All comparisons are for **leaving now**, not a prediction for tomorrow's commute.

## Keep the existing GitHub and Hostinger app

The maintained repository is [AngelV-26/streetcode-nyc](https://github.com/AngelV-26/streetcode-nyc), and the existing Hostinger app builds its `main` branch. Keep the current domain and application. No DNS change or replacement WordPress site is needed. [START_HERE.md](../START_HERE.md) explains review branches, complete source updates and ZIP placement; [GITHUB_HOSTINGER_SYNC.md](GITHUB_HOSTINGER_SYNC.md) preserves the verified 2.4 migration history.

Validate a complete release on staging, merge the reviewed changes, and inspect the resulting Hostinger build. Keep Next.js, Node 24.x, root `./`, build `npm run build`, package manager `npm` and output `.next`. Preserve all existing environment values when adding notification configuration. A successful build alone does not verify database connectivity, the scheduler or device delivery.

Background notifications stay disabled with an explanatory message until the required configuration is ready. Saved trips and in-app comparisons remain available without the optional server setup.

## Background notification requirements

| Setting | Purpose |
| --- | --- |
| `APP_ORIGIN` | Exact public origin, for example `https://streetcodenyc.angelovasquez.net`, without a trailing slash |
| `DATABASE_URL` | App-specific MySQL/MariaDB connection URL for Hostinger, or a PostgreSQL connection string |
| `VAPID_PUBLIC_KEY` | Public web-push key generated with the command below |
| `VAPID_PRIVATE_KEY` | Corresponding private web-push key, kept server-side |
| `VAPID_SUBJECT` | Contact URI, such as `mailto:you@example.com` |
| `CRON_SECRET` | Random bearer secret of at least 32 characters used only by your scheduler |
| `DB_SSL_CA` | Optional trusted CA certificate for a remote MySQL server; not needed for Hostinger loopback TCP |

Version 2.5 supports **MySQL 8 / MariaDB 10.6 or later and PostgreSQL**. The Hostinger configuration uses a dedicated MySQL database and database user on local TCP. Keep it separate from WordPress and from staging. Provider quotas, backups and service availability still apply. Do not commit real credentials or prefix these variables with `NEXT_PUBLIC_`.

For Hostinger local MySQL, use this shape with the actual database and username assigned by the host:

```text
mysql://USERNAME:PASSWORD@127.0.0.1:3306/DATABASE
```

Percent-encode special characters in the username or password when constructing the URL. Do not paste real values into issue comments, screenshots or a public terminal transcript. `localhost` is normalized to `127.0.0.1`; the connection is TCP, not a Unix socket. Remote MySQL connections require verified TLS, including server identity. Set `DB_SSL_CA` if the provider requires its own CA certificate. MySQL URL query options are rejected; do not disable certificate verification. Existing PostgreSQL deployments remain supported and do not need to migrate to MySQL for this release.

### 1. Prepare a dedicated database and preserve existing keys

Create a database and user scoped to this app in Hostinger. Use a separate staging database for testing. If VAPID keys and a cron secret are already configured, retain them; do not generate replacements merely because source code changed. For a new installation, on a trusted computer with Node 24 and the repository:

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

The migration chooses the schema from the database URL protocol and creates three tables idempotently: device settings, notification fingerprints and a monitor lease/heartbeat. It does not delete pre-existing tables. A Hostinger loopback database is reachable from the host, not from your laptop at `127.0.0.1`; run its migration on Hostinger using the private environment file. The included private scheduler also initializes a missing schema on its first successful run. Public web routes never create the schema. A connection or authentication failure is not treated as permission to rebuild it.

### 2. Configure the hosted app

Add the six required variables in Hostinger’s existing app environment settings; use `DB_SSL_CA` only when needed. Preserve every unrelated setting and the existing VAPID pair. Redeploy the same app. The standalone package must include the scheduler and migration scripts, both database adapters, their dependencies and the SQL schemas; `next.config.ts` includes these through output tracing.

Visit `/api/commutes/config`: `available: true` means the app can reach its notification store and sees the required settings. `monitorRunning` stays false until a scheduled check completes. The endpoint exposes the public VAPID key and health state, never the private key, cron secret, database URL or saved commutes.

### 3. Configure automatic checks every minute

The Node scheduler opens the database, ensures the schema exists if needed, closes its database pool, and calls the protected monitor endpoint:

```http
POST https://YOUR-DOMAIN/api/internal/monitor
Authorization: Bearer YOUR_CRON_SECRET
```

The command reads secrets from environment variables, sends the secret only in an Authorization header, refuses redirects and does not print credentials. Do not put the secret in a URL or directly in a cron command.

For this Hostinger app, use the deployed `current` release and the private `hbuilds/config/.env` file. The intended command below must first be checked against the host’s actual directory layout:

```sh
cd "$HOME/domains/streetcodenyc.angelovasquez.net/hbuilds" && /opt/alt/alt-nodejs24/root/bin/node --env-file=config/.env current/nodejs/scripts/monitor-commutes.mjs
```

Run from `hbuilds`, as shown. The `current` path can be a symlink into a versioned directory: changing into `current/nodejs` and using `../../config/.env` can resolve against the wrong physical directory. Never move the private environment file into `public` or `public_html` to resolve a path error.

1. Run the command once on Hostinger and inspect the result. It must finish successfully with a monitor status, not merely exit after a build.
2. In Hostinger’s cron settings, add this same command with minute, hour, day of month, month and weekday each set to `*` — the schedule is `* * * * *`.
3. Keep **one** scheduler for production. Staging must use its own database, origin and cron secret; it must not operate on production subscriptions.
4. Wait for a scheduled tick, then check `/api/commutes/config`. Both `available` and `monitorRunning` should be `true`. The page separately reports unavailable feeds or delivery errors; a recent heartbeat does not prove that every notification arrived.
5. Confirm the command still resolves the correct `current` release and private configuration after the next deployment. Use host logs and health checks to catch a stopped cron. A heartbeat older than five minutes is shown as paused.

The exact cron command and completed verification belong in the deployment record; they are pending for this release. If the hosting product cannot run this command, use a protected HTTPS scheduler that supports POST and private headers. It must call the same endpoint every minute. Do not run both schedulers at once.

For local development with `.env.local`, the equivalent repository command is:

```sh
npm run commutes:monitor
```

This is a single check, not a process that schedules itself. The external cron supplies the one-minute recurrence. A shared database lease prevents two monitor invocations from processing devices concurrently.

### 4. Enable and verify notifications on each device

**iPhone and iPad — iOS/iPadOS 16.4 or later:**

1. Open [the HTTPS production site](https://streetcodenyc.angelovasquez.net) in Safari.
2. Tap **Share**, choose **Add to Home Screen**, then tap **Add**. If the Share action is hidden, open Safari’s menu to find it.
3. Return to the Home Screen and open the new **StreetCode NYC** icon. Opening only the Safari tab is not sufficient for iPhone/iPad Web Push.
4. Open **My commutes** and save a trip, including its days and usual departure time. The installed app may have separate storage from Safari, so save the trip inside this installed app even if it already exists in a tab.
5. Tap **Turn on notifications**, then **Allow** in the system prompt. Permission is requested directly from this tap; the app never silently enables it.
6. Tap **Send a test**, leave the app, and check Notification Center or the Lock Screen. Open the notification and confirm it returns to StreetCode. The test does not require a real MTA delay or an active commute window.
7. Repeat these steps on the other device. There is no login or automatic synchronization between the phone, iPad and computer.

**A supported desktop or Android browser:** open the HTTPS site, save a commute, select **Turn on notifications**, accept the prompt and use **Send a test**. Installation is not required by the app on these browsers, but browser and OS notification settings still apply. Unsupported browsers retain saved trips and in-app checks.

**If no notification appears:**

- On iPhone/iPad, confirm you opened the Home Screen app and the OS meets the version requirement. Check **Settings → Notifications → StreetCode NYC → Allow Notifications**, and check Focus settings. Menu labels can vary by OS version.
- If permission was denied, change it in device/browser settings, then return to the app. Repeated button taps cannot override an OS denial.
- If the page offers **Reconnect notifications**, use it to restore this device’s browser subscription. If setup timed out, use its retry action and verify the network connection.
- Check the app’s setup and scheduler health messages. Configuration, a successful push-service response and a visible device notification are different checks; record each result separately.

Finally, verify a scheduled check during the saved commute window. A real advisory must match official data; do not manufacture an MTA incident to test delivery. Pause the commute or choose **Turn off notifications** to stop future checks for it. Turning notifications off deletes this device’s server record and delivery history while retaining its local saved trips. A notice already in flight cannot be recalled.

Physical iPhone/iPad delivery is **not yet verified for this release**. Browser emulation and accepted push-service responses cannot substitute for these device checks.

## How matching and comparisons work

- Alerts are checked from 15 minutes before through 30 minutes after the saved departure, only on selected days, using New York time and daylight saving changes. This detects official advisories relevant to the trip window; it does not forecast an unreported incident.
- Alert freshness uses the successful fetch time and upstream stale/error state. An unchanged publication timestamp does not by itself make a successfully checked advisory feed obsolete. Failed, stale or invalid fetches cannot be interpreted as an all-clear.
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
- Every received push produces a visible notification. If a message is expired, malformed or has an unsafe destination, the worker shows a neutral request to check current information and opens `/commutes`; it does not repeat an expired alert as current.
- No live response is cached by the service worker. Offline browsing and App Store distribution are not implemented; the Home Screen web app is the current installation path.
- The [Live Map roadmap](LIVE_MAP_ROADMAP.md) covers a proposed geographic NYC map, train-following and a bus pilot. These are separate milestones, not notification features in this release.

## Files to understand

| Location | Responsibility |
| --- | --- |
| `app/commutes/page.tsx` | Rider dashboard, editing, local saves, permission flow, comparisons |
| `lib/commutes/model.js` | Validation, New York windows, alert matching and savings rules |
| `lib/commutes/check.js` | Existing route engine + live data + advisory annotations |
| `lib/commutes/store.js` | Database selection and PostgreSQL persistence |
| `lib/commutes/mysql-store.js` | MySQL/MariaDB ownership, cooldowns, lease and bounded connections |
| `lib/commutes/alert-health.js` | Successful-fetch freshness rules for official advisories |
| `lib/commutes/client-state.js` | Browser/Apple installation support and bounded worker readiness |
| `lib/commutes/monitor.js` | Scheduled checks and push delivery |
| `lib/commutes/security.js` | Origin checks, cookie identity, bounded payloads, endpoint allowlist |
| `app/api/commutes/*` | Browser-facing API |
| `app/api/internal/monitor` | Protected scheduler endpoint |
| `public/sw.js` | Push reception and safe notification navigation |
| `migrations/001_commutes.sql` and `001_commutes.mysql.sql` | PostgreSQL and MySQL/MariaDB schemas |
| `scripts/migrate-commutes.mjs` | Explicit schema initialization |
| `scripts/monitor-commutes.mjs` | One authenticated monitor check; invoked by external cron |
| `tests/commutes*.test.js` | Matching, time windows, comparisons, client, worker and scheduler tests |
| `tests/mysql-store*.test.js` | MySQL adapter tests and optional isolated database integration tests |

## References

- MTA developer feeds: https://www.mta.info/developers
- WebKit Home Screen Web Push requirements: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- WebKit visible-notification requirement: https://webkit.org/blog/12945/meet-web-push/
- Web Push library: https://github.com/web-push-libs/web-push
- Hostinger cron documentation: https://www.hostinger.com/support/1583544-how-to-set-up-a-cron-job-at-hostinger/
