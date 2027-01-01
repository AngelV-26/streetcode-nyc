import { createHash } from "node:crypto";
import mysql from "mysql2/promise";

const QUERY_TIMEOUT = 8000;

/** Hostinger uses local TCP. Remote MySQL connections always verify TLS. */
export function mysqlOptions(value, ca = process.env.DB_SSL_CA) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error("DATABASE_URL must be a valid MySQL URL.");
  }
  if (!["mysql:", "mariadb:"].includes(url.protocol))
    throw Error("Expected a MySQL database URL.");
  if (url.hash || url.search)
    throw Error("Use DB_SSL_CA for MySQL TLS settings; URL options are not supported.");
  let user, password, name;
  try {
    user = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
    name = decodeURIComponent(url.pathname.slice(1));
  } catch {
    throw Error("Invalid encoding in MySQL database URL.");
  }
  if (!url.hostname || !user || !name || name.includes("/"))
    throw Error("MySQL requires a host, username and database name.");
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return {
    host: url.hostname === "localhost" ? "127.0.0.1" : url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port || 3306),
    user,
    password,
    database: name,
    timezone: "Z",
    charset: "utf8mb4",
    connectTimeout: 5000,
    connectionLimit: 3,
    maxIdle: 1,
    idleTimeout: 20000,
    // Fail fast rather than let a busy database consume the worker's time budget.
    waitForConnections: false,
    multipleStatements: false,
    ssl: local ? undefined : {
      rejectUnauthorized: true,
      verifyIdentity: true,
      ...(ca ? { ca: ca.replace(/\\n/g, "\n") } : {}),
    },
  };
}

export function createMySQLPool(value) {
  const pool = mysql.createPool(mysqlOptions(value));
  pool.dialect = "mysql";
  return pool;
}

function device(row) {
  if (!row) return null;
  // MySQL exposes native JSON; MariaDB commonly exposes JSON as a string.
  return {
    ...row,
    commutes: typeof row.commutes === "string" ? JSON.parse(row.commutes) : row.commutes,
    subscription: typeof row.subscription === "string" ? JSON.parse(row.subscription) : row.subscription,
  };
}

/** Do not return a timed-out connection to the pool with work still pending. */
async function useConnection(pool, action) {
  const connection = await pool.getConnection();
  let destroyed = false;
  const execute = async (sql, values = []) => {
    try {
      const control = ["START TRANSACTION", "COMMIT", "ROLLBACK"].includes(sql);
      const result = control
        ? await connection.query({ sql, timeout: QUERY_TIMEOUT })
        : await connection.execute({ sql, timeout: QUERY_TIMEOUT }, values);
      return result[0];
    } catch (error) {
      if (error.code === "PROTOCOL_SEQUENCE_TIMEOUT" || error.fatal) {
        destroyed = true;
        connection.destroy();
      }
      throw error;
    }
  };
  try {
    return await action(execute);
  } finally {
    if (!destroyed) connection.release();
  }
}

/** Same ownership, lease, cooldown and retention contract as PostgreSQL. */
export function createMySQLStore(pool) {
  const run = (sql, values) => useConnection(pool, (execute) => execute(sql, values));
  return {
    async get(id) {
      const rows = await run("SELECT * FROM sc_devices WHERE token_hash=?", [id]);
      return device(rows[0]);
    },
    async save(id, commutes, subscription) {
      const endpoint = subscription?.endpoint || null;
      const endpointHash = endpoint ? createHash("sha256").update(endpoint).digest("hex") : null;
      const fields = [JSON.stringify(commutes), subscription ? JSON.stringify(subscription) : null, endpoint, endpointHash];
      await useConnection(pool, async (execute) => {
        await execute("START TRANSACTION");
        try {
          const rows = await execute("SELECT token_hash FROM sc_devices WHERE token_hash=? FOR UPDATE", [id]);
          // Do not use ON DUPLICATE KEY UPDATE here: an endpoint collision must
          // fail, never overwrite another device that owns that subscription.
          if (rows.length)
            await execute("UPDATE sc_devices SET commutes=?,subscription=?,endpoint=?,endpoint_hash=?,updated_at=UTC_TIMESTAMP(3) WHERE token_hash=?", [...fields, id]);
          else
            await execute("INSERT INTO sc_devices(commutes,subscription,endpoint,endpoint_hash,token_hash,updated_at) VALUES(?,?,?,?,?,UTC_TIMESTAMP(3))", [...fields, id]);
          await execute("COMMIT");
        } catch (error) {
          if (error.code !== "PROTOCOL_SEQUENCE_TIMEOUT" && !error.fatal)
            await execute("ROLLBACK").catch(() => {});
          throw error;
        }
      });
    },
    async remove(id) {
      await run("DELETE FROM sc_devices WHERE token_hash=?", [id]);
    },
    async disable(id) {
      await run("UPDATE sc_devices SET subscription=NULL,endpoint=NULL,endpoint_hash=NULL WHERE token_hash=?", [id]);
    },
    async status() {
      return (await run("SELECT last_run,status FROM sc_monitor WHERE id=1"))[0];
    },
    async acquire(owner) {
      const result = await run("UPDATE sc_monitor SET owner=?,lease_until=UTC_TIMESTAMP(3)+INTERVAL 2 MINUTE WHERE id=1 AND (lease_until IS NULL OR lease_until<UTC_TIMESTAMP(3))", [owner]);
      return result.affectedRows === 1;
    },
    async release(owner, status) {
      await run("UPDATE sc_monitor SET owner=NULL,lease_until=NULL,last_run=UTC_TIMESTAMP(3),status=? WHERE id=1 AND owner=?", [status, owner]);
    },
    async batch() {
      const rows = await run("SELECT * FROM sc_devices WHERE subscription IS NOT NULL ORDER BY checked_at IS NOT NULL,checked_at ASC,token_hash ASC LIMIT 25");
      return rows.map(device);
    },
    async checked(id) {
      await run("UPDATE sc_devices SET checked_at=UTC_TIMESTAMP(3) WHERE token_hash=?", [id]);
    },
    async claim(id, fingerprint) {
      try {
        const result = await run("INSERT INTO sc_deliveries(device_id,fingerprint,created_at) SELECT ?,?,UTC_TIMESTAMP(3) WHERE EXISTS(SELECT 1 FROM sc_devices WHERE token_hash=? AND subscription IS NOT NULL AND (last_sent_at IS NULL OR last_sent_at<UTC_TIMESTAMP(3)-INTERVAL 15 MINUTE))", [id, fingerprint, id]);
        return result.affectedRows === 1;
      } catch (error) {
        if (error.code === "ER_DUP_ENTRY") return false;
        throw error;
      }
    },
    async sent(id) {
      await run("UPDATE sc_devices SET last_sent_at=UTC_TIMESTAMP(3) WHERE token_hash=?", [id]);
    },
    async retry(id, fingerprint) {
      await run("DELETE FROM sc_deliveries WHERE device_id=? AND fingerprint=?", [id, fingerprint]);
    },
    async clean() {
      await run("DELETE FROM sc_devices WHERE updated_at<UTC_TIMESTAMP(3)-INTERVAL 90 DAY");
      await run("DELETE FROM sc_deliveries WHERE created_at<UTC_TIMESTAMP(3)-INTERVAL 7 DAY");
    },
  };
}
