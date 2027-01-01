import { test } from "node:test";
import assert from "node:assert/strict";
import {
  featuredVehicles,
  vehicleForDeparture,
} from "../lib/client/live-trains.js";
test("departure links require a unique trip and matching service instance", () => {
  const a = { id: "a", tripId: "same", startDate: "20261231" },
    b = { id: "b", tripId: "same", startDate: "20270101" };
  assert.equal(
    vehicleForDeparture({ tripId: "same", startDate: "20261231" }, [a, b]),
    a,
  );
  assert.equal(vehicleForDeparture({ tripId: "same" }, [a, b]), null);
  assert.equal(
    vehicleForDeparture({ tripId: "other", trainNumber: "100" }, [a]),
    null,
  );
  assert.equal(
    vehicleForDeparture(
      { tripId: "same", startDate: "20261231", startTime: "12:00:00" },
      [a],
    ),
    null,
  );
});
test("featured trains prioritize the rider station without mutating source", () => {
  const vehicles = [
    {
      id: "b",
      upcomingStops: [
        { stationId: "other", time: 110, predictionTimestamp: 100 },
      ],
    },
    {
      id: "a",
      upcomingStops: [
        { stationId: "mine", time: 130, predictionTimestamp: 100 },
      ],
    },
  ];
  assert.equal(featuredVehicles(vehicles, "mine", 100)[0].id, "a");
  assert.equal(vehicles[0].id, "b");
  assert.equal(featuredVehicles(vehicles, "mine", 100, 1).length, 1);
});
test("stale station predictions do not promote a train above a fresh next stop", () => {
  const vehicles = [
    {
      id: "stale",
      upcomingStops: [
        { stationId: "mine", time: 600, predictionTimestamp: 100 },
      ],
    },
    {
      id: "fresh",
      upcomingStops: [
        { stationId: "other", time: 550, predictionTimestamp: 500 },
      ],
    },
  ];
  assert.equal(featuredVehicles(vehicles, "mine", 500)[0].id, "fresh");
});
