"use client";

/**
 * Saves the whole kiosk for offline use: every page, the scripts/styles/fonts they load,
 * the pdf.js assets and every PDF slice. Runs in the page (not the service worker) so a large
 * library can keep downloading for as long as needed; public/sw.js serves the cached copies.
 */

const PAGES = "vg-pages-v1";
const STATIC = "vg-static-v1";
const DATA = "vg-data-v1";
const RESYNC_MS = 15 * 60 * 1000;

export type OfflineState =
  | { status: "unsupported" | "idle" | "ready" | "offline" | "error" }
  | { status: "saving"; done: number; total: number };

let state: OfflineState = { status: "idle" };
const listeners = new Set<() => void>();
function set(next: OfflineState) {
  state = next;
  listeners.forEach((l) => l());
}
export const offlineStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

const ASSET_RE = /(?:\/_next\/)?static\/(?:chunks|media|css)\/[A-Za-z0-9_\-.~/%]+?\.(?:m?js|css|woff2?|ttf|otf|wasm|png|jpe?g|svg|webp)/g;

function assetRefs(text: string) {
  const out = new Set<string>();
  for (const m of text.match(ASSET_RE) ?? []) out.add(m.startsWith("/_next/") ? m : `/_next/${m}`);
  return out;
}

async function fetchOk(url: string) {
  const res = await fetch(url, { cache: "no-store", credentials: "same-origin" });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res;
}

/** Returns the cached response for url, downloading and storing it first if needed. */
async function ensure(cache: Cache, url: string) {
  const hit = await cache.match(url);
  if (hit) return hit;
  const res = await fetchOk(url);
  await cache.put(url, res.clone());
  return res;
}

async function pool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }),
  );
}

let running: Promise<void> | null = null;

export function syncOffline() {
  if (!running) running = doSync().finally(() => (running = null));
  return running;
}

async function doSync() {
  if (!navigator.onLine) {
    set({ status: (await caches.has(PAGES)) ? "offline" : "error" });
    return;
  }
  try {
    const manifest: { pages: string[]; chunks: string[] } = await (await fetchOk("/api/offline-manifest")).json();
    const pdfjsFiles: string[] = await (await fetchOk("/pdfjs/manifest.json")).json();
    const [pages, statics, data] = await Promise.all([caches.open(PAGES), caches.open(STATIC), caches.open(DATA)]);

    const dataTodo: string[] = [];
    for (const url of manifest.chunks) if (!(await data.match(url))) dataTodo.push(url);
    let done = 0;
    const total = manifest.pages.length + dataTodo.length;
    const tick = () => set({ status: "saving", done: ++done, total });
    set({ status: "saving", done, total });

    // 1. Pages — always refreshed so text and chapter lists stay current.
    const queue = new Set<string>(["/icon.png", ...pdfjsFiles]);
    await pool(manifest.pages, 3, async (path) => {
      const res = await fetchOk(path);
      const html = await res.clone().text();
      await pages.put(new URL(path, location.origin).href, res);
      assetRefs(html).forEach((u) => queue.add(u));
      tick();
    });

    // 2. Scripts, styles, fonts — follow references inside JS/CSS so lazily loaded chunks are saved too.
    const seen = new Set<string>();
    while (queue.size) {
      const batch = [...queue].filter((u) => !seen.has(u));
      queue.clear();
      batch.forEach((u) => seen.add(u));
      await pool(batch, 6, async (url) => {
        try {
          const res = await ensure(statics, url);
          if (/\.(m?js|css)$/.test(url) && url.startsWith("/_next/")) {
            assetRefs(await res.text()).forEach((u) => !seen.has(u) && queue.add(u));
          }
        } catch (err) {
          console.warn("offline: could not save", url, err);
        }
      });
    }

    // 3. PDF slices — immutable, so only new ones are downloaded.
    await pool(dataTodo, 3, async (url) => {
      await ensure(data, url);
      tick();
    });

    // 4. Drop what the current deployment and library no longer use.
    const keepPages = new Set(manifest.pages.map((p) => new URL(p, location.origin).href));
    const keepData = new Set(manifest.chunks.map((p) => new URL(p, location.origin).href));
    const keepStatic = new Set([...seen].map((p) => new URL(p, location.origin).href));
    for (const req of await pages.keys()) if (!keepPages.has(req.url)) await pages.delete(req);
    for (const req of await data.keys()) if (!keepData.has(req.url)) await data.delete(req);
    for (const req of await statics.keys()) {
      if (new URL(req.url).pathname.startsWith("/_next/") && !keepStatic.has(req.url)) await statics.delete(req);
    }

    set({ status: "ready" });
  } catch (err) {
    console.warn("offline sync failed", err);
    set({ status: navigator.onLine ? "error" : "offline" });
  }
}

let started = false;

/** Registers the service worker and keeps the offline copy up to date while the kiosk runs. */
export function startOffline() {
  if (started) return;
  started = true;
  if (!("serviceWorker" in navigator) || !("caches" in window)) {
    set({ status: "unsupported" });
    return;
  }
  navigator.serviceWorker
    .register("/sw.js")
    .then(() => navigator.serviceWorker.ready)
    .then(() => syncOffline())
    .catch((err) => {
      console.warn("service worker registration failed", err);
      set({ status: "error" });
    });
  window.addEventListener("online", () => syncOffline());
  window.addEventListener("offline", () => set({ status: "offline" }));
  setInterval(() => navigator.onLine && syncOffline(), RESYNC_MS);
}
