import { createHash, randomUUID } from "node:crypto";
import * as webpush from "web-push";
import { watchWindow } from "./model.js";
import { liveSnapshot, checkCommute } from "./check.js";
import { validateSubscription } from "./security.js";
export async function sendPush(subscription, payload) {
  validateSubscription(subscription); // Revalidate stored endpoints before outbound HTTP.
  return webpush.sendNotification(subscription, JSON.stringify(payload), {
    TTL: 120,
    urgency: "normal",
    timeout: 6000,
    vapidDetails: {
      subject: process.env.VAPID_SUBJECT,
      publicKey: process.env.VAPID_PUBLIC_KEY,
      privateKey: process.env.VAPID_PRIVATE_KEY,
    },
  });
}
export function notificationFor(commute, result, now) {
  if (
    !result.alertsFresh ||
    !(result.advisories || result.baseline?.advisories)?.length
  )
    return null;
  const alerts = result.advisories || result.baseline.advisories;
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now * 1000));
  const fingerprint = createHash("sha256")
    .update(
      JSON.stringify([
        commute.id,
        day,
        alerts.map((a) => [a.id, a.title, a.description]).sort(),
      ]),
    )
    .digest("hex");
  const title = "MTA update for your commute";
  const body = result.recommended
    ? `Leaving now, a different route may arrive about ${result.recommended.savingsMinutes} minutes earlier. Open to compare with the MTA advisory.`
    : "MTA has a service advisory affecting a route in your saved commute. Open to review it and check alternatives.";
  return {
    fingerprint,
    payload: {
      title,
      body,
      tag: "commute-" + commute.id,
      url: "/commutes?open=" + encodeURIComponent(commute.id),
      expiresAt: now + 120,
    },
  };
}
/** Bounded, opt-in worker. One lease prevents overlapping scheduler invocations. */
export async function runMonitor({
  store,
  network,
  snapshot = liveSnapshot,
  check = checkCommute,
  send = sendPush,
  clock = () => Date.now(),
}) {
  const owner = randomUUID();
  if (!(await store.acquire(owner))) return { status: "busy" };
  const start = clock();
  let sent = 0,
    checked = 0,
    failed = 0,
    status = "ok";
  try {
    await store.clean();
    const batch = await store.batch();
    const due = batch.filter((d) =>
      d.commutes.some((c) => watchWindow(c, new Date(start))),
    );
    const data = due.length ? await snapshot(Math.floor(start / 1000)) : null;
    if (
      data &&
      (!data.alerts ||
        data.alerts.stale ||
        Math.floor(start / 1000) - data.alerts.timestamp > 180)
    )
      status = "feed-unavailable";
    devices: for (const device of batch) {
      if (clock() - start > 45000) {
        status = "partial";
        break;
      }
      await store.checked(device.token_hash);
      checked++;
      for (const commute of device.commutes) {
        if (clock() - start > 45000) {
          status = "partial";
          break devices;
        }
        if (!watchWindow(commute, new Date(start))) continue;
        const result = await check(network, commute, data);
        const notice = notificationFor(
          commute,
          result,
          Math.floor(clock() / 1000),
        );
        if (
          !notice ||
          !(await store.claim(device.token_hash, notice.fingerprint))
        )
          continue;
        try {
          await send(device.subscription, notice.payload);
          await store.sent(device.token_hash);
          sent++;
        } catch (e) {
          failed++;
          if (e.statusCode === 404 || e.statusCode === 410)
            await store.disable(device.token_hash);
          else await store.retry(device.token_hash, notice.fingerprint);
        }
        break; // At most one notification per device per run; DB adds a 15-minute cooldown.
      }
    }
    if (failed) status = "delivery-errors";
    return { status, checked, sent, failed };
  } catch {
    status = "error";
    throw Error("Commute monitor could not complete.");
  } finally {
    await store.release(owner, status);
  }
}
