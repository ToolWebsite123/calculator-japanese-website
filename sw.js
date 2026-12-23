/* 電卓・計算サイト service worker — offline cache of the 14 pages + assets.
   Activates only on https or localhost (registered from app.js). */
var CACHE = 'dentaku-v8';
var ASSETS = [
  './', 'index.html',
  'keisanki/', 'keisanki/index.html',
  'shohizei/', 'shohizei/index.html',
  'kansu/', 'kansu/index.html',
  'nissu/', 'nissu/index.html',
  'percent/', 'percent/index.html',
  'nenrei/', 'nenrei/index.html',
  'waribiki/', 'waribiki/index.html',
  'jikan/', 'jikan/index.html',
  'gasoline/', 'gasoline/index.html',
  'jikyu/', 'jikyu/index.html',
  'taishibou/', 'taishibou/index.html',
  'warikan/', 'warikan/index.html',
  'otsuri/', 'otsuri/index.html',
  '404.html', 'favicon.ico',
  'assets/style.css', 'assets/engine.js', 'assets/app.js', 'assets/icon.svg', 'assets/hero.webp',
  'manifest.webmanifest'
];
self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (ev) {
  if (ev.request.method !== 'GET') return;
  ev.respondWith(
    caches.match(ev.request, { ignoreSearch: true }).then(function (hit) {
      return hit || fetch(ev.request);
    })
  );
});
