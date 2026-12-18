// Makes the app usable with no network at all: opening the page, uploading
// a PDF, reading it (night mode, auto-scroll, everything) all work purely
// from files already on the device. The OCR files used by the quote
// feature aren't precached (they're large) — they're cached the first
// time a quote is made, and work offline from then on.
//
// CACHE_NAME is tied to the app's own version string — bump it together
// with BUILD_VERSION/version.txt on every deploy so old clients pick up a
// fresh cache instead of being stuck on stale precached files forever.
const CACHE_NAME = "scrollablepdf-2026-12-18.2";
const PRECACHE_URLS = [
  "./",
  "index.html",
  "manifest.json",
  "vendor/pdf.min.js",
  "vendor/pdf.worker.min.js",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(
        names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if(req.method !== "GET") return;

  const url = new URL(req.url);
  if(url.origin !== self.location.origin) return; // let CDN requests (jsPDF etc.) pass through untouched

  // version.txt is how the app itself detects it's running a stale cached
  // copy — it already fetches with cache:"no-store", so it must reach the
  // real network every time, not be answered from here.
  if(url.pathname.endsWith("/version.txt")) return;

  const isAppShellDoc = url.pathname.endsWith("/") || url.pathname.endsWith("/index.html");
  if(isAppShellDoc){
    // Network-first: an online visit always gets the latest page (so the
    // existing update-checker/banner keeps working normally), and only
    // falls back to the last cached copy when there's no connection.
    //
    // cache:"no-cache" makes that a real check with the server every time:
    // a plain fetch() may be answered from the browser's own HTTP cache,
    // which GitHub Pages lets keep the page for 10 minutes — on an iPhone
    // home-screen app that brought back the old version on every relaunch
    // even after "تحديث", so the update banner kept coming back. (Unchanged
    // pages still cost only a tiny "304 Not Modified" reply.)
    //
    // Stored under the address without its ?v=… so the offline copy is
    // always the latest page, whatever address it was loaded from.
    const key = url.origin + url.pathname;
    event.respondWith(
      fetch(req.url, { cache: "no-cache", credentials: "same-origin" })
        .then((res) => {
          if(res.ok){
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(key, copy));
          }
          return res;
        })
        .catch(() => caches.match(key).then((res) => res || caches.match(req, { ignoreSearch: true }) || caches.match("index.html")))
    );
    return;
  }

  // Everything else precached (pdf.js, manifest, icons) rarely changes —
  // cache-first for instant, reliable offline loads, refilling the cache
  // for next time if it's ever missing.
  event.respondWith(
    caches.match(req).then((cached) => {
      if(cached) return cached;
      return fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        return res;
      });
    })
  );
});
