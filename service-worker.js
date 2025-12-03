const CACHE_NAME = 'smart-cal-v1';
const ASSETS = [
  '.',
  'index.html',
  'style.css',
  'app.js',
  'firebase-config.js'
];

self.addEventListener('install', ev=> {
  ev.waitUntil(caches.open(CACHE_NAME).then(cache=> cache.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', ev=> {
  clients.claim();
});
self.addEventListener('fetch', ev=>{
  ev.respondWith(caches.match(ev.request).then(r=> r || fetch(ev.request)));
});
