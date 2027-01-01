// Nine Lives Bookshelf app-shell cache: pages/assets work offline, API and book
// search always go to the network so the library is never stale.
const CACHE_NAME = "nlb-shell-v23";
const SHELL = [
  "./index.html",
  "./search.html",
  "./library.html",
  "./profile.html",
  "./css/style.css",
  "./js/api.js",
  "./js/app.js",
  "./js/library.js",
  "./js/search.js",
  "./js/scanner.js",
  "./js/cover.js",
  "./js/auth.js",
  "./login.html",
  "./manifest.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  ) {
    return; // network only: API + third-party (search, covers, OCR)
  }
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request).catch(() => caches.match(event.request))
    );
    return;
  }
  // Stale-while-revalidate: instant from cache, refresh in background.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) =>
            cache.put(event.request, copy)
          );
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
