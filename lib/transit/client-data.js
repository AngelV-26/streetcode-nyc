const strings = (value) =>
  Array.isArray(value) && value.every((item) => typeof item === "string");
const coordinates = (value) =>
  Array.isArray(value) &&
  value.every(
    (point) =>
      Array.isArray(point) &&
      point.length >= 2 &&
      Number.isFinite(point[0]) &&
      Number.isFinite(point[1]),
  );
const station = (value) =>
  value &&
  typeof value.id === "string" &&
  typeof value.name === "string" &&
  Number.isFinite(value.lat) &&
  Number.isFinite(value.lon) &&
  strings(value.routes);

/** Reject incomplete downloads before they reach SVG geometry or search controls. */
export function readMapNetwork(value) {
  const valid =
    value &&
    Array.isArray(value.stations) &&
    value.stations.length > 0 &&
    value.stations.every((s) => station(s) && typeof s.complex === "string") &&
    Array.isArray(value.complexes) &&
    value.complexes.length > 0 &&
    value.complexes.every(
      (s) => station(s) && strings(s.stations) && s.stations.length > 0,
    ) &&
    Array.isArray(value.routes) &&
    value.routes.every(
      (r) =>
        r &&
        typeof r.id === "string" &&
        typeof r.color === "string" &&
        Array.isArray(r.paths) &&
        r.paths.every(coordinates),
    ) &&
    Array.isArray(value.land) &&
    value.land.every(
      (land) =>
        land &&
        typeof land.name === "string" &&
        Array.isArray(land.polygons) &&
        land.polygons.every(coordinates),
    );
  if (!valid)
    throw Error(
      "The subway map could not be read. Please try loading it again.",
    );
  return value;
}

export function readArrivalSnapshot(value) {
  if (
    !value ||
    !Number.isFinite(value.timestamp) ||
    (value.stops !== undefined && !strings(value.stops)) ||
    !Array.isArray(value.arrivals) ||
    value.arrivals.some(
      (a) =>
        !a ||
        typeof a.stopId !== "string" ||
        typeof a.route !== "string" ||
        typeof a.trip !== "string" ||
        !Number.isFinite(a.time) ||
        (a.departure != null && !Number.isFinite(a.departure)),
    )
  )
    throw Error(
      "The arrival response could not be read. Retrying automatically.",
    );
  return value;
}

export function readAlertSnapshot(value) {
  if (
    !value ||
    !Number.isFinite(value.timestamp) ||
    !Array.isArray(value.alerts) ||
    value.alerts.some(
      (a) =>
        !a ||
        typeof a.id !== "string" ||
        typeof a.title !== "string" ||
        !strings(a.routes) ||
        !strings(a.stops),
    )
  )
    throw Error(
      "The service advisory response could not be read. Retrying automatically.",
    );
  return value;
}

/** Predictions can expire while a request is in flight or a device is asleep. */
export function tripIsStale(result, now) {
  return (
    !!result &&
    (!Number.isFinite(result.timestamp) ||
      !Number.isFinite(result.checkedAt) ||
      now - result.timestamp > 90 ||
      now - result.checkedAt > 90 ||
      result.timestamp > now + 30 ||
      result.checkedAt > now + 30)
  );
}

/** Use the service's New York calendar day, including daylight saving time. */
export function referenceExpired(validThrough, now = Date.now()) {
  if (!validThrough) return false;
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(now));
  return validThrough < day;
}
