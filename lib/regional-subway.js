import { baseRoute, parentStop } from "./transit/routes.js";
import { fields } from "./transit/feed.js";

// The arrival board does not invent GPS positions. The optional map layer below
// separately exposes bounded estimates with their evidence and expiry time.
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

const MAX_AGE = 90;
const MAX_VEHICLES = 640;
const first = (message, id) => message.get(id)?.[0];
const nested = (message, id) => {
  const raw = first(message, id);
  return raw instanceof Uint8Array ? fields(raw) : new Map();
};
const string = (message, id) => {
  const raw = first(message, id);
  return raw instanceof Uint8Array ? new TextDecoder().decode(raw) : "";
};
const number = (message, id) => {
  const raw = first(message, id);
  return typeof raw === "bigint" && raw <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(raw) : null;
};
const positiveTime = (value) => Number.isSafeInteger(value) && value > 0;
const freshAt = (timestamp, now) => positiveTime(timestamp) && now - timestamp >= -30 && now - timestamp <= MAX_AGE;
const tripKey = (trip) => `${trip.routeId}:${trip.tripId}:${trip.startDate}`;

/** Retain past stop events for the map without changing the arrivals decoder.
 * A subway VehiclePosition stop observation is not a latitude/longitude fix.
 */
export function decodeSubwayMapFeed(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > 4_000_000) throw Error("Invalid subway map feed");
  const root = fields(bytes), header = nested(root, 1);
  const timestamp = number(header, 3);
  if (!["1.0", "2.0"].includes(string(header, 1)) || !positiveTime(timestamp) || number(header, 2) === 1)
    throw Error("Unsupported subway map header");
  const trips = [], observations = [], cancellations = [];
  const identity = (descriptor) => ({
    tripId: string(descriptor, 1), startDate: string(descriptor, 3), routeId: string(descriptor, 5),
  });
  for (const raw of root.get(2) || []) {
    if (!(raw instanceof Uint8Array)) continue;
    const entity = fields(raw);
    if (number(entity, 2) === 1) continue;
    const update = nested(entity, 3), descriptor = nested(update, 1);
    const trip = identity(descriptor);
    if ([3, 7].includes(number(descriptor, 4))) {
      cancellations.push(trip);
      continue;
    }
    if (trip.tripId && trip.routeId) {
      const allStops = [];
      for (const rawStop of update.get(2) || []) {
        if (!(rawStop instanceof Uint8Array)) continue;
        const stop = fields(rawStop), stopId = string(stop, 4);
        if (!stopId || !/[NS]$/.test(stopId)) continue;
        const arrival = number(nested(stop, 2), 2), departure = number(nested(stop, 3), 2);
        allStops.push({ stopId, arrival, departure, sequence: number(stop, 1), relationship: number(stop, 5) });
      }
      if (allStops.every((s) => s.sequence !== null)) allStops.sort((a, b) => a.sequence - b.sequence);
      trips.push({ ...trip, terminal: allStops.at(-1)?.stopId || "",
        stops: allStops.filter((s) => ![1, 2].includes(s.relationship)
          && positiveTime(s.arrival ?? s.departure) && positiveTime(s.departure ?? s.arrival)) });
    }
    const vehicle = nested(entity, 4), vehicleTrip = nested(vehicle, 1);
    const observed = identity(vehicleTrip);
    if ([3, 7].includes(number(vehicleTrip, 4))) {
      cancellations.push(observed);
      continue;
    }
    const observedAt = number(vehicle, 5), stopId = string(vehicle, 7);
    if (observed.tripId && observed.routeId && stopId && positiveTime(observedAt))
      observations.push({ ...observed, timestamp: observedAt, stopId, status: number(vehicle, 4) });
  }
  const canceled = (trip) => cancellations.some((c) => c.tripId === trip.tripId
    && (!c.startDate || !trip.startDate || c.startDate === trip.startDate));
  return { timestamp, trips: trips.filter((t) => !canceled(t)), observations: observations.filter((o) => !canceled(o)) };
}

