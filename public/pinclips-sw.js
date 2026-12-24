self.addEventListener("push", (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch {}
  const title = typeof payload.title === "string" ? payload.title : "Pinclips";
  const body = typeof payload.body === "string" ? payload.body : "You have a new notification.";
  const url = typeof payload.url === "string" && payload.url.startsWith("/") && !payload.url.startsWith("//") ? payload.url : "/";
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: "/pixora-mark.svg",
    badge: "/pixora-mark.svg",
    tag: typeof payload.tag === "string" ? payload.tag.slice(0, 80) : "pinclips-update",
    data: { url },
    renotify: false,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requested = event.notification.data && typeof event.notification.data.url === "string"
    ? event.notification.data.url
    : "/";
  const target = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(new URL(target, self.location.origin).href);
        return;
      }
    }
    await self.clients.openWindow(new URL(target, self.location.origin).href);
  })());
});
