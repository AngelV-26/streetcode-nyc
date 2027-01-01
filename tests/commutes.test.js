import test from "node:test";
import vm from "node:vm";
import { createECDH, randomBytes } from "node:crypto";
import { generateVAPIDKeys, generateRequestDetails } from "web-push";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  validateCommute,
  watchWindow,
  alertMatchesLeg,
  periodOverlaps,
  compareOptions,
} from "../lib/commutes/model.js";
import { checkCommute } from "../lib/commutes/check.js";
import { alertsRecentlyChecked } from "../lib/commutes/alert-health.js";
import { createStore } from "../lib/commutes/store.js";
import { notificationFor, runMonitor } from "../lib/commutes/monitor.js";
import {
  validateSubscription,
  trustedMutation,
  cronAuthorized,
  hashToken,
  smallJSON,
} from "../lib/commutes/security.js";
import { normalizeAlerts } from "../lib/transit/service.js";
const network = {
  stations: [
    { id: "A", complex: "A", routes: ["F", "D"] },
    { id: "B", complex: "B", routes: ["F", "D"] },
  ],
  transfers: [],
  validThrough: "2099-01-01",
};
const commute = {
  id: "commute_123",
  name: "Work",
  from: "A",
  to: "B",
  preferredRoutes: ["F"],
  days: [1, 2, 3, 4, 5],
  departureTime: "08:30",
  readyIn: 1,
  enabled: true,
  stepFree: false,
};
const leg = {
  kind: "ride",
  route: "F",
  from: "A",
  to: "B",
  fromStop: "AN",
  stops: ["A", "B"],
  departure: 1100,
  arrival: 2200,
  tripId: "trip1",
  directionId: 0,
};
const advisory = {
  id: "alert1",
  title: "Delays",
  description: "Allow extra time",
  active: true,
  selectors: [{ route: "F" }],
  periods: [],
};
const normal = {
  found: true,
  arrival: 2200,
  legs: [leg],
  advisories: [advisory],
};
test("commute validation rejects unknown stations, invalid days/times and oversized input", () => {
  assert.equal(validateCommute(commute, network).name, "Work");
  for (const bad of [
    { from: "X" },
    { to: "A" },
    { days: [8] },
    { days: [] },
    { departureTime: "25:30" },
    { name: "x".repeat(51) },
    { readyIn: 0 },
    { preferredRoutes: ["https://x"] },
  ])
    assert.throws(() => validateCommute({ ...commute, ...bad }, network));
});
test("New York commute windows respect daylight saving and weekday selection", () => {
  assert.equal(watchWindow(commute, new Date("2026-12-07T13:20:00Z")), true);
  assert.equal(watchWindow(commute, new Date("2026-07-06T12:20:00Z")), true);
  assert.equal(watchWindow(commute, new Date("2026-12-06T13:20:00Z")), false);
  assert.equal(watchWindow(commute, new Date("2026-12-07T14:01:00Z")), false);
  assert.equal(
    watchWindow(
      { ...commute, enabled: false },
      new Date("2026-12-07T13:20:00Z"),
    ),
    false,
  );
});
test("midnight windows belong to scheduled day rather than the previous day", () => {
  const c = { ...commute, departureTime: "00:05", days: [1] };
  assert.equal(watchWindow(c, new Date("2026-12-07T04:55:00Z")), true);
  assert.equal(watchWindow(c, new Date("2026-12-08T04:55:00Z")), false);
});
test("selector fields are conjunctive and selectors are alternatives", () => {
  assert.equal(
    alertMatchesLeg(
      {
        selectors: [
          { route: "D", stop: "A" },
          { route: "F", stop: "X" },
        ],
      },
      leg,
    ),
    false,
  );
  assert.equal(
    alertMatchesLeg(
      {
        selectors: [
          { route: "D", stop: "X" },
          { route: "F", stop: "A" },
        ],
      },
      leg,
    ),
    true,
  );
  assert.equal(
    alertMatchesLeg({ selectors: [{ agency: "MTABC", route: "F" }] }, leg),
    false,
  );
});
test("opposite platform, numeric direction and trip selectors cannot leak across journeys", () => {
  assert.equal(
    alertMatchesLeg({ selectors: [{ route: "F", stop: "AS" }] }, leg),
    false,
  );
  assert.equal(
    alertMatchesLeg({ selectors: [{ route: "F", stop: "AN" }] }, leg),
    true,
  );
  assert.equal(
    alertMatchesLeg({ selectors: [{ directionId: 1 }] }, leg),
    false,
  );
  assert.equal(alertMatchesLeg({ selectors: [{ trip: "other" }] }, leg), false);
  assert.equal(
    alertMatchesLeg({ selectors: [{ directionId: 0, trip: "trip1" }] }, leg),
    true,
  );
});
test("active periods include future changes during a ride and exclude ended changes", () => {
  assert.equal(
    periodOverlaps({ periods: [{ start: 1500, end: 3000 }] }, 1100, 2000),
    true,
  );
  assert.equal(periodOverlaps({ periods: [{ end: 1100 }] }, 1100, 2000), false);
  assert.equal(
    periodOverlaps({ periods: [{ start: 2100 }] }, 1100, 2000),
    false,
  );
});
test("normalization preserves selectors together and every active period", () => {
  const normalized = normalizeAlerts(
    {
      header: { timestamp: 1000 },
      entity: [
        {
          id: "a",
          alert: {
            informed_entity: [
              { agency_id: "MTASBWY", route_id: "F", stop_id: "AS" },
            ],
            active_period: [{ start: 900, end: 2000 }],
          },
        },
      ],
    },
    1000,
  );
  assert.equal(normalized.alerts[0].selectors[0].stop, "AS");
  assert.equal(normalized.alerts[0].periods[0].end, 2000);
});
test("recommendation requires five full minutes, fresh complete data and no matching advisory", () => {
  const alt = { ...normal, arrival: 1901, advisories: [] };
  assert.equal(compareOptions(normal, [alt]).recommended, null);
  assert.equal(
    compareOptions(normal, [{ ...alt, arrival: 1900 }]).recommended
      .savingsMinutes,
    5,
  );
  assert.equal(
    compareOptions(normal, [{ ...alt, arrival: 1800 }], { complete: false })
      .recommended,
    null,
  );
  assert.equal(
    compareOptions(normal, [{ ...alt, arrival: 1800, advisories: [advisory] }])
      .recommended,
    null,
  );
  assert.equal(compareOptions(null, [alt]).reason, "no-baseline");
});
const snapshot = {
  now: 1000,
  missing: [],
  alerts: { timestamp: 1000, fetchedAt: 1000000, alerts: [advisory] },
  available: [
    {
      timestamp: 1000,
      feed: "bdfm",
      arrivals: [
        { trip: "slow", route: "F", stopId: "AN", time: 1100, sequence: 1 },
        { trip: "slow", route: "F", stopId: "BN", time: 2200, sequence: 2 },
        { trip: "fast", route: "D", stopId: "AN", time: 1200, sequence: 1 },
        { trip: "fast", route: "D", stopId: "BN", time: 1600, sequence: 2 },
      ],
    },
  ],
};
test("live comparison keeps usual-line baseline and finds a ten-minute improvement", async () => {
  const result = await checkCommute(network, commute, snapshot);
  assert.equal(result.baseline.legs[0].route, "F");
  assert.equal(result.recommended.legs[0].route, "D");
  assert.equal(result.recommended.savingsMinutes, 10);
  assert.equal(result.baseline.advisories.length, 1);
  assert.equal(result.alternatives[0].advisories.length, 0);
});
test("partial feeds, old reference and stale alerts suppress route-switch recommendations", async () => {
  for (const [net, snap] of [
    [network, { ...snapshot, missing: ["l"] }],
    [{ ...network, validThrough: "1960-01-01" }, snapshot],
    [network, { ...snapshot, alerts: { ...snapshot.alerts, stale: true } }],
  ]) {
    const result = await checkCommute(net, commute, snap);
    assert.equal(result.recommended, null);
    assert.equal(result.reason, "incomplete-data");
  }
});
test("unchanged official advisories remain usable after a recent successful retrieval", async () => {
  const unchanged = { ...snapshot.alerts, timestamp: 200 };
  const result = await checkCommute(network, commute, { ...snapshot, alerts: unchanged });
  assert.equal(result.alertsFresh, true);
  assert.equal(result.advisories.length, 1);
  assert.ok(notificationFor(commute, result, snapshot.now));
  // A fresh HTTP check is not enough when the cache reports upstream failure.
  for (const patch of [{ stale: true }, { fetchedAt: 819000 }, { fetchedAt: 1031000 }, { fetchedAt: null }, { timestamp: 1031 }]) {
    const bad = { ...unchanged, ...patch };
    assert.equal(alertsRecentlyChecked(bad, snapshot.now), false);
    const unavailable = await checkCommute(network, commute, { ...snapshot, alerts: bad });
    assert.equal(unavailable.recommended, null);
    assert.equal(notificationFor(commute, unavailable, snapshot.now), null);
  }
});
test("notification never treats unavailable alerts as an all-clear or invents an incident", () => {
  assert.equal(
    notificationFor(commute, { alertsFresh: false, baseline: normal }, 1000),
    null,
  );
  assert.equal(
    notificationFor(
      commute,
      { alertsFresh: true, baseline: { ...normal, advisories: [] } },
      1000,
    ),
    null,
  );
  const n = notificationFor(
    commute,
    { alertsFresh: true, baseline: normal },
    1000,
  );
  assert.ok(n.payload.url.startsWith("/commutes?open="));
  assert.equal(n.payload.expiresAt, 1120);
  assert.ok(!n.payload.body.includes("Work"));
});
test("cross-origin mutation and nonconstant cron tokens are rejected", () => {
  const prev = process.env.APP_ORIGIN;
  process.env.APP_ORIGIN = "https://streetcode.example";
  assert.equal(
    trustedMutation(
      new Request("https://streetcode.example/api", {
        headers: { origin: "https://evil.example" },
      }),
    ),
    false,
  );
  assert.equal(
    trustedMutation(
      new Request("https://streetcode.example/api", {
        headers: { origin: "https://streetcode.example" },
      }),
    ),
    true,
  );
  if (prev === undefined) delete process.env.APP_ORIGIN;
  else process.env.APP_ORIGIN = prev;
  const secret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = "a".repeat(32);
  assert.equal(
    cronAuthorized(
      new Request("https://x", {
        headers: { authorization: "Bearer " + "a".repeat(32) },
      }),
    ),
    true,
  );
  assert.equal(
    cronAuthorized(
      new Request("https://x", { headers: { authorization: "Bearer bad" } }),
    ),
    false,
  );
  if (secret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = secret;
});
test("push endpoint validation blocks SSRF and malformed keys", () => {
  const keys = {
    p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString(
      "base64url",
    ),
    auth: Buffer.alloc(16).toString("base64url"),
  };
  assert.ok(
    validateSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/123",
      keys,
    }),
  );
  for (const endpoint of [
    "http://localhost/a",
    "https://127.0.0.1/a",
    "https://fcm.googleapis.com.evil.test/a",
    "https://fcm.googleapis.com:8443/a",
  ])
    assert.throws(() => validateSubscription({ endpoint, keys }));
  assert.throws(() =>
    validateSubscription({
      endpoint: "https://fcm.googleapis.com/a",
      keys: { p256dh: "x", auth: "x" },
    }),
  );
  assert.notEqual(hashToken("a"), hashToken("b"));
});
test("JSON request reader bounds untrusted payloads", async () => {
  await assert.rejects(
    smallJSON(
      new Request("https://x", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "x".repeat(21000),
      }),
    ),
    /too large/,
  );
});
test("Postgres schema enforces device isolation, duplicate suppression, cooldown, lease and deletion", async () => {
  const db = new PGlite();
  await db.exec(
    await readFile(
      new URL("../migrations/001_commutes.sql", import.meta.url),
      "utf8",
    ),
  );
  try {
    const store = createStore(db);
    await store.save("one", [commute], { endpoint: "a" });
    await store.save("two", [], { endpoint: "b" });
    assert.equal((await store.get("two")).commutes.length, 0);
    assert.equal(await store.get("unknown"), null);
    assert.equal(await store.acquire("worker1"), true);
    assert.equal(await store.acquire("worker2"), false);
    assert.equal(await store.claim("one", "notice"), true);
    assert.equal(await store.claim("one", "notice"), false);
    await store.sent("one");
    assert.equal(await store.claim("one", "different"), false);
    await store.release("worker1", "ok");
    assert.equal(await store.acquire("worker2"), true);
    await store.release("worker2", "ok");
    await store.remove("one");
    assert.equal(await store.get("one"), null);
    assert.equal(
      (await db.query("SELECT * FROM sc_deliveries")).rows.length,
      0,
    );
    assert.ok(await store.get("two"));
  } finally {
    await db.close();
  }
});
test("worker filters quiet hours, deduplicates and deletes expired push subscriptions", async () => {
  const db = new PGlite();
  await db.exec(
    await readFile(
      new URL("../migrations/001_commutes.sql", import.meta.url),
      "utf8",
    ),
  );
  try {
    const store = createStore(db);
    await store.save("one", [commute], { endpoint: "a" });
    let count = 0;
    const opts = {
      store,
      network,
      clock: () => Date.parse("2026-12-07T13:20:00Z"),
      snapshot: async () => ({
        alerts: { timestamp: Date.parse("2026-12-07T13:20:00Z") / 1000, fetchedAt: Date.parse("2026-12-07T13:20:00Z"), alerts: [advisory] },
      }),
      check: async () => ({ alertsFresh: true, baseline: normal }),
      send: async () => {
        count++;
      },
    };
    await runMonitor({
      ...opts,
      clock: () => Date.parse("2026-12-07T20:00:00Z"),
    });
    assert.equal(count, 0);
    await runMonitor(opts);
    await runMonitor(opts);
    assert.equal(count, 1);
    await store.save("expired", [commute], { endpoint: "b" });
    await runMonitor({
      ...opts,
      send: async () => {
        throw Object.assign(Error("gone"), { statusCode: 410 });
      },
    });
    assert.equal((await store.get("expired")).subscription, null);
  } finally {
    await db.close();
  }
});

