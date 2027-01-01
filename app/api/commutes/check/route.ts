import network from "../../../../lib/transit/map-data.json";
import { validateCommute } from "../../../../lib/commutes/model.js";
import { liveSnapshot, checkCommute } from "../../../../lib/commutes/check.js";
import {
  smallJSON,
  json,
  trustedMutation,
} from "../../../../lib/commutes/security.js";
import { limit } from "../../../../lib/http/limit.js";
export const runtime = "nodejs";
export async function POST(request: Request) {
  if (!trustedMutation(request))
    return json({ error: "Open StreetCode to check this commute." }, 403);
  const blocked = limit(request, "commute-check", { perMinute: 12, burst: 4 });
  if (blocked) return blocked;
  let commute;
  try {
    commute = validateCommute(await smallJSON(request), network);
  } catch (e) {
    return json(
      { error: e instanceof Error ? e.message : "Invalid commute." },
      400,
    );
  }
  try {
    return json(await checkCommute(network, commute, await liveSnapshot()));
  } catch {
    return json(
      { error: "We couldn’t check the trains just now. Please try again." },
      503,
    );
  }
}
