/*
 * Startup Conclave 2026 Digital Library offline service worker.
 *
 * Once the kiosk has loaded online, src/lib/offline.ts saves every page, script, font,
 * pdf.js asset and PDF slice into the caches below; this worker then serves them when the
 * network is gone.
 *  - Pages (navigations): network first (fresh content when online), cached copy when offline.
 *  - /_next/static, /pdfjs, PDF slices: cache first — these URLs are immutable.
 *  - React Server Component fetches are never cached: when offline they fail, and Next.js
 *    falls back to a normal page load, which is then served from the page cache.
 *  - /admin and /api/admin are never touched.
 */
const PAGES = "vg-pages-v1";
const STATIC = "vg-static-v1";
const DATA = "vg-data-v1";
const NETWORK_TIMEOUT_MS = 6000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("vg-") && ![PAGES, STATIC, DATA].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isStatic(url) {
  return url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/pdfjs/") || url.pathname === "/icon.png";
}

function isChunk(url) {
  return /^\/api\/chapters\/[^/]+\/chunks\/\d+$/.test(url.pathname);
}

async function cacheFirst(cacheName, request) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms));
}

async function page(request) {
  const url = new URL(request.url);
  const key = url.origin + url.pathname;
  const cache = await caches.open(PAGES);
  try {
    const res = await Promise.race([fetch(request), timeout(NETWORK_TIMEOUT_MS)]);
    if (res.ok && res.type === "basic") cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(key)) || (await cache.match(url.origin + "/"));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/api/admin")) return;

  if (request.mode === "navigate") {
    event.respondWith(page(request));
  } else if (isStatic(url)) {
    event.respondWith(cacheFirst(STATIC, request));
  } else if (isChunk(url)) {
    event.respondWith(cacheFirst(DATA, request));
  }
  // Everything else (RSC payloads, manifest API) goes straight to the network.
});
