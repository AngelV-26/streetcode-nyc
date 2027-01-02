import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import {
  createFrameLoop,
  createTapTracker,
  scenePixelRatio,
} from "../lib/scene/interaction.js";
import * as THREE from "three";
import { makeMapFleet } from "../lib/scene/fleet.js";
import { needsTrainCutaway } from "../lib/scene/cutaway.js";
import { vehiclePose, boundedFleet, displayPose, vehicleExpiry } from "../lib/scene/motion.js";
import {
  cameraEasingStep,
  createRenderQualityMonitor,
  sceneShadowSize,
} from "../lib/scene/quality.js";

function frameHarness(render) {
  const pending = new Map();
  let next = 0;
  const loop = createFrameLoop({
    requestFrame: (callback) => {
      pending.set(++next, callback);
      return next;
    },
    cancelFrame: (id) => pending.delete(id),
    render,
  });
  return {
    loop,
    pending,
    tick() {
      const [id, callback] = pending.entries().next().value;
      pending.delete(id);
      callback(16);
    },
  };
}
test("static scene coalesces changes and leaves no idle animation frame", () => {
  let renders = 0;
  const h = frameHarness(() => {
    renders++;
    return false;
  });
  h.loop.request();
  h.loop.request();
  h.loop.request();
  assert.equal(h.pending.size, 1);
  h.tick();
  assert.equal(renders, 1);
  assert.equal(h.pending.size, 0);
  h.loop.request();
  h.tick();
  assert.equal(renders, 2);
});
test("animation continues only while requested and dispose cancels pending work", () => {
  let renders = 0;
  const h = frameHarness(() => ++renders < 3);
  h.loop.request();
  h.tick();
  h.tick();
  h.tick();
  assert.equal(h.pending.size, 0);
  h.loop.request();
  h.loop.dispose();
  assert.equal(h.pending.size, 0);
  h.loop.request();
  assert.equal(h.pending.size, 0);
});
test("invalidation during rendering schedules exactly one next frame", () => {
  let renders = 0;
  const h = frameHarness(() => {
    if (++renders === 1) {
      h.loop.request();
      h.loop.request();
    }
    return false;
  });
  h.loop.request();
  h.tick();
  assert.equal(h.pending.size, 1);
  h.tick();
  assert.equal(h.pending.size, 0);
});
const pointer = (id = 1, x = 100, y = 100, time = 0) => ({
  pointerId: id,
  clientX: x,
  clientY: y,
  timeStamp: time,
  pointerType: "touch",
  button: 0,
});
test("normal short touch tap remains selectable", () => {
  const tracker = createTapTracker();
  tracker.down(pointer());
  assert.deepEqual(tracker.up(pointer(1, 104, 103, 150)), { touch: true });
});
test("a pinch never selects a station when either finger is lifted", () => {
  const tracker = createTapTracker();
  tracker.down(pointer());
  tracker.down(pointer(2, 150, 100, 10));
  assert.equal(tracker.up(pointer(2, 150, 100, 100)), null);
  assert.equal(tracker.up(pointer(1, 100, 100, 120)), null);
  tracker.down(pointer(3, 100, 100, 200));
  assert.deepEqual(tracker.up(pointer(3, 100, 100, 300)), { touch: true });
});
test("cancelled gestures, long press and drag returning to start are not taps", () => {
  const tracker = createTapTracker();
  tracker.down(pointer());
  tracker.move(pointer(1, 130, 100, 20));
  assert.equal(tracker.up(pointer(1, 100, 100, 100)), null);
  tracker.down(pointer());
  tracker.cancel(pointer());
  assert.equal(tracker.up(pointer(1, 100, 100, 100)), null);
  tracker.down(pointer());
  assert.equal(tracker.up(pointer(1, 100, 100, 1000)), null);
});
test("right mouse button does not accidentally select a station", () => {
  const tracker = createTapTracker();
  tracker.down({ ...pointer(), pointerType: "mouse", button: 2 });
  assert.equal(tracker.up(pointer(1, 100, 100, 100)), null);
});
test("drawing buffers remain within GPU dimension and pixel budgets", () => {
  for (const [width, height, dpr, maxTextureSize] of [
    [390, 440, 3, 4096],
    [1800, 1200, 2, 4096],
    [5000, 3000, 3, 4096],
    [0, 0, 1, 1024],
  ]) {
    const ratio = scenePixelRatio(width, height, dpr, maxTextureSize);
    assert(Number.isFinite(ratio) && ratio > 0);
    assert(width * ratio <= maxTextureSize + 0.001);
    assert(height * ratio <= maxTextureSize + 0.001);
    assert(width * height * ratio * ratio <= 2_500_000 + 0.001);
  }
});

