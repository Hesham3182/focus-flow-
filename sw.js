const CACHE = 'focus-flow-v108';
const SHELL = ['./', './index.html', './styles.css', './app.js', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './adhan.mp3', './salawat.mp3', './fajr.mp3', './dhuhr.mp3', './asr.mp3', './maghrib.mp3', './isha.mp3', './index.html?v=78', './styles.css?v=78', './app.js?v=78', './manifest.json?v=78', './icon.svg?v=78', './icon-192.png?v=78', './icon-512.png?v=78', './icon-maskable-512.png?v=78'];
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
    if (wins.some(w => w.visibilityState === 'visible' && w.focused)) return;
    let items = [];
    try {
      const sub = await self.registration.pushManager.getSubscription();
      const base = await pushBase();
      if (sub && base) {
        const r = await fetch(base + '/due', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        if (r.ok) items = (await r.json()).items || [];
      }
    } catch (e) {}
    if (!items.length) items = [{ title: 'FOCUS FLOW', body: '', tag: 'ff-generic' }];
    for (const it of items) {
      const loud = it.tag === 'ff-timer-end' || /^ff-prayer-/.test(it.tag || '') || it.tag === 'ff-test';
      await self.registration.showNotification(it.title || 'FOCUS FLOW', { body: it.body || '', tag: it.tag || 'ff', icon: './icon-192.png', badge: './icon-192.png', renotify: true, requireInteraction: loud, silent: false, vibrate: loud ? [500, 200, 500, 200, 900, 200, 900] : [250, 120, 250], timestamp: Date.now(), data: { url: './' } });
    }
    for (const w of wins) { try { w.postMessage({ type: 'ff-push-shown', tags: items.map(x => x.tag) }); } catch (e) {} }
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
