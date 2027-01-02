import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type TrainSystem = "subway" | "lirr" | "mnr";
export const trainColors: Record<TrainSystem, number> = {
  subway: 0xde4436,
  lirr: 0x176bb1,
  mnr: 0xc84338,
};

/** Original, stylized rolling-stock models. They are not exact fleet replicas. */
export function makeTrain(system: TrainSystem, cars = 3, accent?: THREE.ColorRepresentation) {
  const train = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({
    color: 0xc1c9c8,
    metalness: 0.72,
    roughness: 0.31,
  });
  const roof = new THREE.MeshStandardMaterial({
    color: 0x8b9695,
    metalness: 0.6,
    roughness: 0.48,
  });
  const stripe = new THREE.MeshStandardMaterial({
    color: accent ?? trainColors[system],
    metalness: 0.18,
    roughness: 0.34,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x162c35,
    metalness: 0.22,
    roughness: 0.17,
  });
  const rubber = new THREE.MeshStandardMaterial({
    color: 0x20282b,
    roughness: 0.9,
  });
  const silver = new THREE.MeshStandardMaterial({
    color: 0xd8dfd9,
    metalness: 0.8,
    roughness: 0.25,
  });
  const warm = new THREE.MeshStandardMaterial({
    color: 0xffe9ac,
    emissive: 0xffe2a0,
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });
  const red = new THREE.MeshStandardMaterial({
    color: 0xb2211c,
    roughness: 0.4,
  });
  const wheels: THREE.Object3D[] = [];
  const mesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
  ) => {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  };
  const box = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
  ) => mesh(new THREE.BoxGeometry(w, h, d), mat, parent, x, y, z);
  const length = system === "subway" ? 14.4 : 17.5;
  const width = 3.15;
  for (let carIndex = 0; carIndex < cars; carIndex++) {
    const car = new THREE.Group();
    car.position.x = (carIndex - (cars - 1) / 2) * (length + 0.65);
    train.add(car);
    // The curved roof and inset lower body give stainless steel a readable edge highlight.
    box(car, length, 2.65, width, 0, 2.48, 0, steel);
    box(car, length - 0.25, 0.7, width - 0.2, 0, 1.13, 0, rubber);
    const cap = mesh(
      new THREE.CylinderGeometry(
        width / 2,
        width / 2,
        length,
        18,
        1,
        false,
        0,
        Math.PI,
      ),
      roof,
      car,
      0,
      3.78,
      0,
    );
    cap.rotation.set(0, 0, Math.PI / 2);
    cap.scale.x = 0.29;
    box(car, length - 0.35, 0.12, width + 0.015, 0, 2.05, 0, stripe);
    if (system !== "subway")
      box(car, length - 0.35, 0.27, width + 0.025, 0, 2.35, 0, stripe);
    const doors = system === "subway" ? [-4.95, 0, 4.95] : [-5.8, 5.8];
    for (const side of [-1, 1]) {
      // Corrugations are narrow enough to catch grazing light without a noisy texture.
      for (let rib = 0; rib < 4; rib++)
        box(
          car,
          length - 0.35,
          0.035,
          0.03,
          0,
          1.4 + rib * 0.15,
          side * 1.59,
          silver,
        );
      for (const door of doors) {
        box(car, 1.25, 2.43, 0.055, door, 2.43, side * 1.6, roof);
        box(car, 1.11, 2.32, 0.065, door, 2.43, side * 1.63, steel);
        box(car, 0.045, 2.31, 0.035, door, 2.43, side * 1.67, rubber);
        for (const offset of [-0.28, 0.28])
          box(car, 0.41, 0.67, 0.035, door + offset, 2.95, side * 1.68, glass);
      }
      for (let x = -length / 2 + 1.05; x < length / 2 - 0.7; x += 1.28) {
        if (doors.some((door) => Math.abs(door - x) < 1.15)) continue;
        box(car, 1.04, 0.96, 0.065, x, 2.91, side * 1.61, rubber);
        box(car, 0.91, 0.82, 0.075, x, 2.91, side * 1.65, glass);
        box(car, 0.83, 0.035, 0.08, x, 3.23, side * 1.66, silver);
      }
      box(car, 2.15, 0.3, 0.06, -length / 2 + 2.15, 3.59, side * 1.63, rubber);
      for (let i = 0; i < 6; i++)
        box(
          car,
          0.15,
          0.035,
          0.065,
          -length / 2 + 1.5 + i * 0.23,
          3.59,
          side * 1.66,
          warm,
        );
    }
    // Air-conditioning housings, brake equipment, and four visible wheelsets per car.
    for (const x of [-length / 3, length / 3]) {
      box(car, 2.7, 0.3, 1.8, x, 4.31, 0, roof);
      for (let vent = -1; vent <= 1; vent++)
        box(car, 0.06, 0.025, 1.55, x + vent * 0.45, 4.47, 0, rubber);
    }
    for (const bogieX of [-length * 0.31, length * 0.31]) {
      box(car, 2.8, 0.48, 2.65, bogieX, 0.65, 0, rubber);
      for (const axleX of [-0.85, 0.85]) {
        const axle = new THREE.Group();
        axle.position.set(bogieX + axleX, 0.44, 0);
        car.add(axle);
        wheels.push(axle);
        for (const side of [-1, 1]) {
          const wheel = mesh(
            new THREE.CylinderGeometry(0.45, 0.45, 0.23, 12),
            rubber,
            axle,
            0,
            0,
            side * 1.18,
          );
          wheel.rotation.x = Math.PI / 2;
          const hub = mesh(
            new THREE.CylinderGeometry(0.2, 0.2, 0.25, 12),
            roof,
            axle,
            0,
            0,
            side * 1.2,
          );
          hub.rotation.x = Math.PI / 2;
        }
      }
    }
    if (carIndex < cars - 1)
      box(car, 0.65, 2.25, 1.85, length / 2 + 0.31, 2.45, 0, rubber);
    if (carIndex === cars - 1) {
      const frontX = length / 2 + 0.035;
      box(
        car,
        0.08,
        2.2,
        width - 0.22,
        frontX,
        2.54,
        0,
        system === "subway" ? steel : stripe,
      );
      box(car, 0.1, 1.03, 2.65, frontX + 0.06, 3.06, 0, rubber);
      box(car, 0.12, 0.84, 2.42, frontX + 0.08, 3.09, 0, glass);
      box(car, 0.13, 0.96, 0.07, frontX + 0.1, 3.06, 0, silver);
      for (const z of [-1.04, 1.04]) {
        mesh(
          new THREE.SphereGeometry(0.14, 10, 6),
          warm,
          car,
          frontX + 0.12,
          2.03,
          z,
        );
        mesh(
          new THREE.SphereGeometry(0.08, 8, 6),
          red,
          car,
          frontX + 0.12,
          1.75,
          z,
        );
      }
      box(car, 0.4, 0.3, 0.5, frontX + 0.3, 0.8, 0, rubber);
    }
  }
  // Merge the static metalwork by material: detailed windows/doors need not
  // become hundreds of separate draw calls on a phone. Only wheelsets animate.
  train.updateMatrixWorld(true);
  const batches = new Map<
    THREE.Material,
    { parts: THREE.BufferGeometry[]; objects: THREE.Mesh[] }
  >();
  train.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || Array.isArray(object.material))
      return;
    let ancestor: THREE.Object3D | null = object.parent;
    while (ancestor && ancestor !== train) {
      if (wheels.includes(ancestor)) return;
      ancestor = ancestor.parent;
    }
    let batch = batches.get(object.material);
    if (!batch) {
      batch = { parts: [], objects: [] };
      batches.set(object.material, batch);
    }
    batch.parts.push(object.geometry.clone().applyMatrix4(object.matrixWorld));
    batch.objects.push(object);
  });
  for (const [material, batch] of batches) {
    const geometry = mergeGeometries(batch.parts, false);
    if (geometry) {
      const joined = new THREE.Mesh(geometry, material);
      joined.castShadow = true;
      joined.receiveShadow = true;
      train.add(joined);
      for (const object of batch.objects) {
        object.removeFromParent();
        object.geometry.dispose();
      }
    }
    for (const part of batch.parts) part.dispose();
  }
  train.userData.wheels = wheels;
  return train;
}

