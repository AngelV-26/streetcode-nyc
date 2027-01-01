import test from "node:test";
import assert from "node:assert/strict";
import { stationFeeds, subwayBoard, validateBoardRequest } from "../lib/regional-subway.js";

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
