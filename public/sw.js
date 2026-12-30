const CACHE = "takemap-offline-v2";
const SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icon.svg",
  "/capture.js",
  "/engine.js",
];
const MODELS = [
  "/models/tinyasr.wasm",
  "/models/en-ru-uk.tzf.gz",
  "/models/silero_vad.onnx.gz",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL);
      const html = await (await cache.match("/"))?.text();
      if (html) {
        const assets = [
          ...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),
        ].map((m) => m[1]);
        if (assets.length) await cache.addAll(assets);
      }
      // Best-effort warm of local model assets so offline sessions work on first disconnect.
      await Promise.allSettled(MODELS.map((url) => cache.add(url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("takemap-offline-") && key !== CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  const hit =
    (await cache.match(request, { ignoreVary: true })) ??
    (await cache.match(url.pathname, { ignoreVary: true }));
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) event.waitUntil(cache.put(url.pathname, response.clone()));
  return response;
}

async function networkFirst(event, fallbackUrl) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const url = new URL(request.url);
  try {
    const response = await fetch(request);
    if (response.ok) event.waitUntil(cache.put(url.pathname, response.clone()));
    return response;
  } catch (error) {
    const hit =
      (await cache.match(request, { ignoreVary: true })) ??
      (await cache.match(url.pathname, { ignoreVary: true })) ??
      (fallbackUrl ? await cache.match(fallbackUrl, { ignoreVary: true }) : undefined);
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(event, "/"));
    return;
  }
  if (url.pathname.startsWith("/models/") || url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(event));
    return;
  }
  event.respondWith(networkFirst(event));
});
