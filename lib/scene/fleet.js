import * as THREE from "three";

/**
 * Map-scale rolling stock, with one instanced draw per material. A full fleet
 * costs the same seven draw calls as a single marker. These are enlarged model
 * symbols at reported coordinates, not actual train lengths or simulated GPS.
 * @param {number} accent
 * @param {{id:string,x:number,z:number,bearing?:number}[]} positions
 */
export function makeMapFleet(accent, positions) {
  const fleet = new THREE.Group();
  fleet.name = "Reported train positions";
  if (!positions.length) return fleet;
  const materials = [
    new THREE.MeshStandardMaterial({
      color: 0xcdd5d2,
      metalness: 0.62,
      roughness: 0.34,
    }),
    new THREE.MeshStandardMaterial({
      color: 0x899b9d,
      metalness: 0.5,
      roughness: 0.46,
    }),
    new THREE.MeshStandardMaterial({
      color: 0x132c36,
      metalness: 0.15,
      roughness: 0.24,
    }),
    new THREE.MeshStandardMaterial({
      color: accent,
      metalness: 0.12,
      roughness: 0.4,
    }),
    new THREE.MeshStandardMaterial({ color: 0x293438, roughness: 0.85 }),
    new THREE.MeshStandardMaterial({
      color: 0xffefbb,
      emissive: 0xffdf9a,
      emissiveIntensity: 0.15,
    }),
    new THREE.MeshStandardMaterial({ color: 0x9b2824, roughness: 0.55 }),
  ];
  // Dimensions and local position: length, height, width, x, y, z.
  // Positive local X is the cab; GTFS bearing 0 points toward map north (-Z).
  const parts = [
    [[3.25, 0.55, 0.82, 0, 1.92, 0]],
    [
      [3.1, 0.18, 0.71, -0.02, 2.28, 0],
      [0.7, 0.09, 0.5, -0.55, 2.4, 0],
    ],
    [
      [2.65, 0.19, 0.84, -0.1, 2.06, 0],
      [0.04, 0.22, 0.64, 1.64, 2.07, 0],
    ],
    [
      [3.27, 0.1, 0.84, 0, 1.83, 0],
      [0.04, 0.29, 0.75, 1.65, 1.83, 0],
    ],
    [[2.8, 0.14, 0.65, 0, 1.57, 0]],
    [
      [0.05, 0.075, 0.09, 1.68, 1.89, -0.25],
      [0.05, 0.075, 0.09, 1.68, 1.89, 0.25],
    ],
    [
      [0.05, 0.065, 0.08, -1.65, 1.89, -0.25],
      [0.05, 0.065, 0.08, -1.65, 1.89, 0.25],
    ],
  ];
  const base = new THREE.Object3D();
  const part = new THREE.Object3D();
  const matrix = new THREE.Matrix4();
  parts.forEach((boxes, index) => {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      materials[index],
      positions.length * boxes.length,
    );
    mesh.name = `fleet-material-${index}`;
    mesh.castShadow = index < 2;
    mesh.receiveShadow = true;
    positions.forEach((position, vehicleIndex) => {
      base.position.set(position.x, 0, position.z);
      base.rotation.y =
        Math.PI / 2 -
        ((Number.isFinite(position.bearing) ? Number(position.bearing) : 0) *
          Math.PI) /
          180;
      base.updateMatrix();
      boxes.forEach(([length, height, width, x, y, z], partIndex) => {
        part.position.set(x, y, z);
        part.scale.set(length, height, width);
        part.updateMatrix();
        matrix.multiplyMatrices(base.matrix, part.matrix);
        mesh.setMatrixAt(vehicleIndex * boxes.length + partIndex, matrix);
      });
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    fleet.add(mesh);
  });
  return fleet;
}
