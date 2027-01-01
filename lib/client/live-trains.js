/** Match a departure to exactly one reported vehicle, never by train number alone. */
export function vehicleForDeparture(departure, vehicles) {
  if (!departure?.tripId || !Array.isArray(vehicles)) return null;
  const matches = vehicles.filter(
    (vehicle) =>
      vehicle.tripId === departure.tripId &&
      (!departure.startDate || vehicle.startDate === departure.startDate) &&
      (!departure.startTime || vehicle.startTime === departure.startTime),
  );
  return matches.length === 1 ? matches[0] : null;
}

/** Prefer trains predicted to call at the selected station, then the next fresh stop. */
export function featuredVehicles(vehicles, stationId, now, limit = 8) {
  const freshStop = (stop) =>
    Number.isFinite(stop.time) &&
    stop.time >= now &&
    Number.isFinite(stop.predictionTimestamp) &&
    now - stop.predictionTimestamp <= 120 &&
    stop.predictionTimestamp <= now + 30;
  const next = (vehicle) => (vehicle.upcomingStops || []).find(freshStop);
  const serves = (vehicle) =>
    (vehicle.upcomingStops || []).some(
      (stop) => stop.stationId === stationId && freshStop(stop),
    );
  return [...vehicles]
    .sort(
      (a, b) =>
        Number(serves(b)) - Number(serves(a)) ||
        (next(a)?.time ?? Infinity) - (next(b)?.time ?? Infinity) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, limit);
}
