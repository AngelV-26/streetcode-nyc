import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { readMapNetwork, readArrivalSnapshot, readAlertSnapshot, tripIsStale, referenceExpired } from "../lib/transit/client-data.js";

test("the shipped map validates and damaged geometry stays out of the renderer", async () => {
  const network = JSON.parse(await readFile(new URL("../public/subway-map.json", import.meta.url)));
  assert.equal(readMapNetwork(network), network);
  for (const patch of [{stations:null}, {complexes:[]}, {routes:[{id:'D',color:'#ff6319',paths:[[[NaN,40]]]}]}, {land:[{}]}])
    assert.throws(() => readMapNetwork({...network,...patch}), /could not be read/);
});
test("trip freshness rejects missing, old and future-clock responses", () => {
  const now = 1800000000;
  assert.equal(tripIsStale(null, now), false);
  assert.equal(tripIsStale({timestamp:now-30,checkedAt:now-20},now), false);
  for (const result of [{timestamp:NaN,checkedAt:now}, {timestamp:now-91,checkedAt:now}, {timestamp:now,checkedAt:now-91}, {timestamp:now+31,checkedAt:now}])
    assert.equal(tripIsStale(result, now), true);
});
test("reference validity switches at New York midnight during EDT and EST", () => {
  assert.equal(referenceExpired('2027-05-15', Date.parse('2027-05-16T03:59:59Z')), false);
  assert.equal(referenceExpired('2027-05-15', Date.parse('2027-05-16T04:00:00Z')), true);
  assert.equal(referenceExpired('2026-12-31', Date.parse('2027-01-01T04:59:59Z')), false);
  assert.equal(referenceExpired('2026-12-31', Date.parse('2027-01-01T05:00:00Z')), true);
});

test("bad arrival arrays, stop scopes and timestamps cannot reach countdown rendering", () => {
  const good = { timestamp: 1800000000, stops: ['A'], arrivals: [{stopId:'AN',route:'D',trip:'train',time:1800000040}] };
  assert.equal(readArrivalSnapshot(good), good);
  for (const patch of [{arrivals:null}, {stops:{}}, {timestamp:null}, {arrivals:[{...good.arrivals[0],time:'soon'}]}])
    assert.throws(() => readArrivalSnapshot({...good,...patch}), /could not be read/);
  assert.equal(readAlertSnapshot({timestamp:1800000000, alerts:[]}).alerts.length, 0);
  assert.throws(() => readAlertSnapshot({timestamp:1800000000, alerts:[null]}), /could not be read/);
});