// Local metric approximation is sufficient to project onto NYC GTFS shapes.
// It is never used to calculate a rider's route or travel-time prediction.
const xy = ([lon, lat]) => [lon * 84_000, lat * 111_200];
const distance = (a, b) => {
  const [ax, ay] = xy(a), [bx, by] = xy(b);
  return Math.hypot(ax - bx, ay - by);
};
function project(point, path) {
  const [px, py] = xy(point);
  let closest = null;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = xy(path[i]), [bx, by] = xy(path[i + 1]);
    const dx = bx - ax, dy = by - ay, size = dx * dx + dy * dy;
    if (!size) continue;
    const fraction = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / size));
    const error = Math.hypot(px - ax - fraction * dx, py - ay - fraction * dy);
    if (!closest || error < closest.error) closest = { index: i, fraction, error,
      point: [path[i][0] + fraction * (path[i + 1][0] - path[i][0]), path[i][1] + fraction * (path[i + 1][1] - path[i][1])] };
  }
  return closest;
}

const shapeCaches = new WeakMap();
/** Follow an existing GTFS shape between station projections, never a straight
 * shortcut over land/water. Ambiguous or implausible geometry is omitted.
 */
export function subwaySegment(mapData, routeId, from, to) {
  let cache = shapeCaches.get(mapData);
  if (!cache) { cache = new Map(); shapeCaches.set(mapData, cache); }
  const key = `${routeId}:${from.id}:${to.id}`;
  if (cache.has(key)) return cache.get(key);
  const a = [from.lon, from.lat], b = [to.lon, to.lat];
  const direct = distance(a, b);
  let best = null;
  const exact = mapData.routes.find((r) => r.id === routeId);
  const route = exact || mapData.routes.find((r) => r.id === baseRoute(routeId));
  for (const shape of route?.paths || []) {
    if (!Array.isArray(shape) || shape.length < 2) continue;
    const start = project(a, shape), end = project(b, shape);
    if (!start || !end || start.error > 180 || end.error > 180) continue;
    const reverse = start.index + start.fraction > end.index + end.fraction;
    const low = reverse ? end : start, high = reverse ? start : end;
    const path = [low.point, ...shape.slice(low.index + 1, high.index + 1), high.point]
      .filter((point, i, points) => !i || point[0] !== points[i - 1][0] || point[1] !== points[i - 1][1]);
    if (reverse) path.reverse();
    const length = path.slice(1).reduce((sum, point, i) => sum + distance(path[i], point), 0);
    if (length < 20 || length > 25_000 || length > direct * 4 + 1_000 || path.length > 240) continue;
    const score = length + (start.error + end.error) * 10;
    if (!best || score < best.score) best = { path, length, score };
  }
  // A bounded static cache avoids re-projecting the same station pairs for
  // hundreds of trains, and prevents an unbounded growth across service days.
  if (cache.size >= 5_000) cache.clear();
  const result = best ? { path: best.path, length: best.length } : null;
  cache.set(key, result);
  return result;
}

function positionOnPath(path, progress) {
  const lengths = path.slice(1).map((point, i) => distance(path[i], point));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  let remaining = total * Math.max(0, Math.min(1, progress));
  for (let i = 0; i < lengths.length; i++) {
    if (remaining <= lengths[i] || i === lengths.length - 1) {
      const fraction = lengths[i] ? remaining / lengths[i] : 0;
      const lon = path[i][0] + (path[i + 1][0] - path[i][0]) * fraction;
      const lat = path[i][1] + (path[i + 1][1] - path[i][1]) * fraction;
      const [x1, y1] = xy(path[i]), [x2, y2] = xy(path[i + 1]);
      return { lon, lat, bearing: (Math.atan2(x2 - x1, y2 - y1) * 180 / Math.PI + 360) % 360 };
    }
    remaining -= lengths[i];
  }
  return { lon: path[0][0], lat: path[0][1], bearing: 0 };
}

/** Build only supported positions. Past/future stop predictions bound movement;
 * an explicit STOPPED_AT observation may anchor a stationary train. A future
 * stop prediction alone is not enough to put a train somewhere on the map.
 * `history` stores one fresh trip snapshot, not passenger or location data.
 */
