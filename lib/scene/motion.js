/**
 * A display estimate along a bounded, feed-supported segment. This module does
 * not infer future trips, departures, speed, or GPS from static timetables.
 * Coordinates are [longitude, latitude], times are Unix seconds.
 * @typedef {{path:number[][], departureTime:number, arrivalTime:number, expiresAt:number}} Motion
 * @typedef {{id:string, lat:number, lon:number, bearing?:number, timestamp?:number, positionSource:string, motion?:Motion}} Vehicle
 */

/** @type {WeakMap<Motion, {lengths:number[], total:number, scale:number}>} */
const preparedPaths = new WeakMap();

/** @param {Vehicle} vehicle */
export function vehicleExpiry(vehicle) {
  const deadlines = [];
  if (Number.isFinite(vehicle.timestamp) && Number(vehicle.timestamp) > 0)
    deadlines.push(Number(vehicle.timestamp) + (vehicle.positionSource === "estimated" ? 90 : 180));
  if (vehicle.motion) deadlines.push(vehicle.motion.expiresAt, vehicle.motion.arrivalTime);
  return Math.min(Infinity, ...deadlines.filter(Number.isFinite));
}

/** Preserve the visible position while paused, but never preserve expired data.
 * @template {{lat:number,lon:number,bearing:number,moving:boolean,visible:boolean}} T
 * @param {T} live @param {T|undefined} previous @param {boolean} animate
 */
export function displayPose(live, previous, animate) {
  return !live.visible || animate || !previous || !previous.visible
    ? live
    : { ...previous, moving: live.moving };
}

/** @param {Vehicle} vehicle @param {number} now */
export function vehiclePose(vehicle, now) {
  const fallback = { lat: vehicle.lat, lon: vehicle.lon, bearing: vehicle.bearing ?? 0, moving: false, visible: true };
  if (now >= vehicleExpiry(vehicle)) return { ...fallback, visible: false };
  const m = vehicle.motion;
  if (!m) return fallback;
  if (![now, m.departureTime, m.arrivalTime, m.expiresAt].every(Number.isFinite) ||
      m.arrivalTime <= m.departureTime || !Array.isArray(m.path) || m.path.length < 2 ||
      m.path.some(p => !Array.isArray(p) || p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])))
    return fallback;
  // Remove expired motion rather than letting a convincing animation outlive
  // its evidence. A fresh feed can supply the next stop-to-stop segment.
  if (now >= m.expiresAt || now >= m.arrivalTime) return { ...fallback, visible: false };
  if (now < m.departureTime) return fallback;
  const progress = Math.max(0, Math.min(1, (now - m.departureTime) / (m.arrivalTime - m.departureTime)));
  let prepared = preparedPaths.get(m);
  if (!prepared) {
    const scale = Math.cos(m.path[0][1] * Math.PI / 180);
    const lengths = [];
    let total = 0;
    for (let i = 1; i < m.path.length; i++) {
      const length = Math.hypot((m.path[i][0] - m.path[i - 1][0]) * scale, m.path[i][1] - m.path[i - 1][1]);
      lengths.push(length);
      total += length;
    }
    prepared = { lengths, total, scale };
    preparedPaths.set(m, prepared);
  }
  const { total, scale, lengths } = prepared;
  if (!total) return fallback;
  let remaining = total * progress;
  for (let i = 1; i < m.path.length; i++) {
    const a = m.path[i - 1], b = m.path[i];
    const dx = (b[0] - a[0]) * scale, dy = b[1] - a[1];
    const length = lengths[i - 1];
    if (remaining <= length || i === m.path.length - 1) {
      const t = length ? Math.max(0, Math.min(1, remaining / length)) : 0;
      return {
        lon: a[0] + (b[0] - a[0]) * t,
        lat: a[1] + (b[1] - a[1]) * t,
        bearing: (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360,
        moving: now < m.arrivalTime && now < m.expiresAt,
        visible: true,
      };
    }
    remaining -= length;
  }
  return fallback;
}

/** Stable cap: favor the selected train, then the trains closest to this view.
 * @template {Vehicle} T
 * @param {T[]} vehicles @param {string|null|undefined} selectedId
 * @param {{lon:number,lat:number}} center @param {number} limit
 */
export function boundedFleet(vehicles, selectedId, center, limit = 240) {
  const distance = v => ((v.lon - center.lon) * .76) ** 2 + (v.lat - center.lat) ** 2;
  return [...vehicles].sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId) || distance(a) - distance(b) || a.id.localeCompare(b.id)).slice(0, Math.max(0, limit));
}
