/** Bounded read-only GTFS-Realtime decoder, including railroad track updates.
 * Official fields: github.com/google/transit/blob/master/gtfs-realtime/proto/
 * gtfs-realtime.proto and MTA's linked gtfs-realtime-MTARR.proto (extension 1005).
 * Unlike the subway inspector, this retains fixed32 latitude/longitude floats.
 */
export function protobufFields(bytes) {
  if (!(bytes instanceof Uint8Array)) throw Error('Invalid protobuf bytes');
  const output = new Map();
  let offset = 0;
  function varint() {
    let result = 0n;
    for (let i = 0; i < 10; i++) {
      if (offset >= bytes.length) throw Error('Truncated protobuf varint');
      const byte = bytes[offset++];
      if (i === 9 && byte > 1) throw Error('Protobuf varint overflow');
      result |= BigInt(byte & 127) << BigInt(i * 7);
      if (!(byte & 128)) return result;
    }
    throw Error('Invalid protobuf varint');
  }
  while (offset < bytes.length) {
    const tag = Number(varint());
    const field = tag >>> 3, wire = tag & 7;
    if (!field || tag > 0xffffffff) throw Error('Invalid protobuf field');
    let value;
    if (wire === 0) value = varint();
    else if (wire === 2) {
      const length = Number(varint());
      if (!Number.isSafeInteger(length) || length > bytes.length-offset) throw Error('Truncated protobuf message');
      value = bytes.subarray(offset, offset + length); offset += length;
    } else if (wire === 5 || wire === 1) {
      const size = wire === 5 ? 4 : 8;
      if (offset + size > bytes.length) throw Error('Truncated protobuf float');
      const view = new DataView(bytes.buffer, bytes.byteOffset+offset, size);
      value = wire === 5 ? view.getFloat32(0,true) : view.getFloat64(0,true);
      offset += size;
    } else throw Error('Unsupported protobuf wire type');
    if (!output.has(field)) output.set(field, []);
    output.get(field).push(value);
  }
  return output;
}
const first = (message, key) => message.get(key)?.[0];
const nested = (message, key) => {
  const value = first(message,key);
  return value instanceof Uint8Array ? protobufFields(value) : new Map();
};
const text = (message, key) => {
  const value = first(message,key);
  return value instanceof Uint8Array ? new TextDecoder().decode(value) : '';
};
const number = (message, key) => {
  const value = first(message,key);
  if (typeof value === 'bigint') return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};
const signed32 = (message,key) => {
  const value = first(message,key);
  return typeof value === 'bigint' ? Number(BigInt.asIntN(32,value)) : null;
};
const canceled = (descriptor) => [3,7].includes(number(descriptor,4));
const identity = (descriptor) => ({
  tripId:text(descriptor,1),startDate:text(descriptor,3),startTime:text(descriptor,2),
});
const withinCancellation = (trip, cancellation) => trip.tripId === cancellation.tripId
  && (!cancellation.startDate || !trip.startDate || trip.startDate === cancellation.startDate)
  && (!cancellation.startTime || !trip.startTime || trip.startTime === cancellation.startTime);

export function decodeRailFeed(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > 8_000_000) throw Error('Invalid or oversized railroad feed');
  const root = protobufFields(bytes), header = nested(root,1);
  const version = text(header,1), sourceTimestamp = number(header,3);
  // Metro-North currently advertises the legacy version string '1'.
  if (!['1','1.0','2.0'].includes(version) || !Number.isSafeInteger(sourceTimestamp) || sourceTimestamp <= 0) throw Error('Missing supported GTFS-Realtime header');
  if (number(header,2) === 1) throw Error('Differential railroad feeds are not supported');
  const trips = [], vehicles = [], cancellations = [];
  for (const raw of root.get(2) || []) {
    if (!(raw instanceof Uint8Array)) throw Error('Invalid feed entity');
    const entity = protobufFields(raw);
    if (number(entity,2) === 1) continue;
    const entityId = text(entity,1), update = nested(entity,3), descriptor = nested(update,1);
    const tripId = text(descriptor,1);
    if (canceled(descriptor)) {
      if (tripId) cancellations.push(identity(descriptor));
      continue;
    }
    let trip = null;
    if (update.size && tripId) {
      const allStops = [];
      for (const rawStop of update.get(2) || []) {
        if (!(rawStop instanceof Uint8Array)) continue;
        const stop = protobufFields(rawStop), stationId = text(stop,4);
        if (!stationId) continue;
        const arrival = nested(stop,2), departure = nested(stop,3), extension = nested(stop,1005);
        const departureTime = number(departure,2), arrivalTime = number(arrival,2);
        allStops.push({stationId, relationship:number(stop,5), sequence:number(stop,1), time:departureTime ?? arrivalTime,
          arrivalTime, departureTime, delaySeconds:signed32(departure,1) ?? signed32(arrival,1),
          track:text(extension,1) || null, trainStatus:text(extension,2) || null});
      }
      // Some providers omit stop_sequence; preserve the provider's order then.
      if (allStops.every(s => s.sequence !== null)) allStops.sort((a,b) => a.sequence-b.sequence);
      // Preserve the endpoint even if it has NO_DATA; otherwise the preceding
      // boardable station would incorrectly become the trip's terminus.
      const lastStop = allStops.at(-1);
      const stops = allStops.filter(s => ![1,2].includes(s.relationship));
      trip = {...identity(descriptor),entityId,routeId:text(descriptor,5),directionId:number(descriptor,6),
        lastStop:lastStop ? {stationId:lastStop.stationId,sequence:lastStop.sequence} : null,stops};
      trips.push(trip);
    }
    const vehicle = nested(entity,4), vehicleTrip = nested(vehicle,1), position = nested(vehicle,2);
    if (!vehicle.size || !position.size || canceled(vehicleTrip)) continue;
    const lat = number(position,1), lon = number(position,2), bearing = number(position,3);
    // Bound to the NY metropolitan service area. Reject zero placeholders.
    if (lat === null || lon === null || lat < 40 || lat > 43 || lon < -75 || lon > -71) continue;
    const vehicleIdentity = nested(vehicle,8), timestamp = number(vehicle,5);
    vehicles.push({id:text(vehicleIdentity,1) || entityId,label:text(vehicleIdentity,2) || null,
      // Metro-North's vehicle trip descriptor can contain a train number while
      // the co-located TripUpdate contains a different internal trip ID.
      tripId:trip?.tripId || text(vehicleTrip,1),routeId:trip?.routeId || text(vehicleTrip,5),
      startDate:trip?.startDate || text(vehicleTrip,3),startTime:trip?.startTime || text(vehicleTrip,2),
      lat,lon,bearing:bearing !== null && bearing >= 0 && bearing <= 360 ? bearing : null,
      timestamp:timestamp ?? sourceTimestamp, timestampSource:timestamp === null ? 'feed' : 'vehicle',
      stationId:text(vehicle,7) || null, positionSource:'reported'});
  }
  return {version,sourceTimestamp,trips:trips.filter(trip => !cancellations.some(c => withinCancellation(trip,c))),
    vehicles:vehicles.filter(vehicle => !cancellations.some(c => withinCancellation(vehicle,c)))};
}
