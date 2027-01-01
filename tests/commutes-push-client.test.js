import test from "node:test";
import assert from "node:assert/strict";
import { notificationSupport, preparePushWorker } from "../lib/commutes/client-state.js";

const capable = { secure: true, serviceWorker: true, pushManager: true, notification: true };

test("iPhone and desktop-mode iPad need a Home Screen install without excluding capable browsers", () => {
  for (const device of [
    { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" },
    { userAgent: "Mozilla/5.0 Macintosh", platform: "MacIntel", maxTouchPoints: 5 },
  ]) {
    assert.deepEqual(notificationSupport({ ...capable, ...device }), { appleMobile: true, homeScreen: false, supported: true });
    assert.equal(notificationSupport({ ...capable, ...device, standalone: true }).homeScreen, true);
  }
  assert.deepEqual(notificationSupport({ ...capable, platform: "MacIntel", maxTouchPoints: 0 }), { appleMobile: false, homeScreen: true, supported: true });
  assert.equal(notificationSupport({ ...capable, secure: false }).supported, false);
  assert.equal(notificationSupport({ ...capable, pushManager: false }).supported, false);
});

test("notification setup waits for an active worker and gives a bounded recovery error", async () => {
  const registration = { active: {}, pushManager: {} };
  let registered = false;
  const worker = await preparePushWorker({
    register: async (path, options) => {
      assert.equal(path, "/sw.js");
      assert.equal(options.updateViaCache, "none");
      registered = true;
    },
    ready: Promise.resolve(registration),
  });
  assert.equal(registered, true);
  assert.equal(worker, registration);
  await assert.rejects(preparePushWorker({ register: async () => {}, ready: new Promise(() => {}) }, 5), /couldn’t get ready/);
  await assert.rejects(preparePushWorker({ register: async () => { throw Error("registration blocked"); }, ready: Promise.resolve(registration) }), /registration blocked/);
});
