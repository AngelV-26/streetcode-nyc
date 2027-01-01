/** Capture a pan before React schedules its updater. Pointer release may clear
 * the active gesture ref before that updater runs, so it must own its values. */
export function panCameraUpdate(gesture, point) {
  const { x, y, cx, cy } = gesture;
  const dx = point.x - x, dy = point.y - y;
  return (camera) => {
    if (![cx, cy, dx, dy, camera.z].every(Number.isFinite) || camera.z <= 0)
      return camera;
    return { ...camera, x: cx - dx / camera.z, y: cy - dy / camera.z };
  };
}

/** Hidden/resizing containers must not put a zero or NaN into the SVG viewBox. */
export function usableMapSize(width, height) {
  return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
}
