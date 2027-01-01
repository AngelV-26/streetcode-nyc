import network from "../../../../lib/transit/map-data.json";
import {
  cronAuthorized,
  configured,
  json,
} from "../../../../lib/commutes/security.js";
import { createStore } from "../../../../lib/commutes/store.js";
import { runMonitor } from "../../../../lib/commutes/monitor.js";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  if (!cronAuthorized(request)) return json({ error: "Unauthorized" }, 401);
  if (!configured())
    return json({ error: "Notification configuration is incomplete." }, 503);
  try {
    return json(await runMonitor({ store: createStore(), network }));
  } catch {
    return json(
      { error: "Monitor failed. Check database and feed connectivity." },
      503,
    );
  }
}
