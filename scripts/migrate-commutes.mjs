import { readFile } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import pg from "pg";
import mysql from "mysql2/promise";
import { databaseDialect } from "../lib/commutes/store.js";
import { mysqlOptions } from "../lib/commutes/mysql-store.js";

/** Explicit, idempotent schema setup; importing this module never connects. */
export async function ensureSchema(value = process.env.DATABASE_URL) {
  const dialect = databaseDialect(value);
  if (dialect === "mysql") {
    const { connectionLimit, maxIdle, idleTimeout, waitForConnections, ...options } = mysqlOptions(value);
    const connection = await mysql.createConnection(options);
    let destroyed = false;
    try {
      const source = await readFile(new URL("../migrations/001_commutes.mysql.sql", import.meta.url), "utf8");
      // This maintained schema contains no stored routines or semicolons in
      // strings. Execute one statement at a time; never enable multi-statements.
      for (const statement of source.split(";").map((s) => s.trim()).filter(Boolean))
        await connection.query({ sql: statement, timeout: 8000 });
    } catch (error) {
      if (error.code === "PROTOCOL_SEQUENCE_TIMEOUT" || error.fatal) {
        destroyed = true;
        connection.destroy();
      }
      throw error;
    } finally {
      if (!destroyed) await connection.end();
    }
    return;
  }
  const db = new pg.Client({ connectionString: value, connectionTimeoutMillis: 5000, statement_timeout: 8000 });
  try {
    await db.connect();
    await db.query(await readFile(new URL("../migrations/001_commutes.sql", import.meta.url), "utf8"));
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  await ensureSchema();
  console.log("Commute schema is ready.");
}