export function subwayMapVehicles(decoded, mapData, { now, feedId = "subway", history = new Map() }) {
  if (!freshAt(decoded.timestamp, now)) return [];
  const stations = new Map(mapData.stations.map((s) => [s.id, s]));
  const observations = new Map();
  for (const observed of decoded.observations || []) {
    if (!freshAt(observed.timestamp, now)) continue;
    const key = tripKey(observed), old = observations.get(key);
    if (!old || observed.timestamp > old.timestamp) observations.set(key, observed);
  }
  const vehicles = [];
  for (const trip of decoded.trips) {
    const key = `${feedId}:${tripKey(trip)}`;
    const observation = observations.get(tripKey(trip));
    const old = history.get(key);
    const stops = [...trip.stops];
    // When the current feed drops a passed stop, one recent earlier snapshot
    // can supply the boundary. Never use an older prediction for a stop that is
    // still present (which could have been delayed), or after a service day reset.
    const previous = old && old.timestamp < decoded.timestamp ? old
      : old?.timestamp === decoded.timestamp ? old.previous : null;
    if (previous && now - previous.timestamp <= MAX_AGE && stops.length) {
      const ids = new Set(stops.map((s) => s.stopId));
      const candidate = previous.stops.filter((s) => !ids.has(s.stopId) && (s.departure ?? s.arrival) <= now
        && now - (s.departure ?? s.arrival) <= 180 && s.stopId.slice(-1) === stops[0].stopId.slice(-1)).at(-1);
      if (candidate && (stops[0].arrival ?? stops[0].departure) > now) stops.unshift(candidate);
    }
    if (!old || decoded.timestamp > old.timestamp)
      history.set(key, { timestamp: decoded.timestamp, stops: trip.stops,
        previous: old ? { timestamp: old.timestamp, stops: old.stops } : null });
    const destination = stations.get(parentStop(trip.terminal))?.name || "Check train destination";
    const upcomingStops = trip.stops.filter((s) => (s.departure ?? s.arrival) >= now
      && (s.arrival ?? s.departure) <= now + 3600 && stations.has(parentStop(s.stopId))).slice(0, 8).map((s) => {
      const departing = s.arrival === null || s.arrival < now;
      return { stationId: parentStop(s.stopId), stationName: stations.get(parentStop(s.stopId)).name,
        time: departing ? s.departure ?? s.arrival : s.arrival, predictionTimestamp: decoded.timestamp,
        event: departing ? "departure" : "arrival", terminal: s.stopId === trip.terminal };
    });
    const base = { id: `subway:${key}`, tripId: trip.tripId, startDate: trip.startDate,
      routeId: trip.routeId, routeName: `${trip.routeId} train`, destination,
      timestamp: decoded.timestamp, timestampSource: "feed", positionSource: "estimated",
      upcomingStops, nextStop: upcomingStops[0] || null };
    const observedStation = observation?.status === 1 ? stations.get(parentStop(observation.stopId)) : null;
    if (observedStation) {
      const currentIndex = trip.stops.findIndex((s) => s.stopId === observation.stopId);
      const next = trip.stops.slice(Math.max(0, currentIndex + 1))
        .find((s) => parentStop(s.stopId) !== observedStation.id && stations.has(parentStop(s.stopId)));
      const nextStation = next ? stations.get(parentStop(next.stopId)) : null;
      const departingShape = nextStation ? subwaySegment(mapData, trip.routeId, observedStation, nextStation) : null;
      const heading = departingShape ? positionOnPath(departingShape.path, 0).bearing : undefined;
      vehicles.push({ ...base, timestamp: Math.min(decoded.timestamp, observation.timestamp),
        timestampSource: "stop observation", positionLabel: "At reported stop",
        lat: observedStation.lat, lon: observedStation.lon, bearing: heading, stationId: observedStation.id });
      continue;
    }
    for (let i = 0; i < stops.length - 1; i++) {
      const start = stops[i], end = stops[i + 1];
      const departureTime = start.departure ?? start.arrival, arrivalTime = end.arrival ?? end.departure;
      if (!(departureTime <= now && now < arrivalTime) || arrivalTime - departureTime > 1_200
        || arrivalTime - departureTime < 5 || start.stopId.slice(-1) !== end.stopId.slice(-1)) continue;
      const from = stations.get(parentStop(start.stopId)), to = stations.get(parentStop(end.stopId));
      if (!from || !to || from.id === to.id) continue;
      const segment = subwaySegment(mapData, trip.routeId, from, to);
      if (!segment || segment.length / (arrivalTime - departureTime) > 45) continue;
      const motion = { path: segment.path, departureTime, arrivalTime, expiresAt: Math.min(arrivalTime, decoded.timestamp + MAX_AGE) };
      vehicles.push({ ...base, ...positionOnPath(motion.path, (now - departureTime) / (arrivalTime - departureTime)),
        positionLabel: "Estimated between stops", motion });
      break;
    }
  }
  for (const [key, value] of history) if (now - value.timestamp > MAX_AGE) history.delete(key);
  // Duplicate TripUpdates should not cause ambiguous marker identity.
  return [...new Map(vehicles.map((v) => [v.id, v])).values()].slice(0, MAX_VEHICLES);
}

