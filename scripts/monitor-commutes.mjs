// Run once per minute from your scheduler. Secrets stay in environment variables.
if (!process.env.APP_ORIGIN || !process.env.CRON_SECRET)
  throw Error("Set APP_ORIGIN and CRON_SECRET.");
const r = await fetch(
  new URL("/api/internal/monitor", process.env.APP_ORIGIN),
  {
    method: "POST",
    headers: { Authorization: "Bearer " + process.env.CRON_SECRET },
    signal: AbortSignal.timeout(70000),
  },
);
console.log("Commute monitor:", r.status, await r.text());
if (!r.ok) process.exitCode = 1;
