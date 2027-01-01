import test from "node:test";
import assert from "node:assert/strict";
import { databaseDialect, createStore } from "../lib/commutes/store.js";
import { createMySQLStore, mysqlOptions } from "../lib/commutes/mysql-store.js";

function fakePool(answer) {
  const calls = [];
  const state = { released: 0, destroyed: 0 };
  return {
    dialect: "mysql",
    calls,
    state,
    async getConnection() {
      return {
        async execute(options, values) {
          calls.push({ ...options, values });
          return [await answer(options.sql, values)];
        },
        async query(options) {
          calls.push({ ...options, values: [] });
          return [await answer(options.sql, [])];
        },
        release() { state.released++; },
        destroy() { state.destroyed++; },
      };
    },
  };
}

test("database URLs select the correct adapter and invalid URLs do not leak credentials", () => {
  assert.equal(databaseDialect("mysql://user:pass@localhost/db"), "mysql");
  assert.equal(databaseDialect("mariadb://user:pass@localhost/db"), "mysql");
  assert.equal(databaseDialect("postgresql://user:pass@localhost/db"), "postgres");
  assert.throws(() => databaseDialect("redis://user:secret@example.test/db"), /PostgreSQL or MySQL/);
  assert.throws(() => databaseDialect("a private password"), (error) => !error.message.includes("password"));
});

test("MySQL credentials decode once, local TCP avoids IPv6 ambiguity, remote TLS verifies identity", () => {
  const local = mysqlOptions("mysql://user%40name:pass%3Aword%40%25@localhost:3306/commutes");
  assert.equal(local.host, "127.0.0.1");
  assert.equal(local.user, "user@name");
  assert.equal(local.password, "pass:word@%");
  assert.equal(local.ssl, undefined);
  assert.equal(local.timezone, "Z");
  assert.equal(local.multipleStatements, false);
  assert.equal(local.waitForConnections, false);
  const remote = mysqlOptions("mysql://user:pass@db.example.com/commutes", "line1\\nline2");
  assert.deepEqual(remote.ssl, { rejectUnauthorized: true, verifyIdentity: true, ca: "line1\nline2" });
  assert.throws(() => mysqlOptions("mysql://user:pass@db.example.com/db?ssl=false"), /URL options/);
  assert.throws(() => mysqlOptions("mysql://user:pass@db.example.com/db#ignored"), /URL options/);
  assert.throws(() => mysqlOptions("mysql://user:%xx@localhost/db"), /Invalid encoding/);
});

test("MySQL and MariaDB JSON values preserve device settings and null subscriptions", async () => {
  const rows = [
    { token_hash: "one", commutes: '[{"name":"Queens → Home"}]', subscription: '{"endpoint":"https://example.test/push"}' },
    { token_hash: "two", commutes: [{ name: "Bronx" }], subscription: null },
  ];
  const pool = fakePool(async () => rows);
  const store = createStore(pool);
  assert.deepEqual((await store.get("one")).commutes, [{ name: "Queens → Home" }]);
  const batch = await store.batch();
  assert.equal(batch[0].subscription.endpoint, "https://example.test/push");
  assert.equal(batch[1].subscription, null);
  assert.equal(batch[1].commutes[0].name, "Bronx");
  assert.equal(pool.state.released, 2);
});

test("a duplicate push endpoint rolls back instead of updating a different device", async () => {
  const pool = fakePool(async (sql) => {
    if (sql.startsWith("SELECT")) return [];
    if (sql.startsWith("INSERT")) throw Object.assign(Error("duplicate endpoint"), { code: "ER_DUP_ENTRY" });
    return { affectedRows: 0 };
  });
  await assert.rejects(createMySQLStore(pool).save("new-device", [{ name: "a';DROP TABLE x;--" }], { endpoint: "https://example.test/endpoint" }), /duplicate endpoint/);
  assert.equal(pool.calls.at(-1).sql, "ROLLBACK");
  assert.equal(pool.calls.some((call) => call.sql.startsWith("UPDATE")), false);
  const insert = pool.calls.find((call) => call.sql.startsWith("INSERT"));
  assert.equal(insert.sql.includes("DROP"), false);
  assert.equal(insert.values[4], "new-device");
  assert.match(insert.values[3], /^[a-f0-9]{64}$/);
});

test("only the lease winner or first delivery claimant succeeds; other SQL failures remain errors", async () => {
  let affected = 1;
  const pool = fakePool(async () => ({ affectedRows: affected }));
  const store = createMySQLStore(pool);
  assert.equal(await store.acquire("owner"), true);
  affected = 0;
  assert.equal(await store.acquire("second-owner"), false);
  const duplicate = fakePool(async () => { throw Object.assign(Error("duplicate"), { code: "ER_DUP_ENTRY" }); });
  assert.equal(await createMySQLStore(duplicate).claim("one", "notice"), false);
  const offline = fakePool(async () => { throw Object.assign(Error("offline"), { code: "ECONNREFUSED" }); });
  await assert.rejects(createMySQLStore(offline).claim("one", "notice"), /offline/);
});

test("a timed-out transaction destroys its connection instead of reusing pending work", async () => {
  const pool = fakePool(async (sql) => {
    if (sql === "START TRANSACTION") return {};
    throw Object.assign(Error("timeout"), { code: "PROTOCOL_SEQUENCE_TIMEOUT" });
  });
  await assert.rejects(createMySQLStore(pool).save("one", [], null), /timeout/);
  assert.equal(pool.state.destroyed, 1);
  assert.equal(pool.state.released, 0);
  assert.equal(pool.calls.some((call) => call.sql === "ROLLBACK"), false);
});

test("importing schema setup has no connection or migration side effects", async () => {
  const { ensureSchema } = await import("../scripts/migrate-commutes.mjs");
  assert.equal(typeof ensureSchema, "function");
});
