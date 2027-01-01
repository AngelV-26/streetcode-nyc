/**
 * Coalesces invalidations into one animation frame and sleeps completely while
 * idle. Returning true from render keeps animation/damping running.
 * @param {{requestFrame:(callback:(time:number)=>void)=>number, cancelFrame:(id:number)=>void, render:(time:number)=>boolean}} options
 */
export function createFrameLoop({ requestFrame, cancelFrame, render }) {
  /** @type {number|null} */
  let pending = null;
  let disposed = false;
  function request() {
    if (disposed || pending !== null) return;
    pending = requestFrame(tick);
  }
  /** @param {number} time */
  function tick(time) {
    pending = null;
    if (disposed) return;
    if (render(time)) request();
  }
  function cancel() {
    if (pending !== null) cancelFrame(pending);
    pending = null;
  }
  return {
    request,
    cancel,
    dispose() {
      disposed = true;
      cancel();
    },
  };
}

/**
 * A tap is one short, stationary primary-pointer gesture. Pinches, cancelled
 * pointers, long presses and drags returning to their starting point are not taps.
 */
export function createTapTracker() {
  /** @type {Map<number,{x:number,y:number,time:number,moved:boolean,touch:boolean}>} */
  const active = new Map();
  let multiple = false;
  return {
    /** @param {{pointerId:number,clientX:number,clientY:number,timeStamp:number,pointerType:string,button:number}} event */
    down(event) {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      active.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        time: event.timeStamp,
        moved: false,
        touch: event.pointerType !== "mouse",
      });
      if (active.size > 1) multiple = true;
    },
    /** @param {{pointerId:number,clientX:number,clientY:number}} event */
    move(event) {
      const pointer = active.get(event.pointerId);
      if (!pointer) return false;
      if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8)
        pointer.moved = true;
      return pointer.moved || multiple;
    },
    /** @param {{pointerId:number,clientX:number,clientY:number,timeStamp:number}} event */
    up(event) {
      const pointer = active.get(event.pointerId);
      active.delete(event.pointerId);
      const tapped =
        !!pointer &&
        !multiple &&
        !pointer.moved &&
        event.timeStamp - pointer.time <= 550 &&
        Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) <= 8;
      if (!active.size) multiple = false;
      return tapped ? { touch: pointer.touch } : null;
    },
    /** @param {{pointerId:number}} event */
    cancel(event) {
      active.delete(event.pointerId);
      if (!active.size) multiple = false;
    },
    clear() {
      active.clear();
      multiple = false;
    },
  };
}

/** Keep the drawing buffer bounded even on large, high-DPI displays.
 * @param {number} width @param {number} height @param {number} deviceRatio @param {number} maxTextureSize
 */
export function scenePixelRatio(width, height, deviceRatio, maxTextureSize) {
  const w = Math.max(1, width),
    h = Math.max(1, height);
  const small = w < 650;
  return Math.min(
    Math.max(1, deviceRatio || 1),
    small ? 1.4 : 1.7,
    Math.sqrt((small ? 1_500_000 : 2_500_000) / (w * h)),
    Math.max(1, maxTextureSize) / Math.max(w, h),
  );
}
