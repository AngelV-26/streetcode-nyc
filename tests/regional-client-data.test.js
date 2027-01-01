import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  readStationCatalog,
  readRailCatalog,
  readRegionalBoard,
  readSubwayMap,
} from "../lib/client/regional-data.js";

test("shipped regional and subway catalogs validate before search or rendering", async () => {
  const subway = JSON.parse(
    await readFile(new URL("../public/stations.json", import.meta.url)),
  );
  const rail = JSON.parse(
    await readFile(new URL("../public/rail-data.json", import.meta.url)),
  );
  assert.equal(readStationCatalog(subway), subway);
  assert.equal(readRailCatalog(rail), rail);
  for (const value of [
    null,
    [],
    [null],
    [{ ...subway[0], lat: NaN }],
    [{ ...subway[0], routes: [{}] }],
    [subway[0], subway[0]],
  ])
    assert.throws(() => readStationCatalog(value), /could not be read/);
  assert.throws(
    () => readRailCatalog({ systems: { lirr: rail.systems.lirr } }),
    /could not be read/,
  );
  assert.throws(
    () =>
      readRailCatalog({
        systems: {
          ...rail.systems,
          mnr: { ...rail.systems.mnr, routes: [null] },
        },
      }),
    /could not be read/,
  );
});

const context = { system: "lirr", stationId: "237", direction: "N" };
const stop = {
  stationId: "237",
  stationName: "Jamaica",
  time: 1800000040,
  predictionTimestamp: 1800000000,
  event: "arrival",
};
const vehicle = {
  id: "train-1",
  tripId: "trip-1",
  positionSource: "reported",
  timestamp: 1800000000,
  lat: 40.72,
  lon: -73.9,
  upcomingStops: [stop],
};
const departure = {
  tripId: "trip-1",
  stationId: "237",
  routeId: "1",
  routeName: "Babylon",
  destination: "Babylon",
  time: 1800000040,
};
const board = {
  system: "lirr",
  stationId: "237",
  status: "live",
  sourceTimestamp: 1800000000,
  fetchedAt: 1800000000000,
  ageSeconds: 0,
  departures: [departure],
  vehicles: [vehicle],
};

test("board validation rejects wrong system/station, malformed arrivals and timestamps", () => {
  assert.equal(readRegionalBoard(board, context), board);
  for (const patch of [
    { system: "mnr" },
    { stationId: "different" },
    { status: "made-up" },
    { sourceTimestamp: null },
    { departures: null },
    { departures: [null] },
    { departures: [{ ...departure, time: "soon" }] },
    { departures: [{ ...departure, stationId: "another-stop" }] },
    { departures: [{ ...departure, destination: { name: "Babylon" } }] },
  ])
    assert.throws(
      () => readRegionalBoard({ ...board, ...patch }, context),
      /could not be verified/,
    );
});

test("invalid live coordinates and stop predictions cannot reach the 3D view or train card", () => {
  for (const v of [
    null,
    { ...vehicle, lat: 91 },
    { ...vehicle, lon: Infinity },
    { ...vehicle, positionSource: "estimated" },
    { ...vehicle, timestamp: NaN },
    { ...vehicle, trainNumber: {} },
    { ...vehicle, upcomingStops: null },
    { ...vehicle, upcomingStops: [{ ...stop, time: Infinity }] },
    { ...vehicle, upcomingStops: [{ ...stop, event: "unknown" }] },
  ])
    assert.throws(
      () => readRegionalBoard({ ...board, vehicles: [v] }, context),
      /could not be verified/,
    );
  assert.throws(
    () =>
      readRegionalBoard({ ...board, vehicles: [vehicle, vehicle] }, context),
    /could not be verified/,
  );
});

test("subway board must match direction and cannot claim GPS vehicles", () => {
  const subway = { ...board, system: "subway", direction: "N", vehicles: [] };
  const expected = { ...context, system: "subway" };
  assert.equal(readRegionalBoard(subway, expected), subway);
  assert.throws(
    () => readRegionalBoard({ ...subway, direction: "S" }, expected),
    /could not be verified/,
  );
  assert.throws(
    () => readRegionalBoard({ ...subway, vehicles: [vehicle] }, expected),
    /could not be verified/,
  );
});

test("a genuine unavailable feed remains a valid empty board", () => {
  const unavailable = {
    ...board,
    status: "unavailable",
    sourceTimestamp: null,
    fetchedAt: null,
    ageSeconds: null,
    departures: [],
    vehicles: [],
  };
  assert.equal(readRegionalBoard(unavailable, context), unavailable);
});

test("subway estimates require a finite, bounded path and explicit uncertainty", () => {
  const expected = { ...context, system: "subway" };
  const estimated = {
    ...vehicle, positionSource: "estimated", positionLabel: "Estimated between stops",
    motion: { path: [[-73.98, 40.75], [-73.97, 40.76]], departureTime: 1799999980,
      arrivalTime: 1800000080, expiresAt: 1800000080 },
  };
  const value = { ...board, system: "subway", direction: "N", vehicles: [estimated] };
  assert.equal(readRegionalBoard(value, expected), value);
  const anchor = { ...estimated, positionLabel: "At reported stop", motion: undefined };
  assert.doesNotThrow(() => readRegionalBoard({ ...value, vehicles: [anchor] }, expected));
  for (const patch of [
    { positionLabel: undefined }, { motion: undefined },
    { motion: { ...estimated.motion, path: [[-73.98, 40.75], [NaN, 40.76]] } },
    { motion: { ...estimated.motion, departureTime: 1800000090 } },
    { motion: { ...estimated.motion, expiresAt: 1800000100 } },
    { motion: { ...estimated.motion, arrivalTime: 1799999980 } },
    { positionLabel: "At reported stop" },
  ]) assert.throws(() => readRegionalBoard({ ...value, vehicles: [{ ...estimated, ...patch }] }, expected));
});

test("standalone map validation accepts conservative estimates without an arrivals board", () => {
  const snapshot = { system: "subway", mapStatus: "partial", mapSourceTimestamp: 1800000000,
    mapMissingFeeds: ["ace"], vehicles: [{ ...vehicle, positionSource: "estimated", positionLabel: "At reported stop" }] };
  assert.equal(readSubwayMap(snapshot), snapshot);
  assert.throws(() => readSubwayMap({ ...snapshot, vehicles: [vehicle] }));
  assert.throws(() => readSubwayMap({ ...snapshot, mapSourceTimestamp: null }));
  assert.throws(() => readSubwayMap({ ...snapshot, mapMissingFeeds: "all" }));
  assert.throws(() => readSubwayMap({ ...snapshot, vehicles: [...snapshot.vehicles, ...snapshot.vehicles] }));
});
