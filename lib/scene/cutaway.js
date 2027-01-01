/**
 * Keep the inspected train at its reported map coordinate and clear only
 * illustrated buildings beside it or intersecting the close camera's sightline.
 * This is a presentation cutaway, not a claim about track/tunnel elevation.
 * @param {{x:number,z:number,w:number,d:number,h:number}} building
 * @param {{x:number,y:number,z:number}|null} focus
 * @param {{x:number,y:number,z:number}|undefined} camera
 */
export function needsTrainCutaway(building, focus, camera) {
  if (!focus) return false;
  const x = building.x - focus.x;
  const z = building.z - focus.z;
  const distance = Math.hypot(x, z);
  const radius = Math.hypot(building.w, building.d) / 2;
  if (distance <= 5 + radius) return true;
  if (!camera || distance > 24 + radius) return false;
  const cameraX = camera.x - focus.x;
  const cameraZ = camera.z - focus.z;
  const lengthSquared = cameraX * cameraX + cameraZ * cameraZ;
  if (lengthSquared < 1) return false;
  const along = (x * cameraX + z * cameraZ) / lengthSquared;
  if (along <= 0 || along >= 1) return false;
  const across = Math.hypot(x - along * cameraX, z - along * cameraZ);
  const sightHeight = focus.y + (camera.y - focus.y) * along;
  return across <= 2.8 + radius && building.h + 1.12 >= sightHeight - 1.4;
}
