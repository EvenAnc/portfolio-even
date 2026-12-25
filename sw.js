/**
 * Service worker: long-lived caching on a host that caps Cache-Control at
 * ten minutes. Three strategies, one per kind of file:
 *
 *   Media (images, plans, fonts, PDF, 3D model): stale-while-revalidate. Served at
 *   once from the cache, then refreshed in the background, so a file
 *   replaced under the same name shows up on the following visit.
 *
 *   Vendored libraries and bundles (build/): cache first. Their address
 *   carries the version, so the content behind it never changes. A new
 *   version of a bundle takes the place of the one before.
 *
 *   Pages and the few scripts served on their own: network first, bypassing the HTTP cache so
 *   that ES modules are never served in mixed versions. The cache only
 *   answers when offline.
 *
 * Caches that are not listed below are deleted on activation. Changing the
 * version makes every returning visitor download all media again.
 */

const VERSION = 'v2';
const MEDIA_CACHE = `portfolio-media-${VERSION}`;
const VENDOR_CACHE = `portfolio-vendor-${VERSION}`;
// Its own number: the former code cache, a hundred separate files, is of no use any more.
const CODE_CACHE = 'portfolio-code-v3';
const CURRENT_CACHES = [MEDIA_CACHE, VENDOR_CACHE, CODE_CACHE];

const MEDIA_EXTENSIONS = /\.(webp|png|gif|svg|woff2?|pdf|bin)$/i;
const VIDEO_EXTENSIONS = /\.(mp4|webm|mov)$/i;
const VENDOR_PATH = /\/vendor\//;
const BUNDLE_ADDRESS = /\/build\/[^?]+\?v=/;

// Only complete same-origin answers are stored: a partial (206) or error
// response kept in the cache would be served again on every later visit.
function isCacheable(response) {
    return Boolean(response) && response.status === 200 && response.type === 'basic';
}

// Storing runs beside the answer, never in front of it: the page gets the
// response as it streams, and a failed write (quota, offline) costs nothing
// but the cached copy. The event is kept alive until the write is over, or
// the browser could stop the worker half-way.
function storeCopy(event, cache, response) {
    if (!isCacheable(response)) return;
    event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
}

// The server names each version of a file with an ETag.
function isSameVersion(cached, response) {
    const version = response.headers.get('etag');
    return Boolean(cached && version) && cached.headers.get('etag') === version;
}

// Media: answer from the cache when possible and refresh it in the
// background. The refresh goes through the HTTP cache, so a file is
// re-requested at most once per freshness window.
async function staleWhileRevalidate(event) {
    const cache = await caches.open(MEDIA_CACHE);
    const cached = await cache.match(event.request);

    // The clone is taken before the page starts reading the body, since
    // this handler is registered first.
    const network = fetch(event.request).then(response => {
        // Unchanged: neither downloaded nor written again. The page already has the cached copy.
        if (response.ok && isSameVersion(cached, response)) response.body?.cancel();
        else storeCopy(event, cache, response);
        return response;
    });
    // A failed refresh only matters when there is no cached copy to serve.
    event.waitUntil(network.catch(() => {}));

    return cached || network;
}

// The cached copy is final, the network is only asked once per address.
async function cacheFirst(event, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(event.request);
    if (cached) return cached;

    const response = await fetch(event.request);
    if (isCacheable(response)) event.waitUntil(cache.delete(event.request, { ignoreSearch: true }));
    storeCopy(event, cache, response);
    return response;
}

// Code: the network is the reference, the cache only an offline fallback.
// 'no-cache' revalidates with the server instead of trusting the HTTP cache.
async function networkFirst(event) {
    const opening = caches.open(CODE_CACHE);
    try {
        const [cache, response] = await Promise.all([opening, fetch(event.request, { cache: 'no-cache' })]);
        storeCopy(event, cache, response);
        return response;
    } catch (error) {
        // Offline, a page asked with a query string (?lang=en) falls back to
        // the copy stored without it.
        const isNavigation = event.request.mode === 'navigate';
        const cache = await opening;
        const cached = await cache.match(event.request, { ignoreSearch: isNavigation });
        if (cached) return cached;
        throw error;
    }
}

self.addEventListener('install', () => {
    // No precaching: the first visit must not be slowed down. The caches
    // fill up as the visitor browses.
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(
            names.filter(name => !CURRENT_CACHES.includes(name))
                .map(name => caches.delete(name)),
        );
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const request = event.request;

    // Only same-origin GET requests are handled.
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;

    // A range request expects a partial answer; the cache only holds whole
    // files and would answer with one. The browser handles these itself.
    if (request.headers.has('range')) return;

    // Videos stream in pieces and weigh tens of megabytes: kept out of every
    // cache, the code cache included, where a whole film could otherwise land.
    if (VIDEO_EXTENSIONS.test(url.pathname)) return;

    if (VENDOR_PATH.test(url.pathname)) {
        event.respondWith(cacheFirst(event, VENDOR_CACHE));
    } else if (BUNDLE_ADDRESS.test(request.url)) {
        event.respondWith(cacheFirst(event, CODE_CACHE));
    } else if (MEDIA_EXTENSIONS.test(url.pathname)) {
        event.respondWith(staleWhileRevalidate(event));
    } else {
        event.respondWith(networkFirst(event));
    }
});
