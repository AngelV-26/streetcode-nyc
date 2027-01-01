import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createMySQLPool, createMySQLStore, mysqlOptions } from "../lib/commutes/mysql-store.js";
import { ensureSchema } from "../scripts/migrate-commutes.mjs";

// Run against a dedicated, empty testing/staging database, never production.
// STREETCODE_MYSQL_TEST_URL=mysql://.../streetcode_test node --test tests/mysql-store.integration.test.js
const url = process.env.STREETCODE_MYSQL_TEST_URL;
test("real MySQL: isolation, endpoint ownership, concurrent lease, dedup, cooldown and deletion", { skip: !url }, async () => {
  let db, store, failure;
  let phase = "staging database validation";
  const suffix = randomUUID();
  const one = "test-one-" + suffix, two = "test-two-" + suffix;
  const owner1 = "worker-one-" + suffix, owner2 = "worker-two-" + suffix;
  const commute = { name: "Queens → Home", lines: ["7"], days: [1, 2], enabled: true };
  try {
    const options = mysqlOptions(url);
    assert.equal(/(?:test|stage)$/i.test(options.database), true);
    phase = "schema setup";
    await ensureSchema(url);
    await ensureSchema(url); // Rerunning setup must preserve the first schema.
    db = createMySQLPool(url);
    store = createMySQLStore(db);
    phase = "empty staging database check";
    const [existing] = await db.execute("SELECT COUNT(*) AS count FROM sc_devices");
    assert.equal(Number(existing[0].count), 0, "Use an empty staging database.");
    phase = "concurrent monitor lease";
    // This test owns the singleton only when no real worker has claimed it.
    const wins = await Promise.all([store.acquire(owner1), store.acquire(owner2)]);
    assert.equal(wins.filter(Boolean).length, 1);
    const winner = wins[0] ? owner1 : owner2;
    const loser = wins[0] ? owner2 : owner1;
    await store.release(loser, "wrong-owner");
    assert.equal(await store.acquire(loser), false);
    await store.release(winner, "test-ok");
    assert.equal((await store.status()).status, "test-ok");
    phase = "UTC heartbeat";
    const age = Date.now() - new Date((await store.status()).last_run).getTime();
    assert.ok(age >= -5000 && age < 10000, "Heartbeat is parsed as UTC.");

    phase = "device save and isolation";
    await store.save(one, [commute], { endpoint: "https://example.test/one/" + suffix });
    await store.save(two, [], { endpoint: "https://example.test/two/" + suffix });
    assert.deepEqual((await store.get(one)).commutes, [commute]);
    assert.equal((await store.get(two)).commutes.length, 0);
    phase = "subscription ownership";
    await assert.rejects(store.save(two, [{ name: "must not overwrite" }], { endpoint: "https://example.test/one/" + suffix }));
    assert.deepEqual((await store.get(one)).commutes, [commute]);
    assert.equal((await store.get(two)).commutes.length, 0);
    phase = "concurrent delivery claim and cooldown";
    const claims = await Promise.all([store.claim(one, "notice"), store.claim(one, "notice")]);
    assert.equal(claims.filter(Boolean).length, 1);
    await store.retry(one, "notice");
    assert.equal(await store.claim(one, "notice"), true);
    await store.sent(one);
    assert.equal(await store.claim(one, "new-notice"), false);
    phase = "subscription revocation";
    await store.disable(two);
    assert.equal((await store.get(two)).subscription, null);
    assert.equal(await store.claim(two, "disabled"), false);
    assert.equal((await store.batch()).some((row) => row.token_hash === two), false);
    phase = "device deletion cascade";
    await store.remove(one);
    assert.equal(await store.get(one), null);
    const [deliveries] = await db.execute("SELECT * FROM sc_deliveries WHERE device_id=?", [one]);
    assert.equal(deliveries.length, 0);
  } catch (error) {
    // node:test otherwise prints driver messages, SQL, URL inputs and causes.
    // Keep only a bounded, allowlisted error code and our fixed phase label.
    const codes = new Set(["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "ER_ACCESS_DENIED_ERROR", "ER_BAD_DB_ERROR", "ER_NO_SUCH_TABLE", "ER_PARSE_ERROR", "ER_DUP_ENTRY", "ER_LOCK_DEADLOCK", "PROTOCOL_SEQUENCE_TIMEOUT", "ERR_ASSERTION"]);
    failure = new Error(`MySQL verification failed during ${phase}${codes.has(error.code) ? ` (${error.code})` : ""}.`);
  } finally {
    if (store) {
      // Run sequentially: the production pool deliberately fails fast at its
      // three-connection cap instead of keeping an unbounded wait queue.
      for (const clean of [
        () => store.remove(one), () => store.remove(two),
        () => store.release(owner1, "test-ok"), () => store.release(owner2, "test-ok"),
      ]) {
        try { await clean(); }
        catch {
          failure ||= new Error("MySQL verification could not finish removing its test records.");
        }
      }
    }
    if (db) await db.end().catch(() => {
      failure ||= new Error("MySQL verification could not close its database connections.");
    });
  }
  if (failure) throw failure;
});
