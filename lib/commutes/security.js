import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
export const cookieName = "streetcode-device";
export const hashToken = (token) =>
  createHash("sha256").update(token).digest("hex");
export function deviceToken(request) {
  const token = (request.headers.get("cookie") || "")
    .split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith(cookieName + "="))
    ?.slice(cookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(token || "") ? token : null;
}
export const newToken = () => randomBytes(32).toString("hex");
export function trustedMutation(request) {
  const origin = request.headers.get("origin");
  if (
    !origin ||
    ["cross-site", "none"].includes(request.headers.get("sec-fetch-site"))
  )
    return false;
  // Next may reconstruct request.url with an internal hostname behind a proxy.
  // A configured public origin is authoritative; otherwise compare the browser
  // origin to the original Host header, never an arbitrary forwarded host.
  if (process.env.APP_ORIGIN) return origin === process.env.APP_ORIGIN;
  try {
    const actual = new URL(origin);
    const host = request.headers.get("host") || new URL(request.url).host;
    return (
      ["http:", "https:"].includes(actual.protocol) &&
      actual.origin === origin &&
      actual.host === host
    );
  } catch {
    return false;
  }
}
export async function smallJSON(request) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw Error("Send JSON data.");
  const reader = request.body?.getReader();
  if (!reader) throw Error("Missing request.");
  let text = "",
    length = 0;
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 20000) throw Error("Request too large.");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(text + decoder.decode());
}
export function validateSubscription(value) {
  if (!value) return null;
  const url = new URL(value.endpoint);
  const host = url.hostname;
  const allowed =
    host === "fcm.googleapis.com" ||
    host === "updates.push.services.mozilla.com" ||
    /^[a-z0-9-]+\.push\.apple\.com$/.test(host);
  if (
    !allowed ||
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    value.endpoint.length > 4096
  )
    throw Error("Unsupported notification provider.");
  const { p256dh, auth } = value.keys || {};
  if (
    typeof p256dh !== "string" ||
    !/^[\w-]{87}=?$/.test(p256dh) ||
    Buffer.from(p256dh, "base64url").length !== 65 ||
    Buffer.from(p256dh, "base64url")[0] !== 4 ||
    typeof auth !== "string" ||
    !/^[\w-]{22}={0,2}$/.test(auth) ||
    Buffer.from(auth, "base64url").length !== 16
  )
    throw Error("Invalid notification subscription.");
  return { endpoint: url.href, keys: { p256dh, auth } };
}
export function cronAuthorized(request) {
  const expected = process.env.CRON_SECRET;
  if (!expected || expected.length < 32) return false;
  const provided = request.headers.get("authorization") || "";
  const a = Buffer.from(provided),
    b = Buffer.from("Bearer " + expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const configured = () =>
  !!(
    process.env.DATABASE_URL &&
    process.env.VAPID_PUBLIC_KEY &&
    process.env.VAPID_PRIVATE_KEY &&
    process.env.VAPID_SUBJECT &&
    process.env.APP_ORIGIN &&
    process.env.CRON_SECRET?.length >= 32
  );
export function json(data, status = 200, token) {
  const headers = { "Cache-Control": "no-store" };
  if (token)
    headers["Set-Cookie"] =
      `${cookieName}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=7776000${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
  return Response.json(data, { status, headers });
}
