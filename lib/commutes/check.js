import { allArrivals, alerts, elevatorStatus } from "../transit/service.js";
import { planTrips } from "../transit/raptor.js";
import { baseRoute } from "../transit/routes.js";
import {
  compareOptions,
  optionKey,
  relevantAlerts,
  alertMatchesLeg,
  periodOverlaps,
} from "./model.js";

export async function liveSnapshot(now = Math.floor(Date.now() / 1000)) {
  const [trains, advisory] = await Promise.allSettled([
    allArrivals(now),
    alerts(),
  ]);
  return {
    now,
    available: trains.status === "fulfilled" ? trains.value.available : [],
    missing: trains.status === "fulfilled" ? trains.value.missing : ["all"],
    alerts: advisory.status === "fulfilled" ? advisory.value : null,
  };
}
export async function checkCommute(network, commute, snapshot) {
  const { now, available, missing } = snapshot;
  const alertsFresh =
    !!snapshot.alerts &&
    !snapshot.alerts.stale &&
    now - snapshot.alerts.timestamp <= 180 &&
    snapshot.alerts.timestamp <= now + 30;
  let allowed,
    accessFresh = true;
  if (commute.stepFree) {
    try {
      const access = await elevatorStatus();
      allowed = access.allowed;
      accessFresh = !access.stale;
    } catch {
      accessFresh = false;
    }
  }
  const options = {
    from: commute.from,
    to: commute.to,
    now,
    boardingSeconds: commute.readyIn * 60,
    scope: "complex",
    allowed,
  };
  const run = (routes, exclude = "") => {
    if (!available.length || !accessFresh)
      return { found: false, options: [], legs: [] };
    const feeds = available.map((f) => ({
      ...f,
      arrivals: f.arrivals.filter(
        (a) =>
          (!routes?.length || routes.includes(baseRoute(a.route))) &&
          baseRoute(a.route) !== exclude,
      ),
    }));
    return planTrips(network, feeds, options);
  };
  const regular = run(commute.preferredRoutes);
  const main = regular.options?.[0] || (regular.found ? regular : null);
  const annotate = (o) => ({
    ...o,
    advisories: alertsFresh
      ? relevantAlerts(snapshot.alerts.alerts, o, now)
      : [],
  });
  const baseline = main ? annotate(main) : null;
  const candidates = [...(run().options || [])];
  // Show genuinely different lines as well as the fastest/fewer-change Pareto set.
  const used = [
    ...new Set(
      (main?.legs || [])
        .filter((l) => l.kind === "ride")
        .map((l) => baseRoute(l.route)),
    ),
  ];
  for (const route of used.slice(0, 3))
    candidates.push(...(run(undefined, route).options || []));
  const seen = new Set(baseline ? [optionKey(baseline)] : []);
  const alternatives = candidates
    .filter((o) => {
      const key = optionKey(o);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .map(annotate)
    .sort((a, b) => a.arrival - b.arrival)
    .slice(0, 3);
  const referenceExpired =
    !!network.validThrough &&
    network.validThrough <
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(now * 1000));
  // Even if predictions disappear entirely, official route-wide notices must
  // still reach riders. Without a live itinerary, use saved lines and endpoint
  // stations conservatively; do not invent intermediate stops or a direction.
  const fallbackRoutes = commute.preferredRoutes.length
    ? commute.preferredRoutes
    : network.stations.find((s) => s.id === commute.from)?.routes || [];
  const advisories =
    baseline?.advisories ||
    (alertsFresh
      ? snapshot.alerts.alerts.filter(
          (a) =>
            periodOverlaps(a, now, now + 3600) &&
            fallbackRoutes.some((route) =>
              alertMatchesLeg(a, {
                kind: "ride",
                route,
                from: commute.from,
                to: commute.to,
                stops: [],
              }),
            ),
        )
      : []);
  const complete =
    !missing.length && alertsFresh && accessFresh && !referenceExpired;
  const comparison = compareOptions(baseline, alternatives, { complete });
  return {
    checkedAt: now,
    baseline,
    alternatives,
    advisories,
    ...comparison,
    missingFeeds: missing,
    alertsFresh,
    accessFresh,
    referenceExpired,
    timestamp: available.length
      ? Math.min(...available.map((f) => f.timestamp))
      : null,
    note: "Predicted station-to-station trips for leaving now. Includes platform time, waiting and transfers. Street walking is not included.",
  };
}
