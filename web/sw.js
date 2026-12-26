const CACHE = 'focus-flow-v124';
const SHELL = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './adhan.mp3', './salawat.mp3', './fajr.mp3', './dhuhr.mp3', './asr.mp3', './maghrib.mp3', './isha.mp3', './index.html?v=112', './styles.css?v=112', './app.js?v=112', './manifest.json?v=112', './icon.svg?v=112', './icon-192.png?v=112', './icon-512.png?v=112', './icon-maskable-512.png?v=112'];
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
  if (data.type === 'ff-push-config' && data.url) event.waitUntil(caches.open('ff-push-cfg').then(c => c.put('./__push_cfg', new Response(String(data.url)))));
});

// v107: الخادم بيبعت push فاضي، وهنا بنسأله إيه اللي يتعرض
async function pushBase() {
  const hit = await (await caches.open('ff-push-cfg')).match('./__push_cfg');
  return hit ? (await hit.text()).replace(/\/+$/, '') : '';
}
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const focused = wins.some(w => w.visibilityState === 'visible' && w.focused);
    let items = [], snd = 'complete';
    try {
      const sub = await self.registration.pushManager.getSubscription();
      const base = await pushBase();
      if (sub && base) {
        const r = await fetch(base + '/due', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        if (r.ok) { const j = await r.json(); items = j.items || []; if (j.cfg && j.cfg.sound) snd = j.cfg.sound; }
      }
    } catch (e) {}
    if (focused) {
      // التطبيق قدامه: بيشغّل تنبيهاته بنفسه، ورسائل الأدمن بتظهر جواه
      for (const w of wins) { try { w.postMessage({ type: 'ff-push-items', items: items, sound: snd, shown: false }); } catch (e) {} }
      return;
    }
    if (!items.length) items = [{ title: 'FOCUS FLOW', body: '', tag: 'ff-generic' }];
    for (const it of items) {
      const loud = it.tag === 'ff-timer-end' || /^ff-(prayer-|admin|welcome)/.test(it.tag || '') || it.tag === 'ff-test';
      await self.registration.showNotification(it.title || 'FOCUS FLOW', { body: it.body || '', tag: it.tag || 'ff', icon: './icon-192.png', badge: './icon-192.png', renotify: true, requireInteraction: loud, silent: false, vibrate: loud ? [500, 200, 500, 200, 900, 200, 900] : [250, 120, 250], timestamp: Date.now(), data: { url: './' } });
    }
    for (const w of wins) { try { w.postMessage({ type: 'ff-push-items', items: items, sound: snd, shown: true }); } catch (e) {} }
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const tag = String(event.notification.tag || '');
  const play = /^ff-prayer-/.test(tag) ? 'adhan' : (tag === 'ff-timer-end' ? 'timer' : '');
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) { try { await wins[0].focus(); if (play) wins[0].postMessage({ type: 'ff-play', kind: play }); return; } catch (e) {} }
    await self.clients.openWindow(play ? './?ff=' + play : './');
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE && key !== 'ff-push-cfg').map(key => caches.delete(key)));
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
  // Opening the app must never wait on the network. The saved shell answers
  // immediately and the fresh copy is fetched in the background for next time, so a
  // slow or dead connection cannot leave a blank screen (the mosque app taught us
  // this the hard way on Dec 15).
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const saved = (await cache.match(request)) || (await cache.match('./index.html'));
      const refresh = fetch(request).then(response => {
        if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      }).catch(() => null);
      if (saved) return saved;
      const fresh = await refresh;
      if (fresh) return fresh;
      return new Response(
        '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>FOCUS FLOW</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0a0a;color:#e9edf5;font-family:system-ui">' +
        '<div style="text-align:center;padding:24px"><p style="font-size:15px;line-height:1.9">مفيش اتصال بالنت، والتطبيق مش محفوظ على الجهاز لسه.</p>' +
        '<button onclick="location.reload()" style="margin-top:14px;padding:12px 22px;border:0;border-radius:12px;background:#fff;color:#111;font-weight:700">إعادة المحاولة</button></div></body></html>',
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    })());
    return;
  }
  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok) caches.open(CACHE).then(cache => cache.put(request, response.clone()));
    return response;
  }).catch(() => request.mode === 'navigate' ? caches.match('./index.html') : Response.error())));
});
