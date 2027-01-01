const text = (value) => typeof value === "string";
const named = (value) => text(value) && value.length > 0;
const strings = (value) => Array.isArray(value) && value.every(text);
const optionalText = (value) => value == null || text(value);
const optionalNumber = (value) => value == null || Number.isFinite(value);
const timestamp = (value) =>
  Number.isSafeInteger(value) && value > 0 && value < 8_640_000_000_000;
const coordinate = (lat, lon) =>
  Number.isFinite(lat) &&
  Number.isFinite(lon) &&
  Math.abs(lat) <= 90 &&
  Math.abs(lon) <= 180;
const distinctIds = (items) =>
  new Set(items.map((item) => item.id)).size === items.length;

/** Catalog validation happens once, before station search or Three.js uses it. */
export function readStationCatalog(value) {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.some(
      (s) =>
        !s ||
        !named(s.id) ||
        !named(s.name) ||
        !coordinate(s.lat, s.lon) ||
        (s.routes !== undefined && !strings(s.routes)),
    ) ||
    !distinctIds(value)
  )
    throw Error(
      "The station list could not be read. Reload the page to try again.",
    );
  return value;
}

export function readRailCatalog(value) {
  for (const system of ["lirr", "mnr"]) {
    const catalog = value?.systems?.[system];
    if (!catalog) throw Error("The railroad station list could not be read.");
    readStationCatalog(catalog.stations);
    if (
      !Array.isArray(catalog.routes) ||
      catalog.routes.some(
        (route) =>
          !route ||
          !named(route.id) ||
          !named(route.name) ||
          !/^#[0-9a-f]{6}$/i.test(route.color),
      ) ||
      !distinctIds(catalog.routes)
    )
      throw Error("The railroad lines could not be read.");
  }
  return value;
}

function validDeparture(value, stationId) {
  return (
    value &&
    named(value.tripId) &&
    value.stationId === stationId &&
    text(value.routeId) &&
    named(value.routeName) &&
    named(value.destination) &&
    timestamp(value.time) &&
    (value.departure == null || timestamp(value.departure)) &&
    [
      value.startDate,
      value.startTime,
      value.trainNumber,
      value.mode,
      value.track,
    ].every(optionalText) &&
    optionalNumber(value.delaySeconds)
  );
}

function validStop(value) {
  return (
    value &&
    named(value.stationId) &&
    named(value.stationName) &&
    timestamp(value.time) &&
    timestamp(value.predictionTimestamp) &&
    ["arrival", "departure"].includes(value.event) &&
    optionalText(value.track) &&
    optionalNumber(value.delaySeconds) &&
    (value.terminal == null || typeof value.terminal === "boolean")
  );
}

function validMotion(value, sourceTimestamp) {
  return value && Array.isArray(value.path) && value.path.length >= 2 &&
    value.path.length <= 512 && value.path.every(point =>
      Array.isArray(point) && point.length === 2 && coordinate(point[1], point[0])) &&
    [value.departureTime, value.arrivalTime, value.expiresAt].every(timestamp) &&
    value.departureTime < value.arrivalTime &&
    value.departureTime < sourceTimestamp + 90 &&
    value.expiresAt > value.departureTime &&
    value.expiresAt <= value.arrivalTime && value.expiresAt <= sourceTimestamp + 90;
}

function validVehicle(value, system) {
  return (
    value &&
    named(value.id) &&
    coordinate(value.lat, value.lon) &&
    (system === "subway"
      ? value.positionSource === "estimated" &&
        ["Estimated between stops", "At reported stop"].includes(value.positionLabel) &&
        (value.positionLabel === "Estimated between stops"
          ? validMotion(value.motion, value.timestamp)
          : value.motion == null)
      : value.positionSource === "reported" && value.motion == null) &&
    timestamp(value.timestamp) &&
    optionalNumber(value.bearing) &&
    [
      value.tripId,
      value.startDate,
      value.startTime,
      value.trainNumber,
      value.routeId,
      value.routeName,
      value.destination,
      value.timestampSource,
    ].every(optionalText) &&
    (value.upcomingStops === undefined ||
      (Array.isArray(value.upcomingStops) &&
        value.upcomingStops.every(validStop)))
  );
}

/** Never let a wrong-system response or invalid coordinate become a live marker.
 * The view retains its previous board on rejection and clearly reports failure. */
export function readRegionalBoard(value, { system, stationId, direction }) {
  const live = ["live", "partial"].includes(value?.status);
  if (
    !value ||
    value.system !== system ||
    value.stationId !== stationId ||
    (system === "subway" && value.direction !== direction) ||
    !["live", "partial", "stale", "unavailable"].includes(value.status) ||
    (live
      ? !timestamp(value.sourceTimestamp)
      : value.sourceTimestamp !== null && !timestamp(value.sourceTimestamp)) ||
    !optionalNumber(value.fetchedAt) ||
    !optionalNumber(value.ageSeconds) ||
    !optionalText(value.error) ||
    !Array.isArray(value.departures) ||
    !value.departures.every((d) => validDeparture(d, stationId)) ||
    !Array.isArray(value.vehicles) ||
    !value.vehicles.every(v => validVehicle(v, system)) ||
    !distinctIds(value.vehicles)
  )
    throw Error(
      "This live update could not be verified. We’ll check again shortly.",
    );
  return value;
}

/** The city layer refreshes independently: a slow map must not delay arrivals. */
export function readSubwayMap(value) {
  if (!value || value.system !== "subway" ||
      !["live", "partial", "unavailable"].includes(value.mapStatus) ||
      (value.mapStatus === "unavailable" ? value.mapSourceTimestamp !== null && !timestamp(value.mapSourceTimestamp) : !timestamp(value.mapSourceTimestamp)) ||
      !strings(value.mapMissingFeeds) || !Array.isArray(value.vehicles) ||
      value.vehicles.length > 640 || !value.vehicles.every(v => validVehicle(v, "subway")) ||
      !distinctIds(value.vehicles))
    throw Error("The live map could not verify this update. Your station arrivals are still available.");
  return value;
}
