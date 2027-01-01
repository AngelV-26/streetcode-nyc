import test from "node:test";
import assert from "node:assert/strict";
import { requestJSON } from "../lib/client/request.js";

test("JSON request cancellation follows the owning page without AbortSignal.any", async () => {
  const parent = new AbortController();
  const pending = requestJSON("/test", { signal: parent.signal }, { fetchImpl: (_url, { signal }) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))) });
  parent.abort();
  await assert.rejects(pending, { name: "AbortError" });
});
test("an already abandoned page never starts another request", async () => {
  const parent = new AbortController(); parent.abort();
  let calls = 0;
  await assert.rejects(requestJSON("/test", { signal: parent.signal }, { fetchImpl: () => { calls++; } }), { name: "AbortError" });
  assert.equal(calls, 0);
});
test("a stalled JSON body is still covered by the request deadline", async () => {
  await assert.rejects(requestJSON("/test", {}, { timeoutMs: 5, fetchImpl: async (_url, { signal }) => ({ ok: true, json: () => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))) }) }), { name: "TimeoutError" });
});
test("failed HTTP responses expose actionable text, and successful requests clean up cancellation", async () => {
  await assert.rejects(requestJSON("/test", {}, { fetchImpl: async () => ({ ok: false, json: async () => ({ error: "Choose a station." }) }) }), /Choose a station/);
  let inner;
  const parent = new AbortController();
  assert.deepEqual(await requestJSON("/test", { signal: parent.signal }, { fetchImpl: async (_url, { signal }) => { inner = signal; return { ok: true, json: async () => ({ arrivals: [] }) }; } }), { arrivals: [] });
  parent.abort(); assert.equal(inner.aborted, false);
});
