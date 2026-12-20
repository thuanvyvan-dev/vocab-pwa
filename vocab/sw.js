var C = 'vocab-shell-v4';
var FRAME = 'vocab-frame-v1';
var FILES = ['./', './index.html', '../shell.js', './manifest.json', './icon-192.png', './icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(C).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== C && k.indexOf('vocab-shell-') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// ui.html: not handled here (the shell keeps its own cache 'vocab-ui-v1' and shows "Có bản mới").
// Versioned data (zh-dict.v2.json, hsk4.v1.json): cache-first, so new content needs a new file name. Shell assets: stale-while-revalidate (instant start).
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/ui\.html$/.test(u.pathname)) return;
  // The shell stores the app page here and opens it at a real URL (not srcdoc) so dictionary extensions can run in it.
  if (/\/app-frame\.html$/.test(u.pathname)) {
    e.respondWith(caches.open(FRAME).then(function (c) { return c.match(u.origin + u.pathname); }).then(function (hit) {
      return hit || fetch(e.request);
    }));
    return;
  }
  var immutable = /\.v\d+\.json$/.test(u.pathname);
  e.respondWith(caches.open(C).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      if (immutable && hit) return hit;
      var net = fetch(e.request).then(function (r) {
        if (r && r.ok) c.put(u.origin + u.pathname, r.clone());
        return r;
      }).catch(function () { return hit; });
      return hit || net;
    });
  }));
});