test("a full city fleet stays at seven material draws with finite transforms", () => {
  const fleet = makeMapFleet(
    0x176bb1,
    Array.from({ length: 80 }, (_, index) => ({
      id: String(index),
      x: index % 10,
      z: Math.floor(index / 10),
      bearing: index * 17,
    })),
  );
  assert.equal(fleet.children.length, 7);
  for (const mesh of fleet.children) {
    assert(mesh instanceof THREE.InstancedMesh);
    assert(mesh.count <= 160);
    for (const value of mesh.instanceMatrix.array)
      assert(Number.isFinite(value));
    assert(mesh.boundingSphere && Number.isFinite(mesh.boundingSphere.radius));
  }
  fleet.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(fleet);
  assert(bounds.min.y >= 1.49 && bounds.max.y <= 2.45);
});

test("reported cardinal bearings point the cab north and east correctly", () => {
  for (const [bearing, expectedX, expectedZ] of [
    [0, 0, -1.68],
    [90, 1.68, 0],
    [180, 0, 1.68],
    [270, -1.68, 0],
  ]) {
    const fleet = makeMapFleet(0xc84338, [
      { id: "train", x: 12, z: 8, bearing },
    ]);
    const lamps = fleet.getObjectByName("fleet-material-5");
    const matrix = new THREE.Matrix4();
    const center = new THREE.Vector3();
    const total = new THREE.Vector3();
    for (let index = 0; index < 2; index++) {
      lamps.getMatrixAt(index, matrix);
      center.setFromMatrixPosition(matrix);
      total.add(center);
    }
    total.multiplyScalar(0.5);
    assert(Math.abs(total.x - 12 - expectedX) < 0.0001);
    assert(Math.abs(total.z - 8 - expectedZ) < 0.0001);
  }
});

test("an empty feed creates no trains and missing bearing keeps geometry finite", () => {
  assert.equal(makeMapFleet(0x176bb1, []).children.length, 0);
  const fleet = makeMapFleet(0x176bb1, [{ id: "without-bearing", x: 0, z: 0 }]);
  for (const mesh of fleet.children)
    for (const value of mesh.instanceMatrix.array)
      assert(Number.isFinite(value));
});

test("train cutaway clears nearby blocks and tall foreground occluders only", () => {
  const focus = { x: 0, y: 2.5, z: 0 };
  const camera = { x: 20, y: 32.5, z: 27 };
  const building = { x: 1, z: 1, w: 1.8, d: 2.2, h: 12 };
  assert.equal(needsTrainCutaway(building, focus, camera), true);
  assert.equal(
    needsTrainCutaway({ ...building, x: 12, z: 16, h: 22 }, focus, camera),
    true,
  );
  assert.equal(
    needsTrainCutaway({ ...building, x: 12, z: 16, h: 2 }, focus, camera),
    false,
  );
  assert.equal(
    needsTrainCutaway({ ...building, x: -12, z: -16, h: 22 }, focus, camera),
    false,
  );
  assert.equal(
    needsTrainCutaway({ ...building, x: 12, z: -16, h: 22 }, focus, camera),
    false,
  );
  assert.equal(
    needsTrainCutaway({ ...building, x: 30, z: 40, h: 50 }, focus, camera),
    false,
  );
});

