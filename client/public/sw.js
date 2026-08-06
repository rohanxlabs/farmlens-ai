/**
 * FarmLens AI — Service Worker
 *
 * Strategy:
 *  - App shell (HTML entry point + manifest): cache-first. The shell never
 *    changes at the same URL, so a cached copy is always safe.
 *  - Static assets served by Vite (JS/CSS bundles with hashed filenames,
 *    fonts): cache-first. Hash in filename guarantees freshness.
 *  - API calls (/api/*): network-only, never cached. Stale farm data is
 *    worse than a network error.
 *  - Everything else (navigation requests, images): stale-while-revalidate.
 *    Shows cached content immediately, then updates the cache in the
 *    background so the next visit is fresh.
 *  - Offline fallback: if a navigation request fails AND nothing is cached,
 *    serve /offline.html so the farmer sees a helpful message instead of a
 *    browser error screen.
 */

const CACHE_NAME = 'farmlens-v2'

// Resources to pre-cache on install (app shell)
const PRECACHE_URLS = [
  '/',
  '/offline.html',
  '/manifest.json',
]

// ── Install: pre-cache the app shell ────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE_URLS))
  )
  // Activate immediately — don't wait for existing tabs to close
  self.skipWaiting()
})

// ── Activate: delete any stale caches from previous versions ────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    )
  )
  // Take control of all open clients immediately
  self.clients.claim()
})

// ── Fetch: route by request type ────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)

  // 1. API calls — always go to network; never serve stale data
  if (url.pathname.startsWith('/api/')) {
    return // let the browser handle it normally
  }

  // 2. Non-GET requests — pass through (POST, PATCH, DELETE, etc.)
  if (request.method !== 'GET') {
    return
  }

  // 3. Hashed static assets (Vite bundles: /assets/*.js, /assets/*.css)
  //    Cache-first: hash in filename guarantees the cached version is correct.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(request))
    return
  }

  // 4. Navigation requests (HTML pages) and everything else
  //    Stale-while-revalidate: fast first paint from cache, fresh in background.
  //    Falls back to /offline.html if both cache and network fail.
  event.respondWith(staleWhileRevalidate(request))
})

// ── Strategy helpers ─────────────────────────────────────────────────────────

/** Serve from cache; fall back to network and populate cache on miss. */
async function cacheFirst(request) {
  const cached = await caches.match(request)
  if (cached) return cached
  const networkResponse = await fetch(request)
  if (networkResponse.ok) {
    const cache = await caches.open(CACHE_NAME)
    cache.put(request, networkResponse.clone())
  }
  return networkResponse
}

/**
 * Serve from cache immediately while fetching a fresh copy in the background.
 * If the cache is empty and the network fails, serve /offline.html for
 * navigation requests so the farmer sees a useful offline page.
 */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)

  // Kick off a network fetch in the background regardless of cache state
  const networkFetch = fetch(request)
    .then(response => {
      if (response.ok) cache.put(request, response.clone())
      return response
    })
    .catch(() => null)

  if (cached) {
    // Return cached immediately; background fetch updates cache for next time
    networkFetch // fire-and-forget
    return cached
  }

  // Nothing cached — wait for the network
  const networkResponse = await networkFetch
  if (networkResponse) return networkResponse

  // Both cache and network failed — serve offline fallback for navigations
  if (request.mode === 'navigate') {
    return caches.match('/offline.html')
  }

  // Non-navigation (image, font, etc.) — nothing we can do
  return new Response('Offline', { status: 503, statusText: 'Service Unavailable' })
}
