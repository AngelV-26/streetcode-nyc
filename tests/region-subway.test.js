import test from "node:test";
import assert from "node:assert/strict";
import { stationFeeds, subwayBoard, validateBoardRequest, decodeSubwayMapFeed, subwayMap, subwayMapVehicles, subwaySegment, createSubwayMapLoader } from "../lib/regional-subway.js";

const now = 1800000000;
const station = { id: "R20", name: "14 St-Union Sq", routes: ["N", "Q", "R", "W", "L"] };
const stations = [station, { id: "L29", name: "Canarsie-Rockaway Pkwy", routes: ["L"] }];
const trip = (extra = {}) => ({ trip: "t1", route: "L", stopId: "R20N", dest: "L29S", time: now + 60, departure: now + 60, ...extra });
const feed = (arrivals, extra = {}) => ({ timestamp: now - 10, arrivals, stale: false, ...extra });
const board = (loadFeed, options = {}) => subwayBoard({ station, direction: "N", stations, loadFeed, now, ...options });

test("station feed grouping handles D, express variants, SIR and duplicate lines", () => {
  assert.deepEqual(stationFeeds({ routes: ["B", "D", "F", "FX", "M"] }), ["bdfm"]);
  assert.deepEqual(stationFeeds({ routes: ["7", "7X", "6X", "GS"] }), ["numbered"]);
  assert.deepEqual(stationFeeds({ routes: ["SIR"] }), ["si"]);
  assert.deepEqual(stationFeeds(station), ["l", "nqrw"]);
});

test("unknown station, platform ID and invalid direction cannot create upstream requests", () => {
  assert.equal(validateBoardRequest("R20", "N", stations), station);
  for (const id of ["https://example.com", "R20N", "XYZ", "", null])
    assert.throws(() => validateBoardRequest(id, "N", stations));
  for (const direction of ["north", "", null])
    assert.throws(() => validateBoardRequest("R20", direction, stations));
});

test("board only shows requested platform, future departures, real destinations and deduplicated trips", async () => {
  const result = await board(async () => feed([
    trip(), trip(), trip({ trip: "south", stopId: "R20S" }),
    trip({ trip: "elsewhere", stopId: "L01N" }),
    trip({ trip: "past", time: now - 20, departure: now - 5 }),
    trip({ trip: "dwelling", time: now - 20, departure: now + 10 }),
    trip({ trip: "later", time: now + 3601, departure: now + 3601 }),
  ]));
  assert.equal(result.status, "live");
  assert.deepEqual(result.departures.map((d) => d.tripId), ["dwelling", "t1"]);
  assert.equal(result.departures[0].destination, "Canarsie-Rockaway Pkwy");
  assert.deepEqual(result.vehicles, []);
  assert.equal(result.sourceTimestamp, now - 10);
});

test("one failed feed does not hide fresh departures from another feed", async () => {
  const result = await board(async (id) => {
    if (id === "nqrw") throw Error("upstream timeout");
    return feed([trip()]);
  });
  assert.equal(result.status, "partial");
  assert.deepEqual(result.missingFeeds, ["nqrw"]);
  assert.equal(result.departures.length, 1);
  assert.match(result.error, /Only fresh/);
});

test("stale feed and future clock skew never become live countdowns", async () => {
  for (const extra of [{ timestamp: now - 91 }, { timestamp: now + 31 }, { stale: true }]) {
    const result = await board(async () => feed([trip()], extra));
    assert.equal(result.status, "stale");
    assert.deepEqual(result.departures, []);
    assert.match(result.error, /too old/);
  }
});

test("all failed feeds produce a clear unavailable board without guessed times", async () => {
  const result = await board(async () => { throw Error("network"); });
  assert.equal(result.status, "unavailable");
  assert.equal(result.sourceTimestamp, null);
  assert.equal(result.ageSeconds, null);
  assert.deepEqual(result.departures, []);
  assert.deepEqual(result.vehicles, []);
});

test("fresh but empty predictions remain live and do not imply service suspension", async () => {
  const result = await board(async () => feed([]));
  assert.equal(result.status, "live");
  assert.equal(result.error, null);
  assert.deepEqual(result.departures, []);
});

test("worst fresh source timestamp reflects the age of the complete board", async () => {
  const result = await board(async (id) => feed([trip({ trip: id })], { timestamp: id === "l" ? now - 10 : now - 70 }));
  assert.equal(result.sourceTimestamp, now - 70);
  assert.equal(result.ageSeconds, 70);
});


test('freshness is evaluated after the upstream wait, not before it',async()=>{
  let time=now*1000;
  const result=await subwayBoard({station,direction:'N',stations,clock:()=>time,loadFeed:async()=>{time=(now+15)*1000;return feed([trip()],{timestamp:now-80});}});
  assert.equal(result.status,'stale');assert.deepEqual(result.departures,[]);assert.equal(result.ageSeconds,95);
});

