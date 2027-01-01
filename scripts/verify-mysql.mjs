// One-time deployment check for a dedicated staging database only.
// Never use this alongside a running staging notification scheduler.
import { mysqlOptions } from "../lib/commutes/mysql-store.js";
const url = process.env.DATABASE_URL;
try {
  if (!url || !/(?:test|stage)$/i.test(mysqlOptions(url).database))
    throw new Error("not-staging");
} catch {
  // Never print a parsed URL, a driver error, or an invalid URL's input.
  console.error("A dedicated MySQL test/staging database is required.");
  process.exit(1);
}
process.env.STREETCODE_MYSQL_TEST_URL = url;
await import("../tests/mysql-store.integration.test.js");
