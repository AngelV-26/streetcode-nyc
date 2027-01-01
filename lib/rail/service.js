import { decodeRailFeed } from './decode.js';
import { railCatalog, knownRailSystem } from './catalog.js';

export const RAIL_FEEDS = Object.freeze({
  lirr:'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/lirr%2Fgtfs-lirr',
  mnr:'https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/mnr%2Fgtfs-mnr',
});
const MAX_FEED_AGE = 120;
const MAX_CLOCK_SKEW = 30;
const CACHE_MS = 25_000;
const MAX_BYTES = 8_000_000;

async function readBounded(response) {
  const declared = Number(response.headers.get('content-length'));
  if (declared > MAX_BYTES) throw Error('Railroad feed exceeds size limit');
  if (!response.body) throw Error('Empty railroad response');
  const reader = response.body.getReader(), chunks = [];
  let length = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      length += value.length;
      if (length > MAX_BYTES) { await reader.cancel(); throw Error('Railroad feed exceeds size limit'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  return bytes;
}

/** A dated vehicle must never inherit another service day's trip. When a
 * descriptor omits the date/time, only an unambiguous matching trip is joined. */
function liveTripForVehicle(vehicle, tripsById) {
  const candidates = (tripsById.get(vehicle.tripId) || []).filter(trip =>
    (!vehicle.startDate || vehicle.startDate === trip.startDate)
    && (!vehicle.startTime || vehicle.startTime === trip.startTime)
    && (!vehicle.routeId || !trip.routeId || vehicle.routeId === trip.routeId));
  return candidates.length === 1 ? candidates[0] : null;
}
function staticTripFor(system, trip, catalog) {
  if (!trip) return null;
  const exact = catalog.trips.get(trip.tripId);
  if (exact && (!trip.routeId || exact.routeId === trip.routeId)) return exact;
  const numbered = system === 'mnr' ? catalog.byNumber?.get(trip.entityId) : null;
  return numbered && numbered.routeId === trip.routeId ? numbered : null;
}
const cleanTerminus = name => String(name || '').replace(/\s*\(Bus\)$/i,'').trim();
function terminalStation(trip, staticTrip, catalog) {
  if (staticTrip?.destination) {
    const name = cleanTerminus(staticTrip.destination);
    const matches = catalog.stationIdsByName?.get(name)
      || [...catalog.stations.values()].filter(station => station.name === name).map(station => station.id);
    if (matches.length === 1) return matches[0];
  }
  // GTFS can publish a partial sequence. Without a known timetable endpoint,
  // retain the conservative behavior of not advertising its last stop to board.
  return trip.lastStop?.stationId || trip.stops.at(-1)?.stationId || null;
}

/** Upcoming events belong to one resolved live service instance. A train may
 * already be dwelling at a stop, so a past arrival must not hide its still
 * upcoming departure. Terminal arrivals are useful here, unlike on a board. */
function upcomingStopsForVehicle(trip, terminal, catalog, nowSeconds, predictionTimestamp) {
  if (!trip) return [];
  const stops = [], seen = new Set();
  for (const stop of trip.stops) {
    const station = catalog.stations.get(stop.stationId);
    if (!station) continue;
    const arrivalTime = Number.isSafeInteger(stop.arrivalTime) ? stop.arrivalTime : null;
    const departureTime = Number.isSafeInteger(stop.departureTime) ? stop.departureTime : null;
    const arrivalUpcoming = arrivalTime !== null && arrivalTime >= nowSeconds;
    const time = arrivalUpcoming ? arrivalTime : departureTime;
    if (time === null || time < nowSeconds || time > nowSeconds + 7200) continue;
    const key = stop.stationId + ':' + (stop.sequence ?? time);
    if (seen.has(key)) continue;
    seen.add(key);
    stops.push({stationId:stop.stationId,stationName:station.name,time,arrivalTime,departureTime,
      event:arrivalUpcoming ? 'arrival' : 'departure',
      atStation:arrivalTime !== null && arrivalTime <= nowSeconds && departureTime !== null && departureTime >= nowSeconds,
      track:stop.track,delaySeconds:stop.delaySeconds,trainStatus:stop.trainStatus,
      sequence:stop.sequence,terminal:stop.stationId === terminal,predictionTimestamp});
  }
  // Preserve GTFS stop order (the decoder sorts known stop sequences). Sorting
  // by ETA could put a later stop first when an upstream prediction is noisy.
  return stops.slice(0,8);
}

/** Normalize on every request, so cached departures cannot linger after departure. */
export function normalizeRailSnapshot(system, decoded, fetchedAt, nowSeconds, stationId, refreshFailed = false, catalog = railCatalog[system]) {
  const ageSeconds = Math.max(0, nowSeconds-decoded.sourceTimestamp);
  const future = decoded.sourceTimestamp-nowSeconds > MAX_CLOCK_SKEW;
  const stale = refreshFailed || future || ageSeconds > MAX_FEED_AGE;
  const metadata = {system,status:stale ? 'stale' : 'live',source:RAIL_FEEDS[system],
    sourceTimestamp:decoded.sourceTimestamp,fetchedAt,ageSeconds,refreshSeconds:30,
    stationId:stationId || null,error:stale ? (refreshFailed ? 'The MTA feed could not be refreshed. Live departures and train positions are temporarily hidden.' : 'The MTA feed is out of date. Live departures and train positions are temporarily hidden.') : null};
  if (stale) return {...metadata,departures:[],vehicles:[],omittedStaleVehicles:decoded.vehicles.length};
  const tripLookup = new Map();
  for (const trip of decoded.trips) {
    if (!tripLookup.has(trip.tripId)) tripLookup.set(trip.tripId,[]);
    tripLookup.get(trip.tripId).push(trip);
  }
  const departures = [], unique = new Set();
  for (const trip of decoded.trips) {
    const staticTrip = staticTripFor(system,trip,catalog);
    const routeId = trip.routeId || staticTrip?.routeId || '';
    const route = catalog.routes.get(routeId);
    const terminal = terminalStation(trip,staticTrip,catalog);
    const destination = staticTrip?.destination || catalog.stations.get(terminal)?.name || 'Destination not provided';
    for (const stop of trip.stops) {
      // A terminating train is an arrival, not a boarding opportunity. Some
      // providers populate both arrival and departure at the final stop.
      if (stop.stationId === terminal) continue;
      if (stationId && stop.stationId !== stationId) continue;
      if (!catalog.stations.has(stop.stationId) || !Number.isSafeInteger(stop.time) || stop.time < nowSeconds || stop.time > nowSeconds+7200) continue;
      const key = trip.tripId+':'+trip.startDate+':'+(trip.startTime || '')+':'+stop.stationId+':'+(stop.sequence ?? stop.time);
      if (unique.has(key)) continue;
      unique.add(key);
      departures.push({tripId:trip.tripId,startDate:trip.startDate,startTime:trip.startTime,
        trainNumber:staticTrip?.trainNumber || (system === 'mnr' ? trip.entityId : null),
        routeId,routeName:route?.name || 'Rail service',routeColor:route?.color || '#747474',destination,
        destinationSource:staticTrip?.destination ? 'static-headsign' : terminal ? 'last-predicted-stop' : 'unavailable',
        mode:/\(Bus\)$/i.test(destination) ? 'replacement-bus' : 'rail',
        stationId:stop.stationId,stationName:catalog.stations.get(stop.stationId).name,
        time:stop.time,arrivalTime:stop.arrivalTime,departureTime:stop.departureTime,
        delaySeconds:stop.delaySeconds,track:stop.track,trainStatus:stop.trainStatus});
    }
  }
  departures.sort((a,b)=>a.time-b.time || a.tripId.localeCompare(b.tripId));
  const freshVehicles = decoded.vehicles.filter(vehicle => nowSeconds-vehicle.timestamp <= MAX_FEED_AGE && vehicle.timestamp-nowSeconds <= MAX_CLOCK_SKEW);
  const vehicles = freshVehicles.map(vehicle => {
    const liveTrip = liveTripForVehicle(vehicle,tripLookup);
    const staticTrip = staticTripFor(system,liveTrip || vehicle,catalog);
    const routeId = vehicle.routeId || liveTrip?.routeId || staticTrip?.routeId || '';
    const route = catalog.routes.get(routeId);
    const terminal = liveTrip ? terminalStation(liveTrip,staticTrip,catalog) : null;
    const upcomingStops = upcomingStopsForVehicle(liveTrip,terminal,catalog,nowSeconds,decoded.sourceTimestamp);
    return {...vehicle,trainNumber:staticTrip?.trainNumber || (system === 'mnr' ? liveTrip?.entityId || null : null),routeId,routeName:route?.name || 'Rail service',routeColor:route?.color || '#747474',
      destination:staticTrip?.destination || catalog.stations.get(terminal)?.name || 'Destination not provided',
      destinationSource:staticTrip?.destination ? 'static-headsign' : terminal ? 'last-predicted-stop' : 'unavailable',
      nextStop:upcomingStops[0] || null,upcomingStops};
  });
  return {...metadata,departures:departures.slice(0,stationId ? 100 : 3000),vehicles,
    omittedStaleVehicles:decoded.vehicles.length-freshVehicles.length};
}

/** Separate injectable store for deterministic tests; production shares one
 * two-feed cache per Node process and coalesces simultaneous browser requests. */
export function createRailService({fetchImpl=globalThis.fetch,now=Date.now,catalog=railCatalog,store={cache:new Map(),pending:new Map()}} = {}) {
  const {cache,pending} = store;
  async function load(system) {
    const old = cache.get(system), time = now();
    if (old && !old.refreshFailed && time-old.fetchedAt < CACHE_MS) return old;
    if (pending.has(system)) return pending.get(system);
    // Start in a microtask so even a synchronously throwing fetch adapter is
    // registered before finally clears it; otherwise a resolved failure can
    // remain in pending forever and prevent all future retries.
    const promise = Promise.resolve().then(async()=> {
      try {
        const response = await fetchImpl(RAIL_FEEDS[system],{signal:AbortSignal.timeout(10_000),cache:'no-store',headers:{Accept:'application/x-protobuf'}});
        if (!response.ok) throw Error('MTA HTTP '+response.status);
        const decoded = decodeRailFeed(await readBounded(response));
        const fresh = {decoded,fetchedAt:now(),refreshFailed:false};
        cache.set(system,fresh); return fresh;
      } catch {
        // Failed reads are also briefly cached to avoid hammering the provider.
        const failed = {decoded:old?.decoded || null,fetchedAt:old?.fetchedAt || null,refreshFailed:true,retryAfter:now()+10_000};
        cache.set(system,failed); return failed;
      } finally { pending.delete(system); }
    });
    pending.set(system,promise); return promise;
  }
  /** @param {string} system @param {string|null} [stationId] */
  async function getRailSnapshot(system,stationId=null) {
    if (!knownRailSystem(system)) throw Error('Unknown railroad');
    if (stationId !== null && !catalog[system].stations.has(stationId)) throw Error('Unknown railroad station');
    const previous = cache.get(system);
    const snapshot = previous?.refreshFailed && previous.retryAfter > now() ? previous : await load(system);
    if (!snapshot.decoded) return {system,status:'unavailable',source:RAIL_FEEDS[system],sourceTimestamp:null,
      fetchedAt:null,ageSeconds:null,refreshSeconds:30,stationId,error:'MTA live data is temporarily unavailable. Please try again shortly.',departures:[],vehicles:[],omittedStaleVehicles:0};
    return normalizeRailSnapshot(system,snapshot.decoded,snapshot.fetchedAt,Math.floor(now()/1000),stationId,snapshot.refreshFailed,catalog[system]);
  }
  return getRailSnapshot;
}
// Share data rather than the function: Next may rebundle a route during hot
// reload, and retaining an old function would retain outdated validation logic.
const sharedStore = (globalThis.__streetcodeRailCache ??= {cache:new Map(),pending:new Map()});
export const getRailSnapshot = createRailService({store:sharedStore});