test("proxy reconstruction preserves same-host requests without trusting forwarded origins", () => {
  const previous = process.env.APP_ORIGIN;
  delete process.env.APP_ORIGIN;
  try {
    assert.equal(
      trustedMutation(
        new Request("http://localhost:3000/api", {
          headers: { host: "public.example", origin: "https://public.example" },
        }),
      ),
      true,
    );
    assert.equal(
      trustedMutation(
        new Request("http://localhost:3000/api", {
          headers: {
            host: "public.example",
            origin: "https://evil.example",
            "x-forwarded-host": "evil.example",
          },
        }),
      ),
      false,
    );
    assert.equal(
      trustedMutation(
        new Request("http://localhost:3000/api", {
          headers: {
            host: "public.example",
            origin: "https://public.example",
            "sec-fetch-site": "cross-site",
          },
        }),
      ),
      false,
    );
  } finally {
    if (previous !== undefined) process.env.APP_ORIGIN = previous;
  }
});
test("official notices still match saved lines when train predictions are absent", async () => {
  const result = await checkCommute(network, commute, {
    ...snapshot,
    available: [],
    missing: ["bdfm"],
  });
  assert.equal(result.baseline, null);
  assert.equal(result.recommended, null);
  assert.equal(result.advisories[0].id, "alert1");
  const notice = notificationFor(commute, result, 1000);
  assert.ok(notice);
  assert.ok(!notice.payload.body.includes("minutes earlier"));
});

