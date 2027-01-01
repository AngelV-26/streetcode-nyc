import { readFile } from "node:fs/promises";
import pg from "pg";
if (!process.env.DATABASE_URL)
  throw Error("Set DATABASE_URL before running migrations.");
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await db.connect();
  await db.query(
    await readFile(
      new URL("../migrations/001_commutes.sql", import.meta.url),
      "utf8",
    ),
  );
  console.log("Commute schema is ready.");
} finally {
  await db.end();
}
