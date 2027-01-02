import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { needsTrainCutaway } from "./cutaway.js";

export const cityBounds = {
  west: -74.26,
  east: -73.70,
  south: 40.49,
  north: 40.93,
};
export const toWorld = (lon: number, lat: number) =>
  new THREE.Vector3((lon + 73.97) * 760, 1.2, -(lat - 40.7525) * 1000);
export const isOnTable = (lon: number, lat: number) =>
  lon >= cityBounds.west &&
  lon <= cityBounds.east &&
  lat >= cityBounds.south &&
  lat <= cityBounds.north;
export type MapData = {
  land: { name: string; polygons: number[][][] }[];
  routes: { id: string; color: string; paths: number[][][] }[];
};
export type RailMapData = {
  systems?: Record<
    string,
    { shapes?: { id: string; routeId: string; coordinates: number[][] }[] }
  >;
};

function clipPolygon(polygon: number[][]): number[][] {
  let points = polygon;
  const limits: [number, number, boolean][] = [
    [0, cityBounds.west, true],
    [0, cityBounds.east, false],
    [1, cityBounds.south, true],
    [1, cityBounds.north, false],
  ];
  for (const [axis, bound, above] of limits) {
    const result: number[][] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      const aIn = above ? a[axis] >= bound : a[axis] <= bound;
      const bIn = above ? b[axis] >= bound : b[axis] <= bound;
      if (aIn) result.push(a);
      if (aIn !== bIn) {
        const t = (bound - a[axis]) / (b[axis] - a[axis]);
        result.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    points = result;
    if (!points.length) break;
  }
  return points;
}

function inside(x: number, y: number, polygon: number[][]) {
  let yes = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a[1] > y !== b[1] > y &&
      x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
    )
      yes = !yes;
  }
  return yes;
}

function line(
  points: THREE.Vector3[],
  color: number | string,
  parent: THREE.Object3D,
  opacity = 1,
) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const object = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({ color, transparent: opacity !== 1, opacity }),
  );
  parent.add(object);
  return object;
}

/** Collapse independent strokes of the same material into one draw call. */
function batchLines(parent: THREE.Group) {
  const batches = new Map<
    string,
    THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>[]
  >();
  for (const child of parent.children) {
    if (
      !(child instanceof THREE.Line) ||
      child instanceof THREE.LineSegments ||
      !(child.material instanceof THREE.LineBasicMaterial)
    )
      continue;
    const key = `${child.material.color.getHex()}:${child.material.opacity}`;
    const batch = batches.get(key) || [];
    batch.push(
      child as THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>,
    );
    batches.set(key, batch);
  }
  for (const lines of batches.values()) {
    if (lines.length < 2) continue;
    const segments: number[] = [];
    for (const stroke of lines) {
      const position = stroke.geometry.getAttribute("position");
      for (let i = 1; i < position.count; i++)
        segments.push(
          position.getX(i - 1),
          position.getY(i - 1),
          position.getZ(i - 1),
          position.getX(i),
          position.getY(i),
          position.getZ(i),
        );
    }
    const material = lines[0].material;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(segments, 3),
    );
    parent.add(new THREE.LineSegments(geometry, material));
    for (const stroke of lines) {
      parent.remove(stroke);
      stroke.geometry.dispose();
      if (stroke.material !== material) stroke.material.dispose();
    }
  }
}

export function makeTable() {
  const group = new THREE.Group();
  const center = toWorld((cityBounds.west + cityBounds.east) / 2, (cityBounds.south + cityBounds.north) / 2);
  const width = (cityBounds.east - cityBounds.west) * 760;
  const depth = (cityBounds.north - cityBounds.south) * 1000;
  group.position.set(center.x, 0, center.z);
  const stone = new THREE.MeshStandardMaterial({
    color: 0x243b3e,
    roughness: 0.72,
  });
  const brass = new THREE.MeshStandardMaterial({
    color: 0xae9361,
    roughness: 0.38,
    metalness: 0.65,
  });
  const water = new THREE.MeshStandardMaterial({
    color: 0x40696d,
    roughness: 0.39,
    metalness: 0.22,
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(width + 3, 5, depth + 3), stone);
  base.position.y = -3.1;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);
  const rim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 3.25, 0.22, depth + 3.25),
    brass,
  );
  rim.position.y = -0.65;
  group.add(rim);
  const sea = new THREE.Mesh(new THREE.BoxGeometry(width + 1, 0.48, depth + 1), water);
  sea.position.y = -0.3;
  sea.receiveShadow = true;
  group.add(sea);
  // Shallow, etched water-lines read as a physical cartographic table.
  for (let z = -depth / 2; z <= depth / 2; z += 8)
    line(
      [new THREE.Vector3(-width / 2, -0.045, z), new THREE.Vector3(width / 2, -0.045, z)],
      0x6f9290,
      group,
      0.18,
    );
  batchLines(group);
  return group;
}