test("missing trip direction conservatively retains a route advisory", () => {
  assert.equal(
    alertMatchesLeg(
      { selectors: [{ route: "F", directionId: 1 }] },
      { ...leg, directionId: null },
    ),
    true,
  );
});

test("push worker always displays a safe notice and never repeats expired route advice", async () => {
  const listeners = {};
  const shown = [];
  const opened = [];
  const now = Date.now();
  const context = vm.createContext({
    URL,
    Date,
    self: {
      location: { origin: "https://streetcode.example" },
      addEventListener: (name, fn) => (listeners[name] = fn),
      registration: {
        showNotification: async (title, options) =>
          shown.push({ title, options }),
      },
      clients: {
        matchAll: async () => [],
        openWindow: async (url) => opened.push(url),
      },
    },
  });
  vm.runInContext(
    await readFile(new URL("../public/sw.js", import.meta.url), "utf8"),
    context,
  );
  const emit = async (data) => {
    let task;
    listeners.push({
      data: { json: () => data },
      waitUntil: (p) => (task = p),
    });
    await task;
  };
  await emit({ expiresAt: now / 1000 - 1, url: "/commutes" });
  await emit({ expiresAt: now / 1000 + 60, url: "https://evil.example" });
  await emit({ expiresAt: now / 1000 + 60, url: "http://[" });
  await emit(null);
  assert.equal(shown.length, 4);
  for (const notice of shown) {
    assert.equal(notice.title, "StreetCode NYC");
    assert.match(notice.options.body, /fresh check/);
    assert.equal(notice.options.data.url, "https://streetcode.example/commutes");
  }
  await emit({
    expiresAt: now / 1000 + 60,
    url: "/commutes?open=sample",
    title: "MTA update",
  });
  assert.equal(shown.length, 5);
  let task;
  listeners.notificationclick({
    notification: { close() {}, data: shown[4].options.data },
    waitUntil: (p) => (task = p),
  });
  await task;
  assert.equal(opened[0], "https://streetcode.example/commutes?open=sample");
});

test("real web-push package encrypts and signs a notification without sending it", () => {
  const client = createECDH("prime256v1");
  client.generateKeys();
  const subscription = {
    endpoint: "https://fcm.googleapis.com/fcm/send/offline-test",
    keys: {
      p256dh: client.getPublicKey().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  };
  validateSubscription(subscription);
  const vapid = generateVAPIDKeys();
  const request = generateRequestDetails(
    subscription,
    JSON.stringify({ title: "Test", expiresAt: 1000 }),
    {
      TTL: 120,
      vapidDetails: { subject: "mailto:admin@example.com", ...vapid },
    },
  );
  assert.equal(request.method, "POST");
  assert.ok(request.body.length > 0);
  assert.equal(request.headers["Content-Encoding"], "aes128gcm");
  assert.match(request.headers.Authorization, /^vapid /);
});
