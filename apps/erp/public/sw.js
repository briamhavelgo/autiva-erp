const CACHE_NAME = "autiva-erp-v4";
const OFFLINE_URL = "/offline";
const PRECACHE = ["/icons/icon-192.png", "/icons/icon-512.png", "/icons/apple-touch-icon.png"];
const FALLBACK_HTML =
  '<!doctype html><html lang="es"><body style="margin:0;display:grid;min-height:100vh;place-items:center;background:#070b12;color:#f8fafc;font-family:Arial,sans-serif"><p>Sin conexión. Abre la app de nuevo cuando tengas internet.</p></body></html>';

async function storeOfflinePage(response) {
  try {
    const html = await response.clone().text();
    const cache = await caches.open(CACHE_NAME);
    await cache.put(OFFLINE_URL, response.clone());
    const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((match) => match[1]);
    await Promise.all([...new Set(assets)].map((asset) => cache.add(asset).catch(() => {})));
  } catch {
    // Se reintenta en la próxima visita online.
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE).catch(() => {});
      const response = await fetch(OFFLINE_URL, { cache: "no-store" }).catch(() => null);
      if (response?.ok) await storeOfflinePage(response);
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // Solo navegaciones propias: nunca cachear API, RSC ni respuestas autenticadas.
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === OFFLINE_URL) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) event.waitUntil(storeOfflinePage(response.clone()));
          return response;
        } catch {
          const cached = await caches.match(OFFLINE_URL);
          return (
            cached ||
            new Response(FALLBACK_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })
          );
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      try {
        return await fetch(request);
      } catch {
        return Response.redirect(new URL(OFFLINE_URL, self.location.origin).href, 302);
      }
    })()
  );
});
