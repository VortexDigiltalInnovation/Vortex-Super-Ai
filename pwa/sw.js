/* Super AI Hub — Service Worker v46 · photo + sentry + auto-update + cache hygiene */
const SW_VERSION = "3.4.3";
const SW_BUILD = "v46";
const CACHE = "super-ai-hub-v46";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./config.js",
  "./hub-bridge.js",
  "./photo.js",
  "./icon-192.png",
  "./icon-512.png",
  "./logo.jpg",
  "./sw.js"
];

function cacheClean(except) {
  return caches.keys().then((keys) =>
    Promise.all(
      keys
        .filter((k) => !except || !except.includes(k))
        .map((k) => caches.delete(k))
    )
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    cacheClean([CACHE])
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: "window" }).then((clients) => {
          clients.forEach((c) =>
            c.postMessage({
              type: "SW_ACTIVATED",
              version: SW_VERSION,
              build: SW_BUILD,
              cache: CACHE
            })
          );
        })
      )
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  const cmd = typeof data === "string" ? data : data && data.type;

  if (cmd === "SKIP_WAITING") {
    self.skipWaiting();
    return;
  }

  if (cmd === "CLEAR_CACHE") {
    event.waitUntil(
      cacheClean(null).then(() => {
        if (event.source) {
          event.source.postMessage({ type: "CACHE_CLEARED", at: Date.now() });
        }
      })
    );
    return;
  }

  if (cmd === "GET_VERSION") {
    if (event.source) {
      event.source.postMessage({
        type: "SW_VERSION",
        version: SW_VERSION,
        build: SW_BUILD,
        cache: CACHE
      });
    }
    return;
  }

  if (cmd === "CLEAN_OLD_CACHES") {
    event.waitUntil(
      cacheClean([CACHE]).then(() => {
        if (event.source) {
          event.source.postMessage({ type: "OLD_CACHES_CLEARED", keep: CACHE });
        }
      })
    );
  }
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (
    url.hostname.includes("workers.dev") ||
    url.pathname.includes("/v1/") ||
    event.request.method !== "GET"
  ) {
    return;
  }

  // Always network-first for SW itself so updates are discovered
  if (url.pathname.endsWith("/sw.js") || url.pathname.endsWith("sw.js")) {
    event.respondWith(
      fetch(event.request)
        .then((res) => res)
        .catch(() => caches.match(event.request))
    );
    return;
  }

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
        .catch(() =>
          caches.match(event.request).then((r) => r || caches.match("./index.html"))
        )
    );
    return;
  }

  // Static: stale-while-revalidate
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
