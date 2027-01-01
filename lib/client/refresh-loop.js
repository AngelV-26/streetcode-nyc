/** A single-flight refresh loop. Visibility/connection events can wake it immediately. */
export function createRefreshLoop({ run, canRun, onIdle = () => {}, intervalMs = 30000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer;
  let running = false;
  let stopped = false;
  let pendingForce = false;
  function schedule() {
    if (!stopped) timer = setTimer(() => void request(), intervalMs);
  }
  async function request({ force = false } = {}) {
    if (stopped) return;
    clearTimer(timer);
    if (running) {
      pendingForce ||= force;
      return;
    }
    if (!canRun(force)) {
      onIdle();
      schedule();
      return;
    }
    running = true;
    try { await run(); }
    finally {
      running = false;
      if (!stopped && pendingForce) {
        pendingForce = false;
        void request({ force: true });
      } else schedule();
    }
  }
  return { request, stop() { stopped = true; clearTimer(timer); } };
}
