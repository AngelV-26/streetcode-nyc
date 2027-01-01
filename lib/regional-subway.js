import { baseRoute, parentStop } from "./transit/routes.js";

// The normalized regional board deliberately has no subway vehicle positions.
// Underground stop predictions are not GPS coordinates.
const FEED_LINES = {
  numbered: new Set("1 2 3 4 5 6 7 GS".split(" ")),
  ace: new Set("A C E H".split(" ")),
  bdfm: new Set("B D F M FS".split(" ")),
  g: new Set(["G"]),
  jz: new Set(["J", "Z"]),
  l: new Set(["L"]),
  nqrw: new Set("N Q R W".split(" ")),
  si: new Set(["SI"]),
};

export function stationFeeds(station) {
  const routes = new Set((Array.isArray(station.routes) ? station.routes : []).map(baseRoute));
  return Object.entries(FEED_LINES)
    .filter(([, lines]) => [...routes].some((line) => lines.has(line)))
    .map(([feed]) => feed);
}

export function validateBoardRequest(stationId, direction, stations) {
  if (typeof stationId !== "string" || !/^[A-Z0-9]{2,5}$/.test(stationId))
    throw new Error("Choose a valid subway station.");
  const station = stations.find((s) => s.id === stationId);
  if (!station) throw new Error("That subway station was not found.");
  if (direction !== "N" && direction !== "S")
    throw new Error("Choose northbound or southbound.");
  return station;
}

/**
 * One normalized board, with independent freshness checks for each feed.
 * `loadFeed` is injected so failure, cache-age and mixed-feed cases can be tested
 * without making live requests. Timestamps are seconds; fetchedAt is milliseconds.
 */
export async function subwayBoard({ station, direction, stations, loadFeed, now = undefined, clock = Date.now }) {
  const feedIds = stationFeeds(station);
  const results = await Promise.allSettled(feedIds.map((feed) => Promise.resolve().then(() => loadFeed(feed))));
  // Slow upstream requests can cross the freshness or departure deadline.
  // Evaluate once after they settle, using an injectable clock for regression tests.
  const checkedAt = clock();
  const currentTime = now ?? Math.floor(checkedAt / 1000);
  const sources = [], fresh = [], missingFeeds = [];
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    if (result.status === "rejected") {
      missingFeeds.push(feedIds[i]);
      continue;
    }
    const data = result.value;
    if (!data || !Number.isSafeInteger(data.timestamp) || data.timestamp <= 0) {
      missingFeeds.push(feedIds[i]);
      continue;
    }
    sources.push(data);
    const age = currentTime - data.timestamp;
    if (!data.stale && Number.isFinite(age) && age >= -30 && age <= 90 && Array.isArray(data.arrivals)) fresh.push(data);
    else missingFeeds.push(feedIds[i]);
  }
  const names = new Map(stations.map((s) => [s.id, s.name]));
  const seen = new Set();
  const departures = fresh.flatMap((data) => data.arrivals)
    .filter((arrival) => arrival && typeof arrival.stopId === 'string' && typeof arrival.trip === 'string'
      && typeof arrival.route === 'string' && arrival.route.length > 0)
    .filter((arrival) => parentStop(arrival.stopId) === station.id && arrival.stopId.endsWith(direction))
    .filter((arrival) => Number.isSafeInteger(arrival.time) && Number.isSafeInteger(arrival.departure ?? arrival.time)
      && (arrival.departure ?? arrival.time) >= currentTime && arrival.time <= currentTime + 3600)
    .sort((a, b) => a.time - b.time)
    .filter((arrival) => {
      const key = `${arrival.trip}:${arrival.startDate || ""}:${arrival.stopId}:${arrival.time}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 20)
    .map((arrival) => ({
      tripId: arrival.trip,
      routeId: arrival.route,
      routeName: `${arrival.route} train`,
      destination: names.get(parentStop(arrival.dest)) || "Check train destination",
      stationId: station.id,
      stopId: arrival.stopId,
      time: arrival.time,
      departure: arrival.departure ?? arrival.time,
    }));
  const sourceTimestamp = fresh.length ? Math.min(...fresh.map((s) => s.timestamp))
    : sources.length ? Math.max(...sources.map((s) => s.timestamp)) : null;
  const status = fresh.length ? missingFeeds.length ? "partial" : "live" : sources.length ? "stale" : "unavailable";
  return {
    system: "subway", stationId: station.id, stationName: station.name, direction, status,
    sourceTimestamp, ageSeconds: sourceTimestamp === null ? null : Math.max(0, currentTime - sourceTimestamp),
    fetchedAt: checkedAt, departures, vehicles: [], missingFeeds,
    error: status === "partial" ? "Some lines are temporarily unavailable. Only fresh predictions are shown."
      : status === "stale" ? "The MTA update is too old to show reliable departure times. We will check again shortly."
      : status === "unavailable" ? "We could not reach the MTA feeds. We will check again shortly." : null,
  };
}
