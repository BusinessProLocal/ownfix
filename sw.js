// OwnFix service worker — lets the app open with no signal (garage, driveway).
const CACHE = "ownfix-v63";
const FILES = ["./", "index.html", "privacy.html", "delete.html", "s.html", "lookup.html", "lookup.js?v=16", "words.js?v=17", "lang.js?v=1", "page.css?v=2", "checks.js?v=20", "joblist.js?v=10", "backup.js?v=9", "sync.js?v=24", "package.js?v=4", "qr.js?v=1", "sell.js?v=8", "app.js?v=65", "logo.png?v=3", "logo-word.png?v=3", "logo-print.jpg?v=1", "oswald-700.woff2", "oswald-500.woff2", "manifest.json?v=7", "icon-192.png?v=5", "icon-512.png?v=5", "icon-mask-192.png?v=5", "icon-mask-512.png?v=5"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// Network first (so updates show up), cache when offline.
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  if (new URL(e.request.url).pathname.startsWith("/api/")) return; // somebody's private records are never kept in this cache
  e.respondWith(
    // the page itself is always checked with the server, or the phone can hang on to the old version for 10 minutes
    (e.request.mode === "navigate" ? fetch(e.request, { cache: "no-cache" }) : fetch(e.request)).then(r => { if (!r.ok && r.type !== "opaque") return r; const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: false }).then(r => r || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});