export function makeCity(data: MapData, rail: RailMapData | null) {
  const group = new THREE.Group();
  const land = new THREE.MeshStandardMaterial({
    color: 0xd6d0b8,
    roughness: 0.94,
  });
  const edge = new THREE.MeshStandardMaterial({
    color: 0xaca98f,
    roughness: 0.92,
  });
  const polygons: { name: string; points: number[][] }[] = [];
  const landParts: THREE.BufferGeometry[][] = [[], []];
  for (const borough of data.land)
    for (const source of borough.polygons) {
      const clipped = clipPolygon(source);
      if (clipped.length < 3) continue;
      const points = clipped.map(([lon, lat]) => {
        const p = toWorld(lon, lat);
        return [p.x, p.z];
      });
      polygons.push({ name: borough.name, points });
      const shape = new THREE.Shape();
      points.forEach(([x, z], i) =>
        i ? shape.lineTo(x, -z) : shape.moveTo(x, -z),
      );
      shape.closePath();
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: 1.1,
        bevelEnabled: false,
        curveSegments: 1,
      });
      geometry.rotateX(-Math.PI / 2);
      // Separate top/sides once, then batch the borough islands into two
      // material draws. Small harbor islands should not cost one draw each.
      for (const section of geometry.groups) {
        const part = new THREE.BufferGeometry();
        for (const [name, attribute] of Object.entries(geometry.attributes)) {
          const values = new Float32Array(section.count * attribute.itemSize);
          for (let i = 0; i < section.count; i++)
            for (let axis = 0; axis < attribute.itemSize; axis++)
              values[i * attribute.itemSize + axis] = attribute.getComponent(section.start + i, axis);
          part.setAttribute(name, new THREE.Float32BufferAttribute(values, attribute.itemSize));
        }
        landParts[section.materialIndex || 0].push(part);
      }
      geometry.dispose();
      line(
        points.map(([x, z]) => new THREE.Vector3(x, 1.12, z)),
        0xeee6ce,
        group,
      );
    }
  for (const [index, parts] of landParts.entries()) {
    if (!parts.length) continue;
    const geometry = mergeGeometries(parts, false);
    parts.forEach(part => part.dispose());
    if (!geometry) continue;
    const boroughs = new THREE.Mesh(geometry, index ? edge : land);
    boroughs.name = index ? "Borough shoreline edges" : "Borough geography";
    boroughs.castShadow = true;
    boroughs.receiveShadow = true;
    group.add(boroughs);
  }
  let randomSeed = 1847;
  const random = () => {
    randomSeed = (randomSeed * 1664525 + 1013904223) >>> 0;
    return randomSeed / 4294967296;
  };
  const buildings: {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    tone: number;
    rotation: number;
  }[] = [];
  const parkA = toWorld(-73.9819, 40.7681),
    parkB = toWorld(-73.9495, 40.8006);
  const vx = parkB.x - parkA.x,
    vz = parkB.z - parkA.z;
  const parkLengthSquared = vx * vx + vz * vz,
    parkLength = Math.sqrt(parkLengthSquared);
  // An intentionally illustrated city: real shoreline, simplified street blocks.
  // Manhattan blocks use the island's street-grid bearing, not a random cloud.
  for (const borough of polygons.filter((p) => p.points.length > 8)) {
    const angle = borough.name === "Manhattan" ? -0.49 : -0.08;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const xs = borough.points.map((point) => point[0]),
      zs = borough.points.map((point) => point[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs);
    for (let u = -110; u < 111; u += 2.8)
      for (let v = -110; v < 111; v += 3.2) {
        const x = u * c - v * s,
          z = u * s + v * c;
        // Reject points outside a polygon's box before walking its shoreline.
        if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
        if (!inside(x, z, borough.points) || random() > 0.89) continue;
        const lat = 40.7525 - z / 1000;
        // Central Park's long green rectangle is a navigational anchor.
        const t = ((x - parkA.x) * vx + (z - parkA.z) * vz) / parkLengthSquared;
        const across =
          Math.abs((x - parkA.x) * vz - (z - parkA.z) * vx) / parkLength;
        if (borough.name === "Manhattan" && t > 0 && t < 1 && across < 3.5)
          continue;
        const skyline =
          borough.name === "Manhattan" &&
          ((lat > 40.742 && lat < 40.766) || (lat > 40.702 && lat < 40.718));
        const midtown =
          borough.name === "Manhattan" && lat > 40.742 && lat < 40.766;
        // Low relief supplies geographic texture, not surveyed building
        // heights. Keep the transit network readable at station zoom.
        const height =
          (skyline ? 0.32 : 0.18) +
          Math.pow(random(), 3) * (midtown ? 0.7 : skyline ? 0.5 : 0.32);
        buildings.push({
          x,
          z,
          w: 1.2 + random() * 0.75,
          d: 1.5 + random() * 0.8,
          h: height,
          tone: random(),
          rotation: -angle,
        });
      }
  }
  const buildingMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xe5dfca, roughness: 0.79 }),
    buildings.length,
  );
  const dummy = new THREE.Object3D(),
    color = new THREE.Color();
  buildings.forEach((b, i) => {
    dummy.position.set(b.x, 1.12 + b.h / 2, b.z);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.rotation.y = b.rotation;
    dummy.updateMatrix();
    buildingMesh.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.12, 0.1, 0.61 + b.tone * 0.19);
    buildingMesh.setColorAt(i, color);
  });
  buildingMesh.castShadow = true;
  buildingMesh.receiveShadow = true;
  buildingMesh.name = "Illustrated city buildings";
  buildingMesh.computeBoundingSphere();
  buildingMesh.computeBoundingBox();
  group.add(buildingMesh);
  const parkCenter = parkA.clone().add(parkB).multiplyScalar(0.5);
  const park = new THREE.Mesh(
    new THREE.BoxGeometry(6.6, 0.08, parkA.distanceTo(parkB)),
    new THREE.MeshStandardMaterial({ color: 0x789372, roughness: 1 }),
  );
  park.position.set(parkCenter.x, 1.17, parkCenter.z);
  park.rotation.y = Math.atan2(parkB.x - parkA.x, parkB.z - parkA.z);
  park.receiveShadow = true;
  group.add(park);
  const trees = new THREE.InstancedMesh(
    new THREE.ConeGeometry(0.48, 1.2, 5),
    new THREE.MeshStandardMaterial({ color: 0x4d7154, roughness: 1 }),
    100,
  );
  for (let i = 0; i < 100; i++) {
    const t = random(),
      offset = (random() - 0.5) * 5.7;
    const center = parkA.clone().lerp(parkB, t);
    const perp = parkB.clone().sub(parkA).normalize();
    dummy.position.set(
      center.x + perp.z * offset,
      1.85,
      center.z - perp.x * offset,
    );
    dummy.scale.setScalar(0.7 + random() * 0.6);
    dummy.rotation.set(0, random() * Math.PI, 0);
    dummy.updateMatrix();
    trees.setMatrixAt(i, dummy.matrix);
  }
  trees.castShadow = true;
  group.add(trees);
  const landmarks: { root: THREE.Group; x: number; z: number; w: number; d: number; h: number }[] = [];
  const addLandmark = (
    lon: number,
    lat: number,
    height: number,
    width: number,
    spire = 0,
  ) => {
    const p = toWorld(lon, lat);
    const landmark = new THREE.Group();
    landmark.position.set(p.x, 1.12, p.z);
    group.add(landmark);
    landmarks.push({ root: landmark, x: p.x, z: p.z, w: width, d: width, h: height * 1.16 + spire });
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe8e5d7,
      metalness: 0.15,
      roughness: 0.4,
    });
    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, width),
      mat,
    );
    tower.position.set(0, height / 2, 0);
    tower.castShadow = true;
    tower.receiveShadow = true;
    landmark.add(tower);
    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.58, height * 0.16, width * 0.58),
      mat,
    );
    crown.position.set(0, height * 1.08, 0);
    crown.castShadow = true;
    landmark.add(crown);
    if (spire) {
      const needle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.18, spire, 8),
        mat,
      );
      needle.position.set(0, height * 1.16 + spire / 2, 0);
      landmark.add(needle);
    }
  };
  // Landmarks retain depth without towering over nearby station labels.
  addLandmark(-73.9857, 40.7484, 6.5, 1.9, 1.3); // Empire State
  addLandmark(-74.0134, 40.7127, 8, 2.1, 1.5); // One World Trade Center
  addLandmark(-73.9756, 40.7516, 5.5, 1.7, 1); // Chrysler
  const routeGroups: Record<string, THREE.Group> = {
    subway: new THREE.Group(),
    lirr: new THREE.Group(),
    mnr: new THREE.Group(),
  };
  const addPath = (
    path: number[][],
    color: number | string,
    parent: THREE.Group,
  ) => {
    let run: THREE.Vector3[] = [];
    const finish = () => {
      if (run.length > 1) line(run, color, parent);
      // A single in-bounds point cannot bridge an out-of-bounds excursion.
      run = [];
    };
    for (const [lon, lat] of path) {
      if (!isOnTable(lon, lat)) {
        finish();
        continue;
      }
      const p = toWorld(lon, lat);
      p.y = 1.34;
      run.push(p);
    }
    finish();
  };
  for (const route of data.routes) {
    const routeGroup = new THREE.Group();
    routeGroup.name = `subway-route-${route.id}`;
    routeGroup.userData.routeId = route.id;
    for (const path of route.paths) addPath(path, route.color, routeGroup);
    batchLines(routeGroup);
    if (routeGroup.children.length) routeGroups.subway.add(routeGroup);
  }
  for (const system of ["lirr", "mnr"])
    for (const shape of rail?.systems?.[system]?.shapes || [])
      addPath(
        shape.coordinates,
        system === "lirr" ? 0x1976bd : 0xc13f35,
        routeGroups[system],
      );
  Object.values(routeGroups).forEach((routeGroup) => {
    batchLines(routeGroup);
    group.add(routeGroup);
  });
  const setMapAnnotations = (enabled: boolean) => {
    // Only the live map draws paths above its decorative blocks. The model
    // backdrop shares these materials and must respect platform/train depth.
    Object.values(routeGroups).forEach((routeGroup) => {
      routeGroup.traverse((object) => {
        if (object instanceof THREE.Line) {
          const material = object.material as THREE.LineBasicMaterial;
          material.depthTest = !enabled;
          material.depthWrite = !enabled;
          object.renderOrder = enabled ? 10 : 0;
        }
      });
    });
  };
  setMapAnnotations(true);
  batchLines(group);
  let cutawayActive = false;
  const setTrainCutaway = (focus: THREE.Vector3 | null, camera?: THREE.Vector3) => {
    if (!focus && !cutawayActive) return;
    cutawayActive = !!focus;
    buildings.forEach((building, index) => {
      const height = needsTrainCutaway(building, focus, camera) ? 0.18 : building.h;
      dummy.position.set(building.x, 1.12 + height / 2, building.z);
      dummy.scale.set(building.w, height, building.d);
      dummy.rotation.set(0, building.rotation, 0);
      dummy.updateMatrix();
      buildingMesh.setMatrixAt(index, dummy.matrix);
    });
    buildingMesh.instanceMatrix.needsUpdate = true;
    // Geometry remains inside the original full-height bounds. Restoring it
    // therefore never needs a per-frame bounding-volume rebuild.
    for (const landmark of landmarks)
      landmark.root.scale.y = needsTrainCutaway(landmark, focus, camera) ? 0.18 / landmark.h : 1;
    group.updateMatrixWorld(true);
  };
  return { group, routeGroups, setTrainCutaway, setMapAnnotations };
}
