// Run with: node --experimental-strip-types scripts/check-scene.mjs
// Checks generated geometry without requiring a browser or WebGL context.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { makeCity, makeTable } from "../lib/scene/city.ts";
import { makeTrain } from "../lib/scene/train.ts";

function inspect(name, root) {
  let meshes = 0,
    lines = 0,
    instances = 0,
    vertices = 0;
  root.traverse((object) => {
    if (object.isMesh) meshes++;
    if (object.isLine) lines++;
    if (object.geometry) {
      const position = object.geometry.getAttribute("position");
      vertices += position.count;
      for (const value of position.array)
        assert(Number.isFinite(value), `${name}: non-finite vertex`);
    }
    if (object.isInstancedMesh) {
      instances += object.count;
      for (const value of object.instanceMatrix.array)
        assert(Number.isFinite(value), `${name}: invalid instance matrix`);
    }
  });
  assert(
    !new THREE.Box3().setFromObject(root).isEmpty(),
    `${name}: no visible geometry`,
  );
  return { name, meshes, lines, instances, vertices };
}

const subway = JSON.parse(
  await readFile(new URL("../public/subway-map.json", import.meta.url)),
);
const rail = JSON.parse(
  await readFile(new URL("../public/rail-data.json", import.meta.url)),
);
const city = makeCity(subway, rail);
const cityBuildings = city.group.getObjectByName("Illustrated city buildings");
const originalBuildings = cityBuildings.instanceMatrix.array.slice();
const originalBounds = cityBuildings.boundingSphere.clone();
const penn = new THREE.Vector3((-73.9935 + 73.97) * 760, 2.5, -(40.7506 - 40.7525) * 1000);
city.setTrainCutaway(penn, penn.clone().add(new THREE.Vector3(20, 30, 27)));
assert(cityBuildings.instanceMatrix.array.some((value, index) => value !== originalBuildings[index]), "Follow cutaway must clear actual nearby buildings");
assert(cityBuildings.boundingSphere.equals(originalBounds), "Cutaway must preserve conservative full-city bounds");
city.setTrainCutaway(null);
assert.deepEqual(cityBuildings.instanceMatrix.array, originalBuildings, "Ending follow restores exact original building transforms");
const report = [inspect("city", city.group), inspect("table", makeTable())];
for (const system of ["subway", "lirr", "mnr"]) {
  const train = makeTrain(system);
  const metrics = inspect(system, train);
  assert(metrics.meshes < 70, "Train details must stay batched for mobile");
  assert.equal(train.userData.wheels.length, 12);
  report.push(metrics);
}
assert(
  report[0].lines < 40,
  "City route/coastline strokes must remain batched",
);
assert.equal(report[1].lines, 1, "Water lines must use one draw call");
const split = makeCity(
  {
    land: [],
    routes: [
      {
        id: "test",
        color: "#ff0000",
        paths: [
          [
            [-73.98, 40.75],
            [-80, 41],
            [-73.97, 40.76],
          ],
        ],
      },
    ],
  },
  null,
);
assert.equal(
  split.routeGroups.subway.children.length,
  0,
  "Do not invent a straight route across off-table gaps",
);
console.log(
  JSON.stringify(
    { passed: true, models: report, routeGapCheck: "passed", cutawayRestoreCheck: "passed" },
    null,
    2,
  ),
);
