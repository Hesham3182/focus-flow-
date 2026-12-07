const CACHE = 'focus-flow-v105';
const SHELL = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './adhan.mp3', './salawat.mp3', './fajr.mp3', './dhuhr.mp3', './asr.mp3', './maghrib.mp3', './isha.mp3', './index.html?v=75', './styles.css?v=75', './app.js?v=75', './manifest.json?v=75', './icon.svg?v=75', './icon-192.png?v=75', './icon-512.png?v=75', './icon-maskable-512.png?v=75'];
// Tour videos stay out of SHELL: they are warmed in the background after install and
// cached on first play, so install never waits on the whole video set.
const VIDEOS = ['./welcome.mp4', './tour.mp4', './tour-focus.mp4', './tour-tasks.mp4', './tour-timetable.mp4', './tour-insights.mp4', './tour-muslim.mp4', './tour-settings.mp4', './tour-ambience.mp4'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => Promise.all(SHELL.map(url => cache.add(url).catch(() => null)))));
  self.skipWaiting();
});

async function cacheVideo(url) {
  const cache = await caches.open(CACHE);
  if (await cache.match(url)) return;
  const response = await fetch(url, { cache: 'no-store' });
  if (response.ok && response.status === 200) await cache.put(url, response);
}

// Warm the video cache off the critical path, so a normal visit ends up holding the videos
// without the whole set blocking install. The page asks for this once it is up; the idle
// callback is only a fallback for the case where no page message arrives.
async function precacheVideos() {
  for (const url of VIDEOS) {
    try { await cacheVideo(url); } catch (e) {}
  }
}

function precacheVideosInBackground() {
  const run = () => { precacheVideos(); };
  if (self.requestIdleCallback) self.requestIdleCallback(run, { timeout: 15000 });
  else setTimeout(run, 8000);
}

self.addEventListener('message', event => {
  const data = event.data || {};
  if (data.type === 'focus-flow-warm-videos') event.waitUntil(precacheVideos());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach(client => client.postMessage({ type: 'focus-flow-update', cache: CACHE }));
    precacheVideosInBackground();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method === 'GET' && url.origin === self.location.origin && /\.mp4$/i.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        // A range request comes back as 206; cache a full copy separately for next time.
        if (response.ok && response.status === 200) cache.put(request, response.clone()).catch(() => {});
        else if (response.status === 206) cacheVideo(url.href).catch(() => {});
        return response;
      } catch (e) {
        return new Response('', { status: 504, statusText: 'Video not available offline' });
      }
    })());
    return;
  }
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if(request.mode==='navigate'||request.destination==='document'){event.respondWith(fetch(request).then(response=>{if(response.ok)caches.open(CACHE).then(cache=>cache.put(request,response.clone()));return response;}).catch(()=>caches.match(request).then(c=>c||caches.match('./index.html'))));return;}
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  }).catch(() => request.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
