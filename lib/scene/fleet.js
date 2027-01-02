import * as THREE from "three";

/**
 * Map-scale rolling stock, with one instanced draw per material. A full fleet
 * costs the same seven draw calls as a single marker. These are enlarged model
 * symbols at feed-supported positions, not actual train lengths or exact equipment.
 * @param {number} accent
 * @param {{id:string,x:number,z:number,bearing?:number,color?:number|string}[]} positions
 */
export function makeMapFleet(accent, positions) {
  const fleet = new THREE.Group();
  fleet.name = "Live train positions";
  if (!positions.length) return fleet;
  const capacity = positions.length;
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
      color: 0xffffff,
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
  const instanceColor = new THREE.Color();
  const meshes = parts.map((boxes, index) => {
    const mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1), materials[index], capacity * boxes.length,
    );
    mesh.name = `fleet-material-${index}`;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Moving vehicles are tiny at map scale. Static city shadows provide depth
    // without redrawing a shadow atlas for every train animation frame.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    // A fleet may span the whole city. Let the camera clip triangles; computing
    // a new fleet bounding volume every animation frame is unnecessary work.
    mesh.frustumCulled = false;
    fleet.add(mesh);
    return mesh;
  });
  /** Update shared GPU buffers without recreating geometry or materials.
   * @param {{id:string,x:number,z:number,bearing?:number,visible?:boolean,color?:number|string}[]} next
   */
  const update = (next) => {
    meshes.forEach((mesh, materialIndex) => {
      const boxes = parts[materialIndex];
      next.slice(0, capacity).forEach((position, vehicleIndex) => {
        base.position.set(position.x, 0, position.z);
        base.scale.setScalar(position.visible === false ? 0 : 1);
        base.rotation.y = Math.PI / 2 - ((Number.isFinite(position.bearing) ? Number(position.bearing) : 0) * Math.PI) / 180;
        base.updateMatrix();
        boxes.forEach(([length, height, width, x, y, z], partIndex) => {
          part.position.set(x, y, z);
          part.scale.set(length, height, width);
          part.updateMatrix();
          matrix.multiplyMatrices(base.matrix, part.matrix);
          mesh.setMatrixAt(vehicleIndex * boxes.length + partIndex, matrix);
          if (materialIndex === 3) mesh.setColorAt(vehicleIndex * boxes.length + partIndex, instanceColor.set(position.color ?? accent));
        });
      });
      mesh.count = Math.min(next.length, capacity) * boxes.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  };
  update(positions);
  meshes.forEach(mesh => mesh.computeBoundingSphere());
  fleet.userData.updatePositions = update;
  return fleet;
}
