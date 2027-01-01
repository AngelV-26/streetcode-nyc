import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { prepareMonitorStore, requestMonitor } from "../scripts/monitor-commutes.mjs";

test("scheduler executes through Hostinger's current-release symlink", async () => {
  const directory = await mkdtemp(join(tmpdir(), "streetcode-cron-"));
  try {
    const entry = join(directory, "monitor.mjs");
    await symlink(fileURLToPath(new URL("../scripts/monitor-commutes.mjs", import.meta.url)), entry);
    const result = spawnSync(process.execPath, [entry], {
      env: { ...process.env, APP_ORIGIN: "", CRON_SECRET: "", DATABASE_URL: "" },
      encoding: "utf8", timeout: 10000,
    });
    assert.equal(result.status, 1, "The main routine must run and reject missing configuration.");
    assert.match(result.stderr, /Commute monitor failed/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("scheduler initializes only a missing schema and verifies the result", async () => {
  let ready = false, migrations = 0;
  const store = { async status() {
    if (!ready) throw Object.assign(Error("missing"), { code: "ER_NO_SUCH_TABLE" });
    return { status: "ready" };
  } };
  await prepareMonitorStore(store, async () => { migrations++; ready = true; });
  await prepareMonitorStore(store, async () => { migrations++; });
  assert.equal(migrations, 1);
});

test("scheduler does not run migrations on authentication or connectivity failure", async () => {
  let migrated = false;
  await assert.rejects(prepareMonitorStore({ async status() {
    throw Object.assign(Error("unavailable"), { code: "ER_ACCESS_DENIED_ERROR" });
  } }, async () => { migrated = true; }));
  assert.equal(migrated, false);
});

test("scheduler uses POST and a private header, and rejects redirects and unsafe origins", async () => {
  const secret = "a".repeat(32);
  const result = await requestMonitor("https://example.com", secret, async (url, options) => {
    assert.equal(url.href, "https://example.com/api/internal/monitor");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer " + secret);
    return Response.json({ status: "ok" });
  });
  assert.equal(result.status, "ok");
  for (const origin of ["http://example.com", "https://user:pass@example.com", "https://example.com/?secret=x"])
    await assert.rejects(requestMonitor(origin, secret));
  await assert.rejects(requestMonitor("https://example.com", secret, async () => new Response(null, { status: 503 })));
});
