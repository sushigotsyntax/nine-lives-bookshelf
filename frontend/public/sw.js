const CACHE = 'paperbloom-v1';
const APP_SHELL = ['./', './index.html', './assets/index.js', './assets/index.css', './manifest.webmanifest', './icons/paperbloom.svg'];

self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET') return;
  const cacheResponse = response => { caches.open(CACHE).then(cache => cache.put(request, response.clone())); return response; };
  if (url.origin === self.location.origin) return event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(cacheResponse)).catch(() => request.mode === 'navigate' ? caches.match('./index.html') : undefined));
  if (url.hostname === 'openlibrary.org') return event.respondWith(fetch(request).then(response => { caches.open('paperbloom-search').then(cache => cache.put(request, response.clone())); return response; }).catch(() => caches.match(request)));
  if (url.hostname === 'covers.openlibrary.org') return event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => { caches.open('paperbloom-covers').then(cache => cache.put(request, response.clone())); return response; })));
});
