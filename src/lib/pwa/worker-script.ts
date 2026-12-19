/** Service worker body: app shell cache + offline fallback (no full ERP data sync). */
export const PWA_CACHE_PREFIX = "jadeedx-pwa-";
export const PWA_SHELL_CACHE = `${PWA_CACHE_PREFIX}shell-v5`;

export const PWA_PRECACHE_URLS = [
  "/", "/offline", "/manifest.webmanifest",
  "/branding/jadeedx-erp-logo.svg",
  "/icon.svg", "/favicon.ico", "/apple-icon.png",
  "/icon.svg?v=erp-cube-green-v1", "/apple-icon.png?v=erp-cube-green-v1",
  "/pwa/jadeedx-erp-icon-192.png?v=erp-cube-green-v1", "/pwa/jadeedx-erp-icon-512.png?v=erp-cube-green-v1",
  "/pwa/jadeedx-erp-maskable-192.png?v=erp-cube-green-v1", "/pwa/jadeedx-erp-maskable-512.png?v=erp-cube-green-v1",
];

export const PWA_WORKER_SCRIPT = `
const CACHE_PREFIX = "${PWA_CACHE_PREFIX}";
const SHELL_CACHE = "${PWA_SHELL_CACHE}";
const PRECACHE = ${JSON.stringify(PWA_PRECACHE_URLS)};

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

function isNavigationRequest(request) {
  return request.mode === "navigate" || (request.method === "GET" && request.headers.get("accept")?.includes("text/html"));
}

function isStaticAsset(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/pwa/") || url.pathname.startsWith("/branding/");
}

function isApiOrMutation(request) {
  if (request.method !== "GET") return true;
  const path = new URL(request.url).pathname;
  return path.startsWith("/api/") || path.includes("_next/data");
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  if (isApiOrMutation(request)) {
    event.respondWith(
      fetch(request).catch(() =>
        new Response(
          JSON.stringify({ ok: false, offline: true, message: "You are offline." }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    return;
  }

  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          const network = fetch(request).then((response) => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          });
          return cached || network;
        })
      )
    );
    return;
  }

  if (isNavigationRequest(request)) {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/offline").then((offline) => offline || caches.match("/"))
      )
    );
    return;
  }

  event.respondWith(
    fetch(request).catch(() => caches.match(request).then((cached) => cached || new Response("", { status: 503 })))
  );
});
`.trim();
