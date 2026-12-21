/* Super AI Hub — Service Worker v40 · 3.3.1-version-ui */
const CACHE = "super-ai-hub-v40";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./config.js",
  "./hub-bridge.js",
  "./icon-192.png",
  "./icon-512.png",
  "./logo.jpg",
  "./sw.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  if (event.data === "CLEAR_CACHE") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).then(() => {
        if (event.source) event.source.postMessage({ type: "CACHE_CLEARED" });
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // meteo, Google e altri siti: sempre rete, mai cache
  if (url.origin !== self.location.origin) return;

  // API / worker: network only
  if (
    url.hostname.includes("workers.dev") ||
    url.pathname.includes("/v1/") ||
    event.request.method !== "GET"
  ) {
    return;
  }

  // HTML: network-first so updates land quickly
  const isHTML =
    event.request.mode === "navigate" ||
    (event.request.headers.get("accept") || "").includes("text/html") ||
    url.pathname.endsWith(".html") ||
    url.pathname.endsWith("/");

  if (isHTML) {
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, clone));
          }
          return res;
        })
        .catch(() => caches.match(event.request).then((r) => r || caches.match("./index.html")))
    );
    return;
  }

  // Static: cache-first, refresh in background
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetched = fetch(event.request)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, clone));
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetched;
    })
  );
});
