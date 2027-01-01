import pg from "pg";
import { createMySQLPool, createMySQLStore } from "./mysql-store.js";
let pool;
export function databaseDialect(value = process.env.DATABASE_URL) {
  if (!value) throw Error("Background notifications are not configured.");
  let protocol;
  try {
    protocol = new URL(value).protocol;
  } catch {
    throw Error("DATABASE_URL must be a valid PostgreSQL or MySQL URL.");
  }
  if (protocol === "mysql:" || protocol === "mariadb:") return "mysql";
  if (protocol === "postgres:" || protocol === "postgresql:") return "postgres";
  throw Error("DATABASE_URL must use PostgreSQL or MySQL.");
}
export function database() {
  if (pool) return pool;
  if (databaseDialect() === "mysql")
    return (pool = createMySQLPool(process.env.DATABASE_URL));
  return (pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 20000,
    statement_timeout: 8000,
  }));
}
// SQL is kept behind a small adapter so ownership/delivery rules can be tested.
export function createStore(db = database()) {
  if (db.dialect === "mysql") return createMySQLStore(db);
  return {
    async get(id) {
      return (
        (await db.query("SELECT * FROM sc_devices WHERE token_hash=$1", [id]))
          .rows[0] || null
      );
    },
    async save(id, commutes, subscription) {
      await db.query(
        `INSERT INTO sc_devices(token_hash,commutes,subscription,endpoint) VALUES($1,$2,$3,$4)
        ON CONFLICT(token_hash) DO UPDATE SET commutes=$2, subscription=$3, endpoint=$4, updated_at=now()`,
        [
          id,
          JSON.stringify(commutes),
          subscription ? JSON.stringify(subscription) : null,
          subscription?.endpoint || null,
        ],
      );
    },
    async remove(id) {
      await db.query("DELETE FROM sc_devices WHERE token_hash=$1", [id]);
    },
    async disable(id) {
      await db.query(
        "UPDATE sc_devices SET subscription=NULL,endpoint=NULL WHERE token_hash=$1",
        [id],
      );
    },
    async status() {
      return (
        await db.query("SELECT last_run,status FROM sc_monitor WHERE id=1")
      ).rows[0];
    },
    async acquire(owner) {
      return !!(
        await db.query(
          `UPDATE sc_monitor SET owner=$1,lease_until=now()+interval '2 minutes' WHERE id=1 AND (lease_until IS NULL OR lease_until<now()) RETURNING id`,
          [owner],
        )
      ).rows.length;
    },
    async release(owner, status) {
      await db.query(
        "UPDATE sc_monitor SET owner=NULL,lease_until=NULL,last_run=now(),status=$2 WHERE id=1 AND owner=$1",
        [owner, status],
      );
    },
    async batch() {
      return (
        await db.query(
          `SELECT * FROM sc_devices WHERE subscription IS NOT NULL ORDER BY checked_at ASC NULLS FIRST LIMIT 25`,
        )
      ).rows;
    },
    async checked(id) {
      await db.query(
        "UPDATE sc_devices SET checked_at=now() WHERE token_hash=$1",
        [id],
      );
    },
    async claim(id, fingerprint) {
      return !!(
        await db.query(
          `INSERT INTO sc_deliveries(device_id,fingerprint)
        SELECT $1,$2 WHERE EXISTS(SELECT 1 FROM sc_devices WHERE token_hash=$1 AND subscription IS NOT NULL AND (last_sent_at IS NULL OR last_sent_at < now()-interval '15 minutes'))
        ON CONFLICT DO NOTHING RETURNING fingerprint`,
          [id, fingerprint],
        )
      ).rows.length;
    },
    async sent(id) {
      await db.query(
        "UPDATE sc_devices SET last_sent_at=now() WHERE token_hash=$1",
        [id],
      );
    },
    async retry(id, fingerprint) {
      await db.query(
        "DELETE FROM sc_deliveries WHERE device_id=$1 AND fingerprint=$2",
        [id, fingerprint],
      );
    },
    async clean() {
      await db.query(
        "DELETE FROM sc_devices WHERE updated_at < now()-interval '90 days'",
      );
      await db.query(
        "DELETE FROM sc_deliveries WHERE created_at < now()-interval '7 days'",
      );
    },
  };
}
