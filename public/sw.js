const CACHE_SHELL = "ovitrampas-shell-v49";
const CACHE_TILES = "ovitrampas-tiles-v1";
const MAP_DOMAINS = [
  "server.arcgisonline.com",
  "services.arcgisonline.com",
  "tile.openstreetmap.org",
  "basemaps.cartocdn.com",
];
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_SHELL),
        response = await fetch("/index.html", { cache: "reload" });
      if (!response.ok) throw new Error("Shell indisponível");
      const html = await response.clone().text();
      await cache.put("/index.html", response.clone());
      await cache.put("/", response);
      const paths = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
        .map((m) => m[1])
        .filter((p) => p.startsWith("/"));
      await cache.addAll([...new Set(paths)]);
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith("ovitrampas-shell-") && key !== CACHE_SHELL)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== "GET") return;
  if (MAP_DOMAINS.includes(url.hostname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_TILES),
          cached = await cache.match(request);
        if (cached) return cached;
        const res = await fetch(request);
        if (res.ok) event.waitUntil(cache.put(request, res.clone()));
        return res;
      })(),
    );
    return;
  }
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/"))
    return;
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok)
            event.waitUntil(
              caches
                .open(CACHE_SHELL)
                .then((cache) => cache.put("/", response.clone())),
            );
          return response;
        } catch {
          const cache = await caches.open(CACHE_SHELL);
          return (
            (await cache.match("/")) ||
            (await cache.match("/index.html")) ||
            new Response(
              "Abra o aplicativo com internet antes de sair para o campo.",
              { status: 503 },
            )
          );
        }
      })(),
    );
    return;
  }
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_SHELL),
        cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) event.waitUntil(cache.put(request, response.clone()));
      return response;
    })(),
  );
});