/** Optional whole-network layer. `loadRawFeed` uses the same coalesced cache as
 * normal arrivals, so map and board requests share the eight upstream feeds.
 */
export async function subwayMap({ mapData, loadRawFeed, clock = Date.now, history = new Map() }) {
  const ids = Object.keys(FEED_LINES);
  const results = await Promise.allSettled(ids.map((id) => Promise.resolve().then(() => loadRawFeed(id))));
  const now = Math.floor(clock() / 1000), vehicles = [], missingFeeds = [], timestamps = [];
  for (let i = 0; i < results.length; i++) {
    try {
      const result = results[i];
      if (result.status !== "fulfilled" || result.value?.stale) throw Error("Feed unavailable");
      const decoded = decodeSubwayMapFeed(result.value.bytes);
      if (!freshAt(decoded.timestamp, now)) throw Error("Stale map source");
      timestamps.push(decoded.timestamp);
      vehicles.push(...subwayMapVehicles(decoded, mapData, { now, feedId: ids[i], history }));
    } catch { missingFeeds.push(ids[i]); }
  }
  return { vehicles: vehicles.slice(0, MAX_VEHICLES), mapStatus: !timestamps.length ? "unavailable" : missingFeeds.length ? "partial" : "live",
    mapSourceTimestamp: timestamps.length ? Math.min(...timestamps) : null, mapMissingFeeds: missingFeeds,
    mapPositionNote: "Subway positions are estimates from MTA stop updates, not GPS. Only trips with enough fresh information are shown." };
}

/** Cache normalized map snapshots separately from station arrivals. Concurrent
 * visitors share decoding as well as upstream requests. Every response prunes
 * expired motion; a cached map is never permission to animate past its evidence.
 */
export function createSubwayMapLoader({ mapData, loadRawFeed, clock = Date.now, ttl = 25_000 }) {
  const history = new Map();
  let snapshot = null, checkedAt = 0, pending = null;
  const current = (value) => {
    const now = Math.floor(clock() / 1000);
    if (!freshAt(value.mapSourceTimestamp, now)) return { ...value, vehicles: [], mapStatus: "unavailable" };
    return { ...value, vehicles: value.vehicles.filter((v) => freshAt(v.timestamp, now)
      && (!v.motion || v.motion.expiresAt > now)) };
  };
  return async () => {
    const age = clock() - checkedAt;
    const freshFor = snapshot?.mapStatus === "unavailable" ? Math.min(ttl, 5_000) : ttl;
    if (snapshot && age >= 0 && age < freshFor) return current(snapshot);
    if (!pending) pending = subwayMap({ mapData, loadRawFeed, clock, history })
      .then((value) => { snapshot = value; checkedAt = clock(); return value; })
      .finally(() => { pending = null; });
    return current(await pending);
  };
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