export function makeTrack(length = 70, width = 5) {
  const track = new THREE.Group();
  const ballast = new THREE.MeshStandardMaterial({
    color: 0x7e847c,
    roughness: 1,
  });
  const iron = new THREE.MeshStandardMaterial({
    color: 0x8e9996,
    metalness: 0.8,
    roughness: 0.28,
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0x4f4c41,
    roughness: 0.93,
  });
  const bed = new THREE.Mesh(
    new THREE.BoxGeometry(length, 0.28, width),
    ballast,
  );
  bed.position.y = -0.12;
  bed.receiveShadow = true;
  track.add(bed);
  const sleepers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.32, 0.13, width - 0.7),
    wood,
    Math.floor(length / 0.72),
  );
  const transform = new THREE.Object3D();
  for (let i = 0; i < sleepers.count; i++) {
    transform.position.set(-length / 2 + i * 0.72, 0.06, 0);
    transform.updateMatrix();
    sleepers.setMatrixAt(i, transform.matrix);
  }
  sleepers.receiveShadow = true;
  track.add(sleepers);
  for (const z of [-1.18, 1.18]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(length, 0.17, 0.13),
      iron,
    );
    rail.position.set(0, 0.2, z);
    rail.receiveShadow = true;
    rail.castShadow = true;
    track.add(rail);
  }
  return track;
}
