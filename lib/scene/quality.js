/**
 * Observe the CPU duration of renderer.render only, never RAF gaps or network
 * time. Ignore shader warm-up and isolated stalls. Downgrade once per scene to
 * avoid quality oscillation and repeated buffer/shadow allocation.
 */
export function createRenderQualityMonitor() {
  let warmup = 2;
  let downgraded = false;
  /** @type {boolean[]} */
  const samples = [];
  return {
    /** @param {number} durationMs */
    observe(durationMs) {
      if (downgraded || !Number.isFinite(durationMs) || durationMs < 0)
        return false;
      if (warmup > 0) {
        warmup -= 1;
        return false;
      }
      samples.push(durationMs > 45);
      if (samples.length > 8) samples.shift();
      if (samples.length !== 8 || samples.filter(Boolean).length < 6)
        return false;
      downgraded = true;
      return true;
    },
  };
}

/** @param {number} width @param {boolean} reducedQuality */
export function sceneShadowSize(width, reducedQuality) {
  return width < 650
    ? reducedQuality
      ? 768
      : 1024
    : reducedQuality
      ? 1024
      : 2048;
}

/** @param {number} dtSeconds @param {number} elapsedMs @param {boolean} reducedMotion @param {boolean} reducedQuality */
export function cameraEasingStep(
  dtSeconds,
  elapsedMs,
  reducedMotion,
  reducedQuality,
) {
  if (reducedMotion || (reducedQuality && elapsedMs >= 900)) return 1;
  return 1 - Math.exp(-Math.max(0, Math.min(dtSeconds, 0.1)) * 5);
}
