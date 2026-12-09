/* Party Queue service worker
   - Saves the app on the phone so it opens fast and works on a patchy connection.
   - index.html and config.js are fetched fresh when online, so changes arrive straight away.
   - If you change any other file (icons, firebase.js), bump VERSION so phones fetch the new copy. */
const VERSION = 'pq-fb-v3';
const FILES = ['./', './index.html', './config.js', './firebase.js', './manifest.json',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon.png'];
const FRESH = ['index.html', 'config.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // Firebase traffic is left alone
  const fresh = req.mode === 'navigate' || FRESH.some(f => url.pathname.endsWith('/' + f));
  if (fresh) {
    const key = req.mode === 'navigate' ? './index.html' : req;
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
    return res;
  })));
});
