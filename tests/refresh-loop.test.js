import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRefreshLoop } from '../lib/client/refresh-loop.js';
function harness(options = {}) {
  const timers = new Set();
  const loop = createRefreshLoop({ run: async () => {}, canRun: () => true, setTimer: fn => { timers.add(fn); return fn; }, clearTimer: fn => timers.delete(fn), ...options });
  return { loop, timers };
}
test('idle refresh suspends requests and recovers immediately when connectivity returns', async () => {
  let connected = false, calls = 0, idles = 0;
  const { loop, timers } = harness({ canRun: () => connected, run: async () => { calls++; }, onIdle: () => { idles++; } });
  await loop.request({ force: true });
  assert.equal(calls, 0); assert.equal(idles, 1); assert.equal(timers.size, 1);
  connected = true; await loop.request();
  assert.equal(calls, 1); assert.equal(timers.size, 1);
  loop.stop(); assert.equal(timers.size, 0);
});
test('refreshes never overlap and explicit refresh waits for the active request', async () => {
  let finish, calls = 0;
  const { loop, timers } = harness({ run: () => { calls++; return new Promise(resolve => { finish = resolve; }); } });
  const first = loop.request();
  await loop.request(); await loop.request({ force: true });
  assert.equal(calls, 1); finish(); await first;
  assert.equal(calls, 2); loop.stop(); finish(); await Promise.resolve();
  assert.equal(timers.size, 0);
});
test('paused auto-updates still allow explicit refresh without restarting the timer repeatedly', async () => {
  let calls = 0;
  const { loop, timers } = harness({ canRun: force => force, run: async () => { calls++; } });
  await loop.request(); assert.equal(calls, 0);
  await loop.request({ force: true }); assert.equal(calls, 1); assert.equal(timers.size, 1);
  loop.stop(); await loop.request({ force: true }); assert.equal(calls, 1);
});
