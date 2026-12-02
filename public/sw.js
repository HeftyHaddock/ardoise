// Service Worker Ardoise v2 — mode hors-ligne complet + Android Share Target
const CACHE_NAME = "ardoise-v2-__BUILD_HASH__";
const SHARE_CACHE_NAME = "ardoise-v2-shared-files";
const PRECACHE_URLS = __PRECACHE_URLS__;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== CACHE_NAME && k !== SHARE_CACHE_NAME && k.startsWith("ardoise-v2-"))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function handleShareTarget(request) {
  const scope = self.registration.scope;
  const redirectUrl = new URL("./?shared=1", scope).toString();

  try {
    const formData = await request.formData();
    const incoming = formData.getAll("files").filter((item) => item instanceof File && item.size > 0);

    if (incoming.length > 0) {
      await caches.delete(SHARE_CACHE_NAME);
      const cache = await caches.open(SHARE_CACHE_NAME);
      const entries = [];

      for (let i = 0; i < incoming.length; i++) {
        const file = incoming[i];
        const fileUrl = new URL(`./__shared__/file-${i}`, scope).toString();
        const type = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream");
        await cache.put(
          fileUrl,
          new Response(file, {
            headers: {
              "Content-Type": type,
            },
          }),
        );
        entries.push({ url: fileUrl, name: file.name || `document-${i + 1}.pdf`, type });
      }

      const manifestUrl = new URL("./__shared__/manifest.json", scope).toString();
      await cache.put(
        manifestUrl,
        new Response(JSON.stringify(entries), {
          headers: { "Content-Type": "application/json" },
        }),
      );
    }
  } catch {
    // Even if reading formData fails, still redirect back to the app cleanly
  }

  return Response.redirect(redirectUrl, 303);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Android PWA Share Target ("Partager -> Ardoise")
  if (req.method === "POST" && url.pathname.endsWith("/share-target")) {
    event.respondWith(handleShareTarget(req));
    return;
  }

  if (req.method !== "GET") return;

  // Google Fonts: cache-first so LaTeX & UI fonts work offline
  if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const fresh = await fetch(req);
          if (fresh.ok) cache.put(req, fresh.clone());
          return fresh;
        } catch {
          return new Response("", { status: 504 });
        }
      }),
    );
    return;
  }

  // Same-origin app assets: cache-first, fallback to network, then index.html for navigations
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        try {
          const fresh = await fetch(req);
          if (fresh.ok) cache.put(req, fresh.clone());
          return fresh;
        } catch {
          if (req.mode === "navigate") {
            const fallback = await cache.match(new URL("./index.html", self.registration.scope).toString());
            if (fallback) return fallback;
          }
          return new Response("Hors-ligne", { status: 503 });
        }
      }),
    );
  }
});
