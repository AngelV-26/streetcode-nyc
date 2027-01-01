import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { createStore, database } from "../lib/commutes/store.js";
import { ensureSchema } from "./migrate-commutes.mjs";

/** The private scheduler may initialize a new database, never a public route. */
export async function prepareMonitorStore(store, migrate = ensureSchema) {
  try {
    if (await store.status()) return;
  } catch (error) {
    if (!["ER_NO_SUCH_TABLE", "42P01"].includes(error.code)) throw error;
  }
  await migrate();
  if (!(await store.status())) throw Error("Commute schema was not initialized.");
}

export async function requestMonitor(origin, secret, request = fetch) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash || !secret || secret.length < 32)
    throw Error("Set a public HTTPS APP_ORIGIN and a valid CRON_SECRET.");
  const response = await request(new URL("/api/internal/monitor", url), {
    method: "POST",
    headers: { Authorization: "Bearer " + secret },
    redirect: "error",
    signal: AbortSignal.timeout(70000),
  });
  if (!response.ok) throw Error("Monitor request failed with HTTP " + response.status);
  return response.json();
}

// A one-minute Hostinger cron loads the private hbuilds/config/.env file.
// No secrets appear in the command, URL, public directory, or output.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  let pool;
  try {
    if (!process.env.APP_ORIGIN || !process.env.CRON_SECRET)
      throw Error("Missing scheduler configuration.");
    pool = database();
    await prepareMonitorStore(createStore(pool));
    await pool.end();
    pool = null;
    const result = await requestMonitor(process.env.APP_ORIGIN, process.env.CRON_SECRET);
    console.log("Commute monitor:", JSON.stringify(result));
  } catch {
    console.error("Commute monitor failed. Check database, configuration and feed health.");
    process.exitCode = 1;
  } finally {
    if (pool) await pool.end().catch(() => {});
  }
}