test("ending follow restores buildings and vertical cameras do not invent a sightline", () => {
  const building = { x: 12, z: 16, w: 1.8, d: 2.2, h: 22 };
  assert.equal(needsTrainCutaway(building, null, undefined), false);
  assert.equal(
    needsTrainCutaway(building, { x: 0, y: 2.5, z: 0 }, { x: 0, y: 32, z: 0 }),
    false,
  );
});

test("render quality ignores warm-up, invalid samples and isolated stalls", () => {
  const monitor = createRenderQualityMonitor();
  for (const duration of [
    NaN,
    Infinity,
    -1,
    3000,
    3000,
    12,
    12,
    45,
    70,
    12,
    12,
    12,
    12,
  ])
    assert.equal(monitor.observe(duration), false);
});

test("render quality downgrades once after sustained slow renders", () => {
  const monitor = createRenderQualityMonitor();
  const durations = [3000, 3000, 46, 12, 60, 48, 12, 55, 90, 50];
  assert.deepEqual(
    durations.map((duration) => monitor.observe(duration)),
    [false, false, false, false, false, false, false, false, false, true],
  );
  for (let index = 0; index < 30; index++)
    assert.equal(monitor.observe(70), false);
});

test("quality downgrade invalidation coalesces with the active frame loop", () => {
  const monitor = createRenderQualityMonitor();
  let frames = 0;
  const h = frameHarness(() => {
    frames += 1;
    if (monitor.observe(60)) h.loop.request();
    return frames < 11;
  });
  h.loop.request();
  for (let index = 0; index < 11; index++) {
    assert.equal(h.pending.size, 1);
    h.tick();
  }
  assert.equal(h.pending.size, 0);
});

test("shadow budgets adapt to layout and low quality without removing shadows", () => {
  assert.equal(sceneShadowSize(390, false), 1024);
  assert.equal(sceneShadowSize(1200, false), 2048);
  assert.equal(sceneShadowSize(390, true), 768);
  assert.equal(sceneShadowSize(1200, true), 1024);
});

test("slow-render camera travel completes within its time bound", () => {
  assert(cameraEasingStep(0.1, 899, false, true) < 1);
  assert.equal(cameraEasingStep(0.1, 900, false, true), 1);
  assert.equal(cameraEasingStep(0.1, 5000, false, true), 1);
  assert(cameraEasingStep(0.016, 1000, false, false) < 1);
  assert.equal(cameraEasingStep(0.016, 0, true, false), 1);
});

test("live fleet updates existing instance buffers without new geometry", () => {
  const positions = Array.from({length:240}, (_, i) => ({id:String(i),x:i,z:0,bearing:0}));
  const fleet = makeMapFleet(0x176bb1, positions);
  const resources = fleet.children.map(mesh => [mesh.geometry, mesh.material, mesh.instanceMatrix]);
  for (let frame=0; frame<30; frame++) {
    fleet.userData.updatePositions(positions.map(p => ({...p, z:frame * .05, bearing:90, visible:p.id !== "0"})));
  }
  assert.equal(fleet.children.length, 7);
  fleet.children.forEach((mesh,i) => {
    assert.equal(mesh.geometry,resources[i][0]);
    assert.equal(mesh.material,resources[i][1]);
    assert.equal(mesh.instanceMatrix,resources[i][2]);
    assert.equal(mesh.castShadow,false);
    assert(mesh.count<=480);
    for(const value of mesh.instanceMatrix.array) assert(Number.isFinite(value));
  });
  const matrix = new THREE.Matrix4();
  fleet.children[0].getMatrixAt(0,matrix);
  assert.equal(matrix.determinant(),0,"Expired vehicle is hidden without reallocating fleet");
});

