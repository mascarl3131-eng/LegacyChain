// Replaced by Vite only in a production build.
const shell = /* SHELL */ null;
if (!shell) throw new Error('Missing offline build manifest');

const name = 'legacychain-shell-' + shell.version;
const assets = new Map(shell.assets);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name);
    // Reject the whole update on any missing file or unexpected response.
    // Keep the active release available until all old tabs have closed.
    await cache.addAll(shell.assets.map(([path, integrity]) =>
      new Request(path, {
        cache: 'reload', credentials: 'omit', referrerPolicy: 'no-referrer',
        redirect: 'error', integrity,
      })));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== name &&
      (key.startsWith('legacychain-shell-') || /^legacychain-v\d+$/.test(key)))
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function navigate(request) {
  // Some mobile networks report "online" while the origin is unreachable.
  // Bound the wait for headers only on the two public shell routes.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 600);
  try {
    if (self.navigator.onLine !== false) {
      return await fetch(request, { cache: 'no-store', signal: controller.signal });
    }
  } catch {
    // Use the same release as the cached chunks.
  } finally {
    clearTimeout(timer);
  }
  return new Response(shell.html, { headers: {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    // A synthetic document does not inherit the origin's response headers.
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  } });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      request.headers.has('authorization') || request.headers.has('range') || url.search) return;

  if (request.mode === 'navigate') {
    if (url.pathname !== '/' && url.pathname !== '/index.html') return;
    event.respondWith(navigate(request));
    return;
  }

  // Never populate the cache from incoming requests, even under /assets/.
  if (!assets.has(url.pathname)) return;
  event.respondWith(caches.match(url.pathname, { cacheName: name })
    .catch(() => undefined).then(response => response || fetch(request)));
});
