// The smallest service worker that makes the app installable and keeps it
// honest: the network is asked first, the cache is only what answers when the
// phone is offline. The cache name carries the build id, so a deploy leaves a
// new cache behind and every older one is deleted the moment it activates.
const BUILD = '66ae7896efac';
const CACHE = 'fahim-shell-' + BUILD;
const B = '/fahim-preview/';
const SHELL = [B, B + 'manifest.webmanifest', B + 'icon-192.png', B + 'icon-512.png', B + 'apple-touch-icon.png', B + 'favicon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL).catch(() => null))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // a page already on screen is still running last build's script: tell it
      // the new worker is in charge, so it can take the new build now
      .then(() => self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
      .then((list) =>
        list.forEach((client) => {
          try {
            client.postMessage({ type: 'fahim-reload', build: BUILD });
          } catch (e) {}
        })
      )
  );
});

self.addEventListener('message', (event) => {
  const data = event && event.data;
  if (data === 'skip-waiting' || (data && data.type === 'skip-waiting')) {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  // the API is never cached, and the version file must always be the live one
  if (url.pathname.indexOf(B + 'api/') === 0 || url.pathname.indexOf('/api/') === 0) return;
  if (url.pathname === B + 'version.json' || url.pathname === '/version.json') return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((hit) => hit || (req.mode === 'navigate' ? caches.match(B) : null))
      )
  );
});
