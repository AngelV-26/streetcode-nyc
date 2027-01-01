import network from "../../../../lib/transit/map-data.json";
import {
  MAX_COMMUTES,
  validateCommute,
} from "../../../../lib/commutes/model.js";
import { createStore } from "../../../../lib/commutes/store.js";
import {
  configured,
  deviceToken,
  hashToken,
  newToken,
  json,
  smallJSON,
  trustedMutation,
  validateSubscription,
} from "../../../../lib/commutes/security.js";
import { limit } from "../../../../lib/http/limit.js";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!configured())
    return json({ configured: false, subscribed: false, commutes: [] });
  const token = deviceToken(request);
  if (!token)
    return json({ configured: true, subscribed: false, commutes: [] });
  try {
    const d = await createStore().get(hashToken(token));
    return json({
      configured: true,
      subscribed: !!d?.subscription,
      commutes: d?.commutes || [],
    });
  } catch {
    return json(
      { error: "Your notification settings could not be loaded." },
      503,
    );
  }
}
export async function POST(request: Request) {
  if (!trustedMutation(request))
    return json({ error: "Please use your StreetCode settings page." }, 403);
  const blocked = limit(request, "commute-save", { perMinute: 10, burst: 5 });
  if (blocked) return blocked;
  if (!configured())
    return json(
      { error: "Background notifications aren’t available on this site yet." },
      503,
    );
  let commutes, subscription;
  try {
    const body = await smallJSON(request);
    if (!Array.isArray(body.commutes) || body.commutes.length > MAX_COMMUTES)
      throw Error("Save up to five commutes.");
    commutes = body.commutes.map((c: unknown) => validateCommute(c, network));
    if (new Set(commutes.map((c: any) => c.id)).size !== commutes.length)
      throw Error("Duplicate commute.");
    subscription =
      body.subscription === undefined
        ? undefined
        : validateSubscription(body.subscription);
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "Invalid settings." },
      400,
    );
  }
  const token = deviceToken(request) || newToken(),
    id = hashToken(token);
  try {
    const store = createStore();
    const previous = await store.get(id);
    await store.save(
      id,
      commutes,
      subscription === undefined ? previous?.subscription : subscription,
    );
    return json({ saved: true }, 200, token);
  } catch {
    return json(
      { error: "We couldn’t save notification settings. Please try again." },
      503,
    );
  }
}
export async function DELETE(request: Request) {
  if (!trustedMutation(request))
    return json({ error: "Please use your StreetCode settings page." }, 403);
  const token = deviceToken(request);
  if (!token) return json({ deleted: true });
  try {
    await createStore().remove(hashToken(token));
    return json({ deleted: true });
  } catch {
    return json(
      {
        error:
          "We couldn’t remove your notification settings. Please try again.",
      },
      503,
    );
  }
}
