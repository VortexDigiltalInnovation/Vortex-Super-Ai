/* Super AI Hub: notifiche push e apertura senza rete (prima la rete, la cache solo di riserva) */
const PREFIX = "saih-";
const CACHE = PREFIX + "v93";
const FILES = ["./", "./index.html", "./config.js", "./integrations-max.js", "./photo.js", "./simple.js", "./simple.css", "./smart.js", "./wow.js", "./daily.js", "./jarvis.js", "./jarvis.css", "./orb-warm.webp", "./orb-cold.webp", "./orb-mix.webp", "./manifest.webmanifest", "./logo.jpg", "./icon-192.png", "./icon-512.png"];
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
// si eliminano solo le vecchie cache di questa app, non quelle di altre app sullo stesso dominio
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const scope = new URL(self.registration.scope);
  if (e.request.method !== "GET" || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const name = "./" + url.pathname.slice(scope.pathname.length);
  if (!FILES.includes(name)) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    try {
      const r = await fetch(e.request, { cache: "no-cache" });
      if (r.ok) c.put(name, r.clone());
      return r;
    } catch (x) {
      return (await c.match(name)) || Response.error();
    }
  }));
});
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.title || "Jarvis", { body: d.body || "", tag: d.tag || "jarvis", icon: "./icon-192.png" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((c) => c.length ? c[0].focus() : self.clients.openWindow("./")));
});
