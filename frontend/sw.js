const CACHE_NAME = "paperbloom-v2";

self.addEventListener("fetch", (event) => {
    if (event.request.method !== "GET") return;

    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            const networkResponse = fetch(event.request).then((response) => {
                if (!response || !response.ok) {
                    return response;
                }

                const responseForCache = response.clone();

                caches.open(CACHE_NAME).then((cache) => {
                    cache.put(event.request, responseForCache);
                });

                return response;
            });

            return cachedResponse || networkResponse;
        })
    );
});
