import { MAX_COMMUTES, validateCommute } from "./model.js";

/** Notification-service availability must not hide locally saved route checks.
 * Keep settings read-only if device ownership/subscription state is unknown. */
export async function loadCommuteContext(load, signal) {
  const [network, config, device] = await Promise.allSettled([
    load("/subway-map.json", { signal }),
    load("/api/commutes/config", { signal }),
    load("/api/commutes/device", { signal }),
  ]);
  if (network.status !== "fulfilled") throw network.reason;
  if (!Array.isArray(network.value?.stations) || !Array.isArray(network.value?.complexes)) throw Error("Station reference is unavailable.");
  const settings = device.status === "fulfilled" ? device.value : null;
  let deviceReady = typeof settings?.subscribed === "boolean" && Array.isArray(settings?.commutes);
  let commutes = [];
  if (deviceReady) {
    const recovered = readLocalCommutes(JSON.stringify(settings.commutes), network.value);
    // Never replace a local backup with an invalid server snapshot.
    deviceReady = !recovered.hadInvalid;
    commutes = recovered.commutes;
  }
  return {
    network: network.value,
    config: config.status === "fulfilled" ? config.value : { available: false, monitorRunning: false },
    device: deviceReady ? { ...settings, commutes } : { subscribed: false, commutes: [] },
    deviceReady,
  };
}

/** Recover valid local trips individually: one damaged entry cannot erase the rest. */
export function readLocalCommutes(serialized, network) {
  let value;
  try { value = JSON.parse(serialized || "[]"); }
  catch { return { commutes: [], hadInvalid: true }; }
  if (!Array.isArray(value)) return { commutes: [], hadInvalid: true };
  const commutes = [], seen = new Set();
  let hadInvalid = value.length > MAX_COMMUTES;
  for (const item of value) {
    try {
      const clean = validateCommute(item, network);
      if (seen.has(clean.id)) { hadInvalid = true; continue; }
      seen.add(clean.id);
      if (commutes.length < MAX_COMMUTES) commutes.push(clean);
    } catch { hadInvalid = true; }
  }
  return { commutes, hadInvalid };
}