const motionVehicle = {id:"A-1",lat:40.75,lon:-74,bearing:0,positionSource:"estimated",motion:{path:[[-74,40.75],[-73.99,40.75],[-73.99,40.76]],departureTime:100,arrivalTime:180,expiresAt:170}};
test("estimated motion follows curved track geometry and stops when evidence expires", () => {
  const early = vehiclePose(motionVehicle,110);
  assert.equal(early.lat,40.75);
  assert(early.lon > -74 && early.lon < -73.99);
  assert.equal(early.bearing,90);
  const late = vehiclePose(motionVehicle,160);
  assert.equal(late.lon,-73.99);
  assert(late.lat>40.75 && late.lat<40.76);
  assert.equal(late.bearing,0);
  assert.equal(vehiclePose(motionVehicle,171).visible,false);
  assert.equal(vehiclePose(motionVehicle,170).visible,false,"Exact expiry does not leave a stopped ghost");
  assert.equal(vehiclePose(motionVehicle,500).moving,false);
  assert.equal(vehiclePose(motionVehicle,99).moving,false);
});

test("paused and reduced-motion poses remain tappable where drawn, but still expire", () => {
  const drawn = vehiclePose(motionVehicle,110);
  const current = vehiclePose(motionVehicle,160);
  const frozen = displayPose(current,drawn,false);
  assert.equal(frozen.lon,drawn.lon);
  assert.equal(frozen.lat,drawn.lat);
  assert.equal(frozen.moving,true,"Resuming remains possible before expiry");
  assert.deepEqual(displayPose(current,drawn,true),current);
  assert.equal(displayPose(vehiclePose(motionVehicle,170),drawn,false).visible,false);
  assert.equal(vehicleExpiry(motionVehicle),170);
});

test("station anchors and railroad snapshots expire without requiring animation", () => {
  const anchor = {id:"at-stop",lat:40.75,lon:-74,positionSource:"estimated",timestamp:100};
  assert.equal(vehiclePose(anchor,189).visible,true);
  assert.equal(vehiclePose(anchor,190).visible,false);
  assert.equal(vehicleExpiry(anchor),190);
  const reported = {...anchor,positionSource:"reported"};
  assert.equal(vehiclePose(reported,279).visible,true);
  assert.equal(vehiclePose(reported,280).visible,false);
});

test("reported positions stay still and malformed motion never fabricates movement", () => {
  const reported={id:"mnr-1",lat:40.75,lon:-74,bearing:45,positionSource:"reported"};
  assert.deepEqual(vehiclePose(reported,500),{lat:40.75,lon:-74,bearing:45,moving:false,visible:true});
  for(const motion of [{...motionVehicle.motion,arrivalTime:50},{...motionVehicle.motion,path:[[NaN,40],[-74,41]]},{...motionVehicle.motion,path:[]}]) {
    const pose=vehiclePose({...motionVehicle,motion},150);
    assert.equal(pose.moving,false);
    assert.equal(pose.lat,40.75);
    assert.equal(pose.lon,-74);
  }
});

test("view budget retains selected trains and closest candidates deterministically", () => {
  const vehicles=Array.from({length:600},(_,i)=>({id:String(i).padStart(3,"0"),lat:40.7+i*.001,lon:-74,positionSource:"reported"}));
  const kept=boundedFleet(vehicles,"599",{lat:40.7,lon:-74},240);
  assert.equal(kept.length,240);
  assert.equal(kept[0].id,"599");
  assert.equal(kept[1].id,"000");
  assert.equal(kept.at(-1).id,"238");
  assert.deepEqual(kept,boundedFleet([...vehicles].reverse(),"599",{lat:40.7,lon:-74},240));
});

