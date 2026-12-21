/* EMAK IT Desk service worker — offline shell.
   Network-first for the app HTML so a new build always wins;
   cache-first for the icon assets only. */
var CACHE = 'emak-itdesk-v1';
var SHELL = ['./', './index.html', './pwa/icon-192.png', './pwa/icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;
  var isDoc = req.mode === 'navigate' || /\.html?$/.test(url.pathname) || url.pathname === '/';
  if (isDoc) {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(req, copy); });
      return res;
    }).catch(function () { return caches.match(req).then(function (r) { return r || caches.match('./index.html'); }); }));
    return;
  }
  if (/\/pwa\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then(function (r) { return r || fetch(req); }));
  }
});

/* push arrives only when the subscription exists; no fake notifications */
self.addEventListener('push', function (e) {
  var data = {};
  try { data = e.data ? e.data.json() : {}; } catch (err) { data = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(data.title || 'EMAK IT Desk', {
    body: data.body || '', icon: './pwa/icon-192.png', badge: './pwa/icon-192.png', data: data.url || './'
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(clients.openWindow(e.notification.data || './'));
});
