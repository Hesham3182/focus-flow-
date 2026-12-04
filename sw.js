const CACHE = 'focus-flow-v51';
const SHELL = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './adhan.mp3', './salawat.mp3', './fajr.mp3', './dhuhr.mp3', './asr.mp3', './maghrib.mp3', './isha.mp3', './index.html?v=21', './styles.css?v=21', './app.js?v=21', './manifest.json?v=21', './icon.svg?v=21', './icon-192.png?v=21', './icon-512.png?v=21', './icon-maskable-512.png?v=21'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(SHELL.map(url => cache.add(url).catch(() => null)))));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach(client => client.postMessage({ type: 'focus-flow-update', cache: CACHE }));
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (/\.mp4$/i.test(new URL(request.url).pathname)) return;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if(request.mode==='navigate'||request.destination==='document'){event.respondWith(fetch(request).then(response=>{if(response.ok)caches.open(CACHE).then(cache=>cache.put(request,response.clone()));return response;}).catch(()=>caches.match(request).then(c=>c||caches.match('./index.html'))));return;}
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  }).catch(() => request.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
