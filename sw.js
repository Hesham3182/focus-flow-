const CACHE = 'focus-flow-v20';
const SHELL = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './adhan.mp3', './salawat.mp3', './approach/fajr.mp3', './approach/dhuhr.mp3', './approach/asr.mp3', './approach/maghrib.mp3', './approach/isha.mp3', './index.html?v=17', './styles.css?v=17', './app.js?v=17', './manifest.json?v=17', './icon.svg?v=17', './icon-192.png?v=17', './icon-512.png?v=17'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  }).catch(() => request.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
