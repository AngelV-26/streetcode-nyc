import { baseRoute, parentStop } from "../transit/routes.js";

export const MAX_COMMUTES = 5;
const routePattern = /^(?:[1-7]|[A-GJLMNQRWZ]|GS|FS|H|SI)$/;
export function validateCommute(value, network) {
  const ids = new Set(network.stations.map((s) => s.id));
  if (
    !value ||
    !ids.has(value.from) ||
    !ids.has(value.to) ||
    value.from === value.to
  )
    throw Error("Choose two different stations.");
  const name = String(value.name || "").trim();
  if (!name || name.length > 50)
    throw Error("Give your commute a name of 1–50 characters.");
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(value.id || ""))
    throw Error("Invalid commute identifier.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value.departureTime || ""))
    throw Error("Choose a departure time.");
  if (
    !Array.isArray(value.days) ||
    !value.days.length ||
    value.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
  )
    throw Error("Choose at least one day.");
  if (
    !Number.isInteger(value.readyIn) ||
    value.readyIn < 1 ||
    value.readyIn > 30
  )
    throw Error("Choose 1–30 minutes to reach the platform.");
  if (!Array.isArray(value.preferredRoutes))
    throw Error("Choose valid subway lines.");
  const preferredRoutes = [
    ...new Set((value.preferredRoutes || []).map(baseRoute)),
  ];
  if (
    !Array.isArray(value.preferredRoutes) ||
    preferredRoutes.length > 6 ||
    preferredRoutes.some((r) => !routePattern.test(r))
  )
    throw Error("Choose valid subway lines.");
  return {
    id: value.id,
    name,
    from: value.from,
    to: value.to,
    days: [...new Set(value.days)].sort(),
    departureTime: value.departureTime,
    readyIn: value.readyIn,
    preferredRoutes,
    enabled: value.enabled === true,
    stepFree: value.stepFree === true,
  };
}
/** Fixed New York wall-clock windows automatically follow EST/EDT. */
export function watchWindow(commute, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    parts.weekday,
  );
  const current = Number(parts.hour) * 60 + Number(parts.minute);
  const [h, m] = commute.departureTime.split(":").map(Number);
  const target = h * 60 + m;
  // Test adjacent local days so a 00:05 commute starts watching the night before.
  for (const shift of [-1, 0, 1]) {
    const scheduledDay = (day + shift + 7) % 7;
    const difference = current - (target + shift * 1440);
    if (
      commute.enabled &&
      commute.days.includes(scheduledDay) &&
      difference >= -15 &&
      difference <= 30
    )
      return true;
  }
  return false;
}
export function periodOverlaps(alert, start, end) {
  if (alert.periods?.length)
    return alert.periods.some(
      (p) => (!p.start || p.start <= end) && (!p.end || p.end > start),
    );
  return (
    alert.active === true ||
    (alert.start != null && alert.start <= end && alert.start >= start)
  );
}
/** GTFS selectors are ORed; fields within one selector are ANDed. */
export function alertMatchesLeg(alert, leg) {
  if (leg.kind !== "ride") return false;
  const stops = new Set(
    [leg.from, leg.to, ...(leg.stops || [])].map(parentStop),
  );
  const direction = /[NS]$/.exec(leg.fromStop || "")?.[0];
  const selectors = alert.selectors?.length
    ? alert.selectors
    : [{ routes: alert.routes || [], stops: alert.stops || [] }];
  return selectors.some((s) => {
    if (s.agency && !["MTASBWY", "MTASIR"].includes(s.agency)) return false;
    const routes = s.routes || (s.route ? [s.route] : []);
    if (
      routes.length &&
      !routes.some((r) => baseRoute(r) === baseRoute(leg.route))
    )
      return false;
    const ids = s.stops || (s.stop ? [s.stop] : []);
    if (
      ids.length &&
      !ids.some(
        (id) =>
          stops.has(parentStop(id)) &&
          (!/[NS]$/.test(id) || !direction || id.endsWith(direction)),
      )
    )
      return false;
    // Unknown direction is a possible match, never an all-clear. This keeps
    // direction-specific advisories from making an unverified alternate look safe.
    if (
      s.directionId != null &&
      leg.directionId != null &&
      leg.directionId !== s.directionId
    )
      return false;
    if (s.trip && s.trip !== leg.tripId) return false;
    return true;
  });
}
export function relevantAlerts(alerts, option, now) {
  if (!option?.found) return [];
  return alerts.filter((a) =>
    option.legs.some(
      (l) =>
        alertMatchesLeg(a, l) &&
        periodOverlaps(
          a,
          Math.max(now, l.departure || now),
          l.arrival || option.arrival || now + 3600,
        ),
    ),
  );
}
export const optionKey = (option) =>
  option.legs
    .filter((l) => l.kind === "ride")
    .map((l) => `${l.route}:${l.from}:${l.to}`)
    .join("|");
export function compareOptions(
  baseline,
  alternatives,
  { complete = true, minSavings = 5 } = {},
) {
  if (!baseline?.found) return { recommended: null, reason: "no-baseline" };
  const eligible = alternatives.filter(
    (o) => o.found && o.arrival < baseline.arrival && !o.advisories?.length,
  );
  const best = eligible.sort((a, b) => a.arrival - b.arrival)[0];
  if (!complete) return { recommended: null, reason: "incomplete-data" };
  const savings = best ? Math.floor((baseline.arrival - best.arrival) / 60) : 0;
  return best && savings >= minSavings
    ? {
        recommended: { ...best, savingsMinutes: savings },
        reason: "earlier-arrival",
      }
    : { recommended: null, reason: "no-clear-benefit" };
}
