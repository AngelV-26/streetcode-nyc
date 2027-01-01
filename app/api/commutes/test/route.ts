import {
  configured,
  deviceToken,
  hashToken,
  trustedMutation,
  json,
} from "../../../../lib/commutes/security.js";
import { createStore } from "../../../../lib/commutes/store.js";
import { sendPush } from "../../../../lib/commutes/monitor.js";
import { limit } from "../../../../lib/http/limit.js";
export const runtime = "nodejs";
export async function POST(request: Request) {
  if (!trustedMutation(request))
    return json({ error: "Please use StreetCode to send a test." }, 403);
  const blocked = limit(request, "push-test", { perMinute: 1, burst: 1 });
  if (blocked) return blocked;
  const token = deviceToken(request);
  if (!configured() || !token)
    return json({ error: "Enable notifications first." }, 400);
  try {
    const d = await createStore().get(hashToken(token));
    if (!d?.subscription)
      return json({ error: "Enable notifications first." }, 400);
    await sendPush(d.subscription, {
      title: "StreetCode is ready",
      body: "This is a test. Commute alerts will arrive during the hours you choose.",
      url: "/commutes",
      tag: "streetcode-test",
      expiresAt: Math.floor(Date.now() / 1000) + 120,
    });
    return json({ sent: true });
  } catch {
    return json(
      {
        error:
          "The test could not be delivered. Try enabling notifications again.",
      },
      503,
    );
  }
}
