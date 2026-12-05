const CACHE_NAME = 'gatekeep-assets-v4';
const shell = ['/manifest.json', '/icon-192.png', '/icon-512.png'];
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(shell))
      .then(() => self.skipWaiting()),
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      caches.delete('vibesync-cache-v1'),
      caches.delete('gatekeep-assets-v2'),
      caches.delete('gatekeep-assets-v3'),
    ]).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (
    url.hostname === 'localhost' ||
    url.hostname === '127.0.0.1' ||
    req.method !== 'GET' ||
    url.origin !== self.location.origin ||
    req.headers.has('Authorization') ||
    req.headers.has('Range') ||
    url.search
  )
    return;
  if (!(
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/demo/covers/') ||
    shell.includes(url.pathname)
  ))
    return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(req);
      if (hit) return hit;
      const response = await fetch(req);
      if (
        response.ok &&
        !response.redirected &&
        !/private|no-store/i.test(response.headers.get('cache-control') || '')
      )
        await cache.put(req, response.clone());
      return response;
    })(),
  );
});
