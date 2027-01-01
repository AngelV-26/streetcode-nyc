import { configured, json } from "../../../../lib/commutes/security.js";
import { createStore } from "../../../../lib/commutes/store.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!configured()) return json({ available: false, monitorRunning: false });
  try {
    const status = await createStore().status();
    const monitorRunning =
      !!status?.last_run &&
      status.status !== "error" &&
      Date.now() - new Date(status.last_run).getTime() < 300000;
    return json({
      available: true,
      monitorRunning,
      monitorStatus: status?.status || "not-run",
      publicKey: process.env.VAPID_PUBLIC_KEY,
    });
  } catch {
    return json({ available: false, monitorRunning: false });
  }
}