test('synchronous loader failures and malformed feed entries cannot blank the board',async()=>{
  const partial=await board(id=>{if(id==='nqrw')throw Error('sync transport error');return Promise.resolve(feed([null,{stopId:null},trip()]));});
  assert.equal(partial.status,'partial');assert.equal(partial.departures.length,1);
  const invalid=await board(async()=>null);assert.equal(invalid.status,'unavailable');assert.deepEqual(invalid.departures,[]);
});

test('non-numeric or zero source timestamps are not accepted as fresh',async()=>{
  for(const timestamp of [String(now),0,null,NaN]){const result=await board(async()=>feed([trip()],{timestamp}));assert.equal(result.status,'unavailable');assert.deepEqual(result.departures,[]);}
});

const mapFixture = {
  stations: [
    { id: 'L01', name: 'First stop', lon: -74, lat: 40.7 },
    { id: 'L02', name: 'Next stop', lon: -73.99, lat: 40.71 },
    { id: 'L03', name: 'Last stop', lon: -73.98, lat: 40.72 },
  ],
  routes: [{ id: 'L', paths: [[[-74, 40.7], [-74, 40.705], [-73.995, 40.71], [-73.99, 40.71], [-73.98, 40.72]]] }],
};
const mapTrip = (extra = {}) => ({ tripId: 'moving', routeId: 'L', startDate: '20270101', terminal: 'L03N', stops: [
  { stopId: 'L01N', arrival: now - 70, departure: now - 60, sequence: 1 },
  { stopId: 'L02N', arrival: now + 60, departure: now + 65, sequence: 2 },
  { stopId: 'L03N', arrival: now + 180, departure: now + 185, sequence: 3 },
], ...extra });
const mapFeed = (extra = {}) => ({ timestamp: now - 10, trips: [mapTrip()], observations: [], ...extra });

test('subway movement follows the curved GTFS path and expires at the first arrival or stale deadline', () => {
  const [vehicle] = subwayMapVehicles(mapFeed(), mapFixture, { now });
  assert.equal(vehicle.positionSource, 'estimated');
  assert.equal(vehicle.positionLabel, 'Estimated between stops');
  assert.equal(vehicle.nextStop.stationId, 'L02');
  assert.equal(vehicle.destination, 'Last stop');
  assert.deepEqual(vehicle.motion.path, mapFixture.routes[0].paths[0].slice(0, 4));
  assert.equal(vehicle.motion.expiresAt, now + 60);
  assert.equal(vehicle.motion.departureTime, now - 60);
  assert.notEqual(vehicle.lon, -73.995, 'do not linearly cut across the curve between station coordinates');
  const [slow] = subwayMapVehicles(mapFeed({ trips: [mapTrip({ stops: [mapTrip().stops[0], { ...mapTrip().stops[1], arrival: now + 300 }] })] }), mapFixture, { now });
  assert.equal(slow.motion.expiresAt, now + 80, 'source age bounds even a long predicted segment');
});

test('reverse direction traverses the same shape in the correct order', () => {
  const segment = subwaySegment(mapFixture, 'L', mapFixture.stations[1], mapFixture.stations[0]);
  assert.deepEqual(segment.path, [...mapFixture.routes[0].paths[0].slice(0, 4)].reverse());
});

test('future stops, stale sources, impossible speed and missing route geometry never fabricate a moving train', () => {
  for (const decoded of [
    mapFeed({ timestamp: now - 91 }), mapFeed({ timestamp: now + 31 }),
    mapFeed({ trips: [mapTrip({ stops: mapTrip().stops.slice(1) })] }),
    mapFeed({ trips: [mapTrip({ stops: [{ ...mapTrip().stops[0], departure: now - 1 }, { ...mapTrip().stops[1], arrival: now + 5 }] })] }),
    mapFeed({ trips: [mapTrip({ routeId: 'D' })] }),
  ]) assert.deepEqual(subwayMapVehicles(decoded, mapFixture, { now }), []);
});

test('only a fresh STOPPED_AT observation anchors a train when no time bracket exists', () => {
  const freshTrip = mapTrip({ stops: mapTrip().stops.slice(1) });
  const observation = { tripId: 'moving', routeId: 'L', startDate: '20270101', stopId: 'L02N', status: 1, timestamp: now - 20 };
  const run = (extra = {}) => subwayMapVehicles(mapFeed({ trips: [freshTrip], observations: [{ ...observation, ...extra }] }), mapFixture, { now });
  const [anchored] = run();
  assert.equal(anchored.stationId, 'L02');
  assert.equal(anchored.positionLabel, 'At reported stop');
  assert.equal(anchored.timestamp, now - 20);
  assert.equal(anchored.motion, undefined);
  for (const extra of [{ status: 2 }, { timestamp: now - 91 }, { startDate: '20261231' }, { stopId: 'BADN' }])
    assert.deepEqual(run(extra), []);
});

