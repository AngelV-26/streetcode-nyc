/* Push-only worker: never cache live predictions or API responses. */
self.addEventListener("push", (event) => {
  let data;
  try {
    data = event.data?.json();
  } catch {
    return;
  }
  if (!data || !data.expiresAt || data.expiresAt * 1000 < Date.now()) return;
  let url;
  try {
    url = new URL(data.url || "/commutes", self.location.origin);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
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