test("panning across the city replaces capped membership while reusing GPU storage", () => {
  const vehicles=Array.from({length:600},(_,i)=>({id:String(i),lat:40.5+i*.0007,lon:-74.1+i*.0005,positionSource:"reported"}));
  const first=boundedFleet(vehicles,null,{lat:40.5,lon:-74.1},240);
  const positions=first.map(v=>({id:v.id,x:v.lon,z:v.lat,bearing:90}));
  const fleet=makeMapFleet(0x0062cf,positions);
  const buffers=fleet.children.map(mesh=>({geometry:mesh.geometry,material:mesh.material,matrix:mesh.instanceMatrix}));
  const next=boundedFleet(vehicles,null,{lat:40.92,lon:-73.8},240);
  assert.notEqual(first[0].id,next[0].id);
  assert.equal(next[0].id,"599");
  positions.length=10;
  fleet.userData.updatePositions(positions);
  // A later viewport may fill the pool again after an expiry reduced it.
  next.forEach((v,i)=>{positions[i]={id:v.id,x:v.lon,z:v.lat,bearing:90};});
  fleet.userData.updatePositions(positions);
  const matrix=new THREE.Matrix4(),point=new THREE.Vector3();
  fleet.children[0].getMatrixAt(0,matrix);
  point.setFromMatrixPosition(matrix);
  assert(Math.abs(point.x-next[0].lon)<.00001);
  assert(Math.abs(point.z-next[0].lat)<.00001);
  fleet.children.forEach((mesh,i)=>{
    assert.equal(mesh.geometry,buffers[i].geometry);
    assert.equal(mesh.material,buffers[i].material);
    assert.equal(mesh.instanceMatrix,buffers[i].matrix);
  });
  assert.equal(fleet.children[0].count,240);
  assert.equal(fleet.children[1].count,480);
});

test("city route annotations restore model depth in the shared backdrop without replacing geometry", async () => {
  // Match the existing route-handler harness: execute the actual TypeScript
  // source on every supported Node version, including 22.13 without CLI flags.
  const file = new URL("../lib/scene/city.ts", import.meta.url);
  let source = stripTypeScriptTypes(await readFile(file, "utf8"), { mode: "strip" });
  source = source.replace(/from (["'])([^"']+)\1/g, (_, quote, path) =>
    `from ${quote}${path.startsWith(".") ? new URL(path, file).href : import.meta.resolve(path)}${quote}`);
  const { makeCity } = await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));
  const path = [[-73.98, 40.75], [-73.97, 40.76]];
  const city = makeCity({ land: [], routes: [{ id: "D", color: "#ff6319", paths: [path] }] }, {
    systems: {
      lirr: { shapes: [{ id: "lirr-test", routeId: "1", coordinates: path }] },
      mnr: { shapes: [{ id: "mnr-test", routeId: "1", coordinates: path }] },
    },
  });
  const routes = [];
  Object.values(city.routeGroups).forEach(group => group.traverse(object => {
    if (object.isLine) routes.push({ object, geometry: object.geometry, material: object.material });
  }));
  assert.equal(routes.length, 3, "All three rail systems participate");
  const background = city.group.clone();
  const backdropRoutes = [];
  background.traverse(object => { if (object.isLine) backdropRoutes.push(object); });
  assert.equal(backdropRoutes.length, routes.length);
  for (const backdrop of backdropRoutes)
    assert(routes.some(route => route.material === backdrop.material), "The model backdrop shares route materials");

  for (const enabled of [true, false, true]) {
    city.setMapAnnotations(enabled);
    for (const { object, geometry, material } of routes) {
      assert.equal(object.geometry, geometry, "View changes reuse route geometry");
      assert.equal(object.material, material, "View changes reuse materials");
      assert.equal(material.depthTest, !enabled, "Only city routes bypass depth testing");
      assert.equal(material.depthWrite, !enabled);
      assert.equal(object.renderOrder, enabled ? 10 : 0);
    }
    for (const backdrop of backdropRoutes) {
      assert.equal(backdrop.material.depthTest, !enabled, "Train model geometry must occlude backdrop routes");
      assert.equal(backdrop.material.depthWrite, !enabled);
    }
  }
});