test('a recently dropped stop can bound movement across refreshes, including cached concurrent requests', () => {
  const history = new Map();
  subwayMapVehicles(mapFeed({ timestamp: now - 30, trips: [mapTrip({ stops: [
    { ...mapTrip().stops[0], arrival: now - 20, departure: now - 10 }, ...mapTrip().stops.slice(1),
  ] })] }), mapFixture, { now: now - 30, history });
  const current = mapFeed({ timestamp: now, trips: [mapTrip({ stops: mapTrip().stops.slice(1) })] });
  const one = subwayMapVehicles(current, mapFixture, { now, history });
  const two = subwayMapVehicles(current, mapFixture, { now: now + 1, history });
  assert.equal(one.length, 1);
  assert.equal(two.length, 1);
  assert.equal(two[0].motion.departureTime, now - 10);
  assert.deepEqual(subwayMapVehicles({ ...current, timestamp: now + 100,
    trips: [mapTrip({ stops: mapTrip().stops.slice(2) })] }, mapFixture, { now: now + 100, history }), []);
});

test('a delayed stop still present in the new feed cannot use its outdated departure to start moving', () => {
  const history = new Map();
  subwayMapVehicles(mapFeed(), mapFixture, { now, history });
  const delayed = mapTrip({ stops: [{ ...mapTrip().stops[0], arrival: now + 20, departure: now + 30 }, ...mapTrip().stops.slice(1)] });
  assert.deepEqual(subwayMapVehicles(mapFeed({ timestamp: now + 5, trips: [delayed] }), mapFixture, { now: now + 5, history }), []);
});

const encodeVarint = (value) => {
  let n = BigInt(value); const bytes = [];
  do { const byte = Number(n & 127n); n >>= 7n; bytes.push(byte | (n ? 128 : 0)); } while (n);
  return bytes;
};
const wire = (id, value) => typeof value === 'number'
  ? [...encodeVarint(id * 8), ...encodeVarint(value)]
  : [...encodeVarint(id * 8 + 2), ...encodeVarint(value.length), ...value];
const message = (...parts) => Uint8Array.from(parts.flat());
const textField = (id, value) => wire(id, new TextEncoder().encode(value));
function mapBytes({ cancel = false, skipped = false, deleted = false, differential = false, timestamp = now - 10 } = {}) {
  const descriptor = message(textField(1, 'moving'), textField(3, '20270101'), textField(5, 'L'), wire(4, cancel ? 3 : 0));
  const stop = (id, sequence, arrival, departure) => message(textField(4, id), wire(1, sequence),
    wire(2, message(wire(2, arrival))), wire(3, message(wire(2, departure))), wire(5, skipped ? 1 : 0));
  const update = message(wire(1, descriptor), wire(2, stop('L01N', 1, now - 70, now - 60)), wire(2, stop('L02N', 2, now + 60, now + 65)));
  return message(wire(1, message(textField(1, '2.0'), wire(2, differential ? 1 : 0), wire(3, timestamp))),
    wire(2, message(textField(1, 'entity'), wire(2, deleted ? 1 : 0), wire(3, update))));
}

test('map decoder retains completed prediction bounds while respecting cancellation, deletion and skipped stops', () => {
  const decoded = decodeSubwayMapFeed(mapBytes());
  assert.equal(decoded.trips[0].stops[0].departure, now - 60);
  assert.equal(decoded.trips[0].terminal, 'L02N');
  for (const options of [{ cancel: true }, { deleted: true }]) assert.deepEqual(decodeSubwayMapFeed(mapBytes(options)).trips, []);
  assert.deepEqual(decodeSubwayMapFeed(mapBytes({ skipped: true })).trips[0].stops, []);
  assert.throws(() => decodeSubwayMapFeed(mapBytes({ differential: true })));
  assert.throws(() => decodeSubwayMapFeed(Uint8Array.of(10, 99)));
});

test('all eight map feeds are requested once; failed, stale or invalid sources do not leak vehicles', async () => {
  const requests = [];
  const result = await subwayMap({ mapData: mapFixture, clock: () => now * 1000, loadRawFeed: async (id) => {
    requests.push(id);
    if (id === 'l') return { bytes: mapBytes() };
    if (id === 'g') return { bytes: mapBytes(), stale: true };
    if (id === 'bdfm') return { bytes: mapBytes({ timestamp: now - 91 }) };
    throw Error('offline');
  } });
  assert.equal(new Set(requests).size, 8);
  assert.equal(requests.length, 8);
  assert.equal(result.mapStatus, 'partial');
  assert.equal(result.vehicles.length, 1);
  assert.equal(result.mapMissingFeeds.length, 7);
  assert.equal(result.mapSourceTimestamp, now - 10);
  assert.match(result.mapPositionNote, /not GPS/);
});

test('normalized map caching coalesces visitors and prunes expired motion before the cache TTL', async () => {
  let time = now * 1000, calls = 0;
  const load = createSubwayMapLoader({ mapData: mapFixture, clock: () => time, ttl: 120_000,
    loadRawFeed: async () => { calls++; return { bytes: mapBytes() }; } });
  const [one, two] = await Promise.all([load(), load()]);
  assert.equal(calls, 8);
  assert.equal(one.vehicles.length, 8);
  assert.equal(two.vehicles.length, 8);
  time = (now + 61) * 1000;
  assert.deepEqual((await load()).vehicles, []);
  assert.equal(calls, 8, 'movement expiry does not require a fresh network request');
  time = (now + 81) * 1000;
  assert.equal((await load()).mapStatus, 'unavailable');
});
