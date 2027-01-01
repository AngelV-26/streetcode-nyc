/* Push-only worker: never cache live predictions or API responses. */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("push", (event) => {
  // Every received push must display a notification on Apple devices. Dropping
  // expired pushes silently can revoke a subscription. Never show stale timing:
  // use a neutral invitation to check current information instead.
  const fallback = {
    title: "StreetCode NYC",
    body: "Your commute update needs a fresh check. Open StreetCode for the latest MTA information.",
    tag: "streetcode-refresh",
    url: "/commutes",
  };
  let data = fallback;
  try {
    const candidate = event.data?.json();
    const url = new URL(candidate?.url || "/commutes", self.location.origin);
    if (Number.isFinite(candidate?.expiresAt) && candidate.expiresAt * 1000 >= Date.now() &&
        url.origin === self.location.origin && url.pathname === "/commutes")
      data = { ...candidate, url: url.href };
  } catch { /* Invalid payloads receive the same safe, visible fallback. */ }
  const url = new URL(data.url, self.location.origin);
  event.waitUntil(
    self.registration.showNotification(
      String(data.title || "StreetCode NYC").slice(0, 100),
      {
        body: String(data.body || "").slice(0, 300),
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: String(data.tag || "streetcode"),
        data: { url: url.href },
        renotify: false,
      },
    ),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let url;
  try {
    url = new URL(
      event.notification.data?.url || "/commutes",
      self.location.origin,
    );
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(async (clients) => {
        for (const client of clients) {
          if (new URL(client.url).origin === url.origin) {
            await client.navigate(url.href);
            return client.focus();
          }
        }
        return self.clients.openWindow(url.href);
      }),
  );
});
