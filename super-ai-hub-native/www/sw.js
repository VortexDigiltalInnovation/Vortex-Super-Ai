/* Super AI Hub: solo notifiche push, nessuna cache */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title || "Jarvis", { body: d.body || "", tag: d.tag || "jarvis", icon: "./icon-192.png" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((c) => c.length ? c[0].focus() : self.clients.openWindow("./")));
});
