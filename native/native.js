/* FOCUS FLOW — native bridge (Android APK only, never loaded on the website).
   Schedules real local notifications for prayer times and the timer end, so they
   fire with the app closed and with no server. Everything is wrapped in try/catch:
   if anything fails the web app keeps working exactly as it does in the browser. */
(function () {
  // v3.1: never bail out silently. Even when nothing native is available this
  // script draws a diagnostic banner, so the APK tells us itself what is missing.
  var BUILD = 'v3.6';
  var errors = [];
  try {
    window.addEventListener('error', function (e) {
      try { errors.push(String((e && e.message) || 'error')); refreshBanner(); } catch (x) {}
    });
    window.addEventListener('unhandledrejection', function (e) {
      try { errors.push('promise: ' + String((e && e.reason && e.reason.message) || (e && e.reason) || 'rejected')); refreshBanner(); } catch (x) {}
    });
  } catch (e) {}
  var CAP = null, LN = null;
  // Capacitor 6 stopped filling Capacitor.Plugins with plugins the page never
  // imported, so in a plain script (this file) LocalNotifications and Geolocation
  // were simply missing: every schedule died with "Cannot read properties of null
  // (reading 'schedule')" and the permission check never ran, which is why the app
  // said it needed permission while Android had already granted it. registerPlugin
  // is the supported way to get the proxy without a bundler.
  function pluginOf(name) {
    try {
      if (!CAP) return null;
      if (CAP.Plugins && CAP.Plugins[name]) return CAP.Plugins[name];
      if (typeof CAP.registerPlugin === 'function') {
        var p = CAP.registerPlugin(name);
        try { CAP.Plugins = CAP.Plugins || {}; CAP.Plugins[name] = p; } catch (e) {}
        return p;
      }
      // Capacitor 6's native bridge exposes neither registerPlugin nor a filled
      // Capacitor.Plugins for npm plugins, but it does expose nativePromise (the
      // bridge calls it itself). Every Capacitor 6 plugin method is a promise
      // call, so a thin proxy over nativePromise is enough to reach the plugin.
      if (typeof CAP.nativePromise === 'function') {
        var proxy = new Proxy({}, {
          get: function (t, prop) {
            if (typeof prop !== 'string' || prop === 'then' || prop === 'toJSON') return undefined;
            return function (opts) { return CAP.nativePromise(name, prop, opts || {}); };
          }
        });
        try { CAP.Plugins = CAP.Plugins || {}; CAP.Plugins[name] = proxy; } catch (e) {}
        return proxy;
      }
    } catch (e) {}
    return null;
  }
  function grabCap() {
    CAP = window.Capacitor || null;
    if (!CAP) { LN = null; return false; }
    LN = pluginOf('LocalNotifications');
    return true;
  }
  grabCap();

  var DATA_KEY = 'focus-flow-data-v1';
  var TIMER_ID = 1000;
  var PRAYER_BASE = 1100;
  var NEAR_BASE = 1200;
  var PRAYERS = [['Fajr', 'الفجر'], ['Dhuhr', 'الظهر'], ['Asr', 'العصر'], ['Maghrib', 'المغرب'], ['Isha', 'العشاء']];
  var SALAWAT_BASE = 1300;
  var SALAWAT_MAX = 144;
  var ADHAN_BASE = 2000;
  var HORIZON_DAYS = 7;
  var CAL_KEY = 'ff.prayer-cal';
  // Android fixes a channel's sound when the channel is created, so the sound
  // only ever changes by using new channel ids. These are the v2 ids; the old
  // ones are deleted on start.
  var CH = { prayer: 'ff-prayer-v2', fajr: 'ff-prayer-fajr-v2', timer: 'ff-timer-v2', salawat: 'ff-salawat-v2' };
  // A sound the user picked cannot be attached to an existing channel, so the
  // SoundChannel plugin keeps one channel per sound and tells us which is current.
  // Empty means he never picked one and the bundled channel stays in use.
  var customCh = {};
  function soundPlugin() { try { return pluginOf('SoundChannel'); } catch (e) { return null; } }
  function loadCustomChannels() {
    var SC = soundPlugin();
    if (!SC || !SC.channels) return Promise.resolve();
    return SC.channels().then(function (r) {
      var next = r || {}, changed = false;
      for (var k in next) {
        if (!Object.prototype.hasOwnProperty.call(next, k)) continue;
        if ((next[k] || '') !== (customCh[k] || '')) changed = true;
      }
      customCh = next;
      // a new channel means the pending notifications have to move onto it
      if (changed) lastSig = '';
    }).catch(function () {});
  }

  var lastSig = '';
  var busy = false;
  var diag = { perm: 'unknown', hasPlugin: !!LN, scheduled: 0, syncs: 0, lastError: '', geo: 'idle', pending: null, exact: null, sdk: null, pluginVer: '', ftErr: '', battery: null, adhanAlarms: 0, nextAt: 0, armArmed: null, armNext: 0, armUpcoming: 0, cal: 0, calErr: '', paVer: '', paErr: '', amb: 'idle' };




  // ---- The Cloudflare worker only answers Access-Control-Allow-Origin for the
  // GitHub Pages origin, so from https://localhost every call dies as
  // "Failed to fetch". Route those calls through the native plugin: no CORS.
  // The patch is installed at load time and looks the plugin up per call, so a
  // bridge that is still booting cannot switch it off.
  function ffOverlay() {
    try { return pluginOf('FloatingTimer'); }
    catch (e) { return null; }
  }
  function ffFlatHeaders(h) {
    var flat = {};
    try {
      if (!h) return flat;
      if (Array.isArray(h)) { for (var i = 0; i < h.length; i++) flat[h[i][0]] = h[i][1]; return flat; }
      if (typeof h.forEach === 'function') { h.forEach(function (v, k) { flat[k] = v; }); return flat; }
      for (var k in h) if (Object.prototype.hasOwnProperty.call(h, k)) flat[k] = h[k];
    } catch (e) {}
    return flat;
  }
  function installHttp() {
    try {
      if (window.__ffHttpPatched || !window.fetch) return;
      window.__ffHttpPatched = true;
      var raw = window.fetch.bind(window);
      window.fetch = function (input, init) {
        try {
          var url = typeof input === 'string' ? input : (input && input.url) || '';
          if (url && url.indexOf('workers.dev') >= 0) {
            var FT = ffOverlay();
            if (FT && FT.httpPost) {
              return FT.httpPost({
                url: url,
                method: (init && init.method) || 'GET',
                headers: ffFlatHeaders(init && init.headers),
                body: init && typeof init.body === 'string' ? init.body : null
              }).then(function (r) {
                return new Response((r && r.body) || '', { status: (r && r.status) || 200, headers: { 'content-type': 'application/json' } });
              });
            }
            diag.ftErr = 'httpPost مش موجود (الإضافة مش متسجلة)';
          }
        } catch (e) {}
        return raw.apply(window, arguments);
      };
    } catch (e) {}
  }
  // The web app logs its AI/worker failures with console.warn; capture those so
  // the expanded panel can show the real reason instead of "it does not work".
  function installConsole() {
    try {
      if (window.__ffConsolePatched || !window.console) return;
      window.__ffConsolePatched = true;
      ['warn', 'error'].forEach(function (k) {
        var orig = window.console[k];
        if (!orig) return;
        window.console[k] = function () {
          try {
            var msg = Array.prototype.map.call(arguments, function (a) {
              return typeof a === 'string' ? a : String((a && (a.message || a.reason)) || a);
            }).join(' ');
            if (/\[IMO\]|failed to fetch|app ?check|recaptcha|network|CORS|quota/i.test(msg)) {
              diag.lastError = msg.replace(/\s+/g, ' ').slice(0, 170);
              refreshBanner();
            }
          } catch (e) {}
          return orig.apply(window.console, arguments);
        };
      });
    } catch (e) {}
  }
  function installXhr() {
    try {
      if (window.__ffXhrPatched || !window.XMLHttpRequest) return;
      window.__ffXhrPatched = true;
      var X = window.XMLHttpRequest, open = X.prototype.open, send = X.prototype.send;
      X.prototype.open = function (m, u) { try { this.__ffU = u; this.__ffM = m; } catch (e) {} return open.apply(this, arguments); };
      X.prototype.send = function (body) {
        var self = this;
        try {
          var u = self.__ffU || '';
          if (u.indexOf('workers.dev') >= 0) {
            var FT = ffOverlay();
            if (FT && FT.httpPost) {
              FT.httpPost({ url: u, method: self.__ffM || 'GET', headers: {}, body: typeof body === 'string' ? body : null }).then(function (r) {
                try {
                  var txt = (r && r.body) || '';
                  Object.defineProperty(self, 'readyState', { value: 4, configurable: true });
                  Object.defineProperty(self, 'status', { value: (r && r.status) || 200, configurable: true });
                  Object.defineProperty(self, 'responseText', { value: txt, configurable: true });
                  Object.defineProperty(self, 'response', { value: txt, configurable: true });
                  if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
                  if (typeof self.onload === 'function') self.onload();
                } catch (e) {}
              }).catch(function () { try { if (typeof self.onerror === 'function') self.onerror(); } catch (e) {} });
              return;
            }
          }
        } catch (e) {}
        return send.apply(self, arguments);
      };
    } catch (e) {}
  }

  // ---- Diagnostics that render no matter what, so a broken build explains itself.
  var bannerEl = null;
  function swState() {
    try {
      if (!navigator.serviceWorker) return 'مش مدعوم';
      return navigator.serviceWorker.controller ? 'لسه بيتحكم في الصفحة' : 'متوقف';
    } catch (e) { return '؟'; }
  }
  function bannerLines() {
    var cap = !!CAP;
    var native = false;
    try { native = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform()); } catch (e) {}
    var plugins = (CAP && CAP.Plugins) || {};
    var pend = (diag.pending == null || diag.pending < 0) ? '؟' : String(diag.pending);
    var out = [
      BUILD + ' · جوه التطبيق: ' + (native ? 'أيوه' : 'لأ'),
      'Capacitor: ' + (cap ? 'موجود' : 'مش موجود'),
      'إشعارات محلية: ' + (plugins.LocalNotifications ? 'موجودة' : 'مش موجودة'),
      'الموقع: ' + (plugins.Geolocation ? 'موجود' : 'مش موجود'),
      'مواقيت الصلاة: ' + (function () { try { return prayerPlace(readState()) || '؟'; } catch (e) { return '؟'; } })(),
      'النافذة العائمة: ' + (plugins.FloatingTimer ? ('موجودة' + (diag.pluginVer ? ' v' + diag.pluginVer : '')) : 'مش موجودة'),
      'إذن المنبهات الدقيقة: ' + (diag.exact === true ? 'مسموح' : diag.exact === false ? 'مقفول' : '؟'),
      'إذن الإشعارات: ' + (diag.perm || 'unknown'),
      'استثناء البطارية: ' + (diag.battery === true ? 'مسموح' : diag.battery === false ? 'مش مسموح' : '؟'),
      'أذان في أندرويد: ' + (diag.armArmed == null ? '؟' : diag.armArmed) + ' منبه' + (diag.armNext ? ' · الجاي ' + fmtTime(diag.armNext) : '') + (diag.exact === false ? ' · غير دقيق' : ''),
      'أذان مخطط: ' + (diag.adhanAlarms || 0) + ' منبه',
      'أيام المواقيت المحفوظة: ' + (diag.cal || 0) + ' شهر',
      'أندرويد شايف: ' + pend + ' إشعار',
      'service worker: ' + swState()
    ];
    if (diag.lastError) out.push('آخر خطأ: ' + diag.lastError);
    else if (errors.length) out.push('خطأ: ' + String(errors[0]).slice(0, 90));
    return out;
  }
  function refreshBanner() {
    try {
      if (bannerEl && bannerEl.parentNode) {
        var body = bannerEl.querySelector('[data-ffb-body]');
        if (body) body.textContent = bannerLines().join(' · ');
      }
    } catch (e) {}
  }
  // Collapsed is the default: one quiet line with the build number and nothing
  // else. Tapping it opens the full diagnostic lines; ✕ closes them again.
  var bannerMin = true;
  function applyBannerMode() {
    try {
      if (!bannerEl) return;
      var body = bannerEl.querySelector('[data-ffb-body]');
      var title = bannerEl.querySelector('[data-ffb-title]');
      var close = bannerEl.querySelector('[data-ffb-close]');
      if (body) body.style.display = bannerMin ? 'none' : 'block';
      if (close) close.style.display = bannerMin ? 'none' : 'inline';
      if (title) title.textContent = bannerMin ? BUILD : 'تشخيص الجسر · ' + BUILD;
      bannerEl.style.background = bannerMin ? 'transparent' : 'rgba(10,14,12,.96)';
      bannerEl.style.border = bannerMin ? 'none' : '1px solid rgba(224,192,106,.45)';
      bannerEl.style.boxShadow = bannerMin ? 'none' : '0 6px 18px rgba(0,0,0,.5)';
      bannerEl.style.padding = bannerMin ? '0 6px 2px' : '7px 10px';
      bannerEl.style.opacity = bannerMin ? '.45' : '1';
      bannerEl.style.textAlign = bannerMin ? 'center' : 'right';
    } catch (e) {}
  }
  function banner() {
    try {
      var host = document.body || document.documentElement;
      if (!host) { setTimeout(banner, 500); return; }
      var existing = document.getElementById('ff-native-banner');
      if (existing) { bannerEl = existing; refreshBanner(); applyBannerMode(); return; }
      var el = document.createElement('div');
      el.id = 'ff-native-banner';
      el.dir = 'rtl';
      el.style.cssText = 'position:fixed;left:6px;right:6px;bottom:4px;z-index:2147483000;border-radius:12px;font:500 10px/1.65 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;color:#e0c06a';
      el.innerHTML = '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b data-ffb-title style="font-size:10px;font-weight:500">' + BUILD + '</b><span data-ffb-close="1" style="padding:0 8px;color:#8b8;display:none">✕</span></div><div data-ffb-body style="opacity:.92;margin-top:4px;color:#d7d2c4;display:none"></div>';
      el.addEventListener('click', function (ev) {
        var t = ev.target;
        if (t && t.getAttribute && t.getAttribute('data-ffb-close') === '1') { bannerMin = true; applyBannerMode(); return; }
        bannerMin = !bannerMin; applyBannerMode();
      }, true);
      host.appendChild(el);
      bannerEl = el;
      refreshBanner();
      applyBannerMode();
    } catch (e) {}
  }

  // ---- Geolocation inside the WebView. The plain browser API never shows the
  // Android permission dialog here, so prayer times could never load. Route it
  // through the native plugin instead; the app's own code stays untouched.
  var watchSeq = 0;
  function installGeo() {
    if (!navigator || !navigator.geolocation) { diag.geo = 'no-web-api'; return; }
    var GEO = null;
    try { GEO = (CAP && CAP.Plugins && CAP.Plugins.Geolocation) || null; } catch (e) {}
    if (!GEO) { diag.geo = 'no-plugin'; return; }
    var mapPos = function (p) {
      var c = (p && p.coords) || {};
      var n = function (v) { return v == null ? null : v; };
      return { coords: { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy, altitude: n(c.altitude), altitudeAccuracy: n(c.altitudeAccuracy), heading: n(c.heading), speed: n(c.speed) }, timestamp: (p && p.timestamp) || Date.now() };
    };
    var opts = function (o) {
      o = o || {};
      return { enableHighAccuracy: !!o.enableHighAccuracy, timeout: Number(o.timeout) > 0 ? Number(o.timeout) : 12000, maximumAge: Number(o.maximumAge) >= 0 ? Number(o.maximumAge) : 0 };
    };
    var fail = function (err, msg) {
      diag.geo = 'error: ' + msg;
      if (err) err({ code: 2, message: msg, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
    };
    navigator.geolocation.getCurrentPosition = function (ok, err, o) {
      try {
        GEO.getCurrentPosition(opts(o)).then(function (p) { diag.geo = 'ok'; if (ok) ok(mapPos(p)); })
          .catch(function (e) { fail(err, String(e && e.message ? e.message : e)); });
      } catch (e) { fail(err, String(e && e.message ? e.message : e)); }
    };
    var watches = {};
    navigator.geolocation.watchPosition = function (ok, err, o) {
      var key = 'w' + (++watchSeq);
      try {
        GEO.watchPosition(opts(o), function (p) { if (ok) ok(mapPos(p)); })
          .then(function (id) { watches[key] = id; })
          .catch(function (e) { fail(err, String(e && e.message ? e.message : e)); });
      } catch (e) { fail(err, String(e && e.message ? e.message : e)); }
      return key;
    };
    navigator.geolocation.clearWatch = function (key) {
      var id = watches[key];
      if (id == null) return;
      delete watches[key];
      try { GEO.clearWatch({ id: id }).catch(function () {}); } catch (e) {}
    };
  }

  function readState() {
    try { return JSON.parse(localStorage.getItem(DATA_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function tzOffsetMs(utcMs, tz) {
    var p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(utcMs));
    var g = function (k) { for (var i = 0; i < p.length; i++) if (p[i].type === k) return Number(p[i].value); return 0; };
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - utcMs;
  }
  function tzEpoch(y, m, d, hh, mm, tz) {
    var guess = Date.UTC(y, m - 1, d, hh, mm);
    if (!tz) return new Date(y, m - 1, d, hh, mm).getTime();
    try { var u = guess - tzOffsetMs(guess, tz); u = guess - tzOffsetMs(u, tz); return u; } catch (e) { return new Date(y, m - 1, d, hh, mm).getTime(); }
  }
  function paPlugin() {
    try { return pluginOf('PrayerAlarms'); } catch (e) { return null; }
  }

  // ---- Prayer times for a whole week. The web app only keeps today, which is
  // why the APK could only ever queue today: any day he did not open the app had
  // nothing scheduled. One month at a time is cached in localStorage.
  function calKey(set) {
    var loc = (set && set.prayerLocation) || {};
    var meth = Number(set && set.prayerMethod) || 5;
    var where = loc.type === 'city'
      ? 'c:' + String(loc.city || '') + '/' + String(loc.country || '')
      : 'g:' + String(loc.latitude || '') + ',' + String(loc.longitude || '');
    return meth + '|' + where;
  }
  function readCal() {
    try { return JSON.parse(localStorage.getItem(CAL_KEY) || 'null'); } catch (e) { return null; }
  }
  function writeCal(o) { try { localStorage.setItem(CAL_KEY, JSON.stringify(o)); } catch (e) {} }
  function monthKey(d) { return d.getFullYear() + '-' + (d.getMonth() < 9 ? '0' : '') + (d.getMonth() + 1); }
  function isoKey(d) { return monthKey(d) + '-' + (d.getDate() < 10 ? '0' : '') + d.getDate(); }
  function calUrl(set, y, m) {
    var loc = (set && set.prayerLocation) || {}, meth = Number(set && set.prayerMethod) || 5;
    if (loc.type === 'city' && loc.city) {
      return 'https://api.aladhan.com/v1/calendarByCity/' + y + '/' + m + '?city=' + encodeURIComponent(loc.city) + '&country=' + encodeURIComponent(loc.country || 'Egypt') + '&method=' + meth;
    }
    var lat = Number(loc.latitude), lon = Number(loc.longitude);
    if (!isFinite(lat) || !isFinite(lon)) return '';
    return 'https://api.aladhan.com/v1/calendar/' + y + '/' + m + '?latitude=' + lat + '&longitude=' + lon + '&method=' + meth;
  }
  async function ensureCal(st) {
    var set = st.settings || {};
    var key = calKey(set);
    var cache = readCal();
    if (!cache || cache.key !== key || !cache.months) {
      cache = { key: key, months: {}, tz: (st.prayerData && st.prayerData.tz) || '' };
    }
    var want = [], now = new Date(), i;
    for (i = 0; i <= HORIZON_DAYS; i++) {
      var d = new Date(now.getTime() + i * 86400000);
      var mk = monthKey(d);
      if (!cache.months[mk] && want.indexOf(mk) < 0) want.push(mk);
    }
    for (i = 0; i < want.length; i++) {
      var bits = want[i].split('-');
      var url = calUrl(set, bits[0], bits[1]);
      if (!url) { diag.calErr = 'no location for the calendar'; continue; }
      try {
        var res = await fetch(url, { cache: 'no-store' });
        var json = await res.json();
        var rows = (json && json.data) || [];
        var days = {}, j;
        for (j = 0; j < rows.length; j++) {
          var g = rows[j] && rows[j].date && rows[j].date.gregorian;
          if (!g || !g.date) continue;
          var gb = String(g.date).split('-');
          if (gb.length !== 3) continue;
          // The API returns "05:01 (EET)" while the app stores "05:01". Keep the
          // same shape here or the planner silently matches nothing.
          var rawT = rows[j].timings || {}, cleanT = {};
          for (var pk in rawT) {
            if (!Object.prototype.hasOwnProperty.call(rawT, pk)) continue;
            var hm = String(rawT[pk] || '').match(/\d{1,2}:\d{2}/);
            if (hm) cleanT[pk] = hm[0].length === 4 ? '0' + hm[0] : hm[0];
          }
          days[gb[2] + '-' + gb[1] + '-' + gb[0]] = cleanT;
        }
        if (j > 0) { cache.months[want[i]] = days; }
        if (rows[0] && rows[0].meta && rows[0].meta.timezone) cache.tz = rows[0].meta.timezone;
        diag.calErr = '';
      } catch (e) {
        diag.calErr = 'cal ' + want[i] + ': ' + String((e && e.message) || e).slice(0, 70);
      }
    }
    var n = 0, k;
    for (k in cache.months) if (Object.prototype.hasOwnProperty.call(cache.months, k)) n++;
    diag.cal = n;
    writeCal(cache);
    return cache;
  }
  // the place the times were actually computed for: the resolved fix, or the
  // city he picked by hand. It travels with the alarm so the notification says
  // where the time came from.
  function prayerPlace(st) {
    var pd = (st && st.prayerData) || {};
    var loc = (st && st.settings && st.settings.prayerLocation) || {};
    var v = String(pd.locationName || loc.name || loc.city || '').trim();
    if (v && v !== 'استخدام موقعي' && v !== 'Use my location') return v.slice(0, 48);
    var lat = Number(loc.latitude), lon = Number(loc.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      try {
        var cache = JSON.parse(localStorage.getItem('ff-prayer-place-v1') || '{}') || {};
        var named = cache[lat.toFixed(2) + ',' + lon.toFixed(2)];
        if (named) return String(named).slice(0, 48);
      } catch (e) {}
      return lat.toFixed(2) + ', ' + lon.toFixed(2);
    }
    return '';
  }
  function dayTimings(cache, st, offset) {
    var d = new Date(Date.now() + offset * 86400000);
    var k = isoKey(d);
    if (offset === 0 && st.prayerData && st.prayerData.timings) {
      return { key: k, timings: st.prayerData.timings, tz: st.prayerData.tz || (cache && cache.tz) || '' };
    }
    var m = cache && cache.months && cache.months[monthKey(d)];
    if (m && m[k]) return { key: k, timings: m[k], tz: (cache && cache.tz) || '' };
    return null;
  }

  // The adhan is always an Android alarm now, never a page timer and never the
  // notification plugin's queue: the plugin sets an exact alarm when the phone
  // allows it and an inexact one when it does not, and the receiver posts the
  // notification and plays the adhan with the app closed.
  function adhanPathOn() {
    return !!paPlugin();
  }

  function plan(st, cache) {
    var out = { notifs: [], adhan: [] };
    var now = Date.now();
    var tm = st.timer || {};
    if (tm.running && Number(tm.deadline) > now + 5000) {
      var focus = tm.mode === 'focus';
      out.notifs.push({
        id: TIMER_ID,
        title: focus ? 'خلصت جلسة التركيز' : 'خلصت الاستراحة',
        body: focus ? 'خد استراحة، أنت تستاهل' : 'ارجع للتركيز',
        schedule: { at: new Date(Number(tm.deadline)), allowWhileIdle: true },
        channelId: customCh.focusEnd || CH.timer,
        autoCancel: true
      });
    }
    var set = st.settings || {};
    var useNativeAdhan = adhanPathOn();
    var di, k, key, ar, mm, at, lead, nearAt;
    for (di = 0; di < HORIZON_DAYS; di++) {
      var day = dayTimings(cache, st, di);
      if (!day || !day.timings) continue;
      var parts = day.key.split('-').map(Number);
      for (k = 0; k < PRAYERS.length; k++) {
        key = PRAYERS[k][0]; ar = PRAYERS[k][1];
        mm = String(day.timings[key] || '').match(/^(\d{1,2}):(\d{2})$/);
        if (!mm) continue;
        at = tzEpoch(parts[0], parts[1], parts[2], Number(mm[1]), Number(mm[2]), day.tz);
        if (at > now + 5000 && set.adhanEnabled) {
          if (useNativeAdhan) {
            // the local wall clock travels with the alarm so a timezone or clock
            // change re-arms it on the same prayer time, not the same instant
            out.adhan.push({ id: ADHAN_BASE + di * 10 + k, at: at, kind: key === 'Fajr' ? 'fajr' : 'adhan', prayer: ar, place: prayerPlace(st), y: parts[0], mo: parts[1], d: parts[2], hh: Number(mm[1]), mi: Number(mm[2]) });
          } else {
            out.notifs.push({
              id: PRAYER_BASE + di * 10 + k,
              title: 'حان الآن موعد صلاة ' + ar + ' 🕌',
              body: 'اللهم صل وسلم على نبينا محمد',
              schedule: { at: new Date(at), allowWhileIdle: true },
              channelId: (key === 'Fajr' ? CH.fajr : CH.prayer)
            });
          }
        }
        lead = Number(set.prayerApproach && set.prayerApproach[key]);
        nearAt = at - lead * 60000;
        if (lead && nearAt > now + 5000) {
          out.notifs.push({
            id: NEAR_BASE + di * 10 + k,
            title: 'اقتربت صلاة ' + ar,
            body: 'باقي حوالي ' + lead + ' دقيقة',
            schedule: { at: new Date(nearAt), allowWhileIdle: true },
            channelId: CH.prayer
          });
        }
      }
    }
    // Salawat reminder: the web app only shows it while the app is open, so the
    // APK queues real notifications. Twelve hours at the chosen interval.
    if (set.salawatReminder !== false) {
      var step = Math.max(5, Number(set.salawatInterval) || 5) * 60000;
      var until = now + 12 * 3600 * 1000, c = 0;
      for (var t = now + step; t < until && c < SALAWAT_MAX; t += step, c++) {
        out.notifs.push({
          id: SALAWAT_BASE + c,
          title: 'صلّوا على النبي ﷺ',
          body: 'اللهم صل وسلم على نبينا محمد',
          schedule: { at: new Date(t), allowWhileIdle: true },
          channelId: CH.salawat
        });
      }
    }
    return out;
  }

  function signature(st) {
    var tm = st.timer || {}, pd = st.prayerData || {}, set = st.settings || {};
    return [tm.running ? 1 : 0, Number(tm.deadline) || 0, tm.mode || '', pd.date || '', JSON.stringify(pd.timings || {}), pd.tz || '', pd.locationName || '',
      set.adhanEnabled ? 1 : 0, JSON.stringify(set.prayerApproach || {}),
      set.salawatReminder === false ? 0 : 1, Number(set.salawatInterval) || 5,
      new Date().toDateString(), diag.cal || 0, paPlugin() ? 'pa' : 'nopa', diag.exact === false ? 'inx' : 'ex'].join('|');
  }
  var OUR_IDS = [];
  (function () {
    for (var di = 0; di < HORIZON_DAYS; di++) {
      for (var k = 0; k < 5; k++) {
        OUR_IDS.push({ id: PRAYER_BASE + di * 10 + k });
        OUR_IDS.push({ id: NEAR_BASE + di * 10 + k });
      }
    }
    OUR_IDS.push({ id: TIMER_ID });
    for (var s = 0; s < SALAWAT_MAX; s++) OUR_IDS.push({ id: SALAWAT_BASE + s });
    // ids used by the previous build, so they cannot linger after an update
    for (var old = 0; old < 5; old++) { OUR_IDS.push({ id: PRAYER_BASE + old }); OUR_IDS.push({ id: NEAR_BASE + old }); }
    for (var old2 = 0; old2 < 36; old2++) OUR_IDS.push({ id: SALAWAT_BASE + old2 });
  })();

  function sync() {
    if (busy) return; busy = true;
    (async function () {
      try {
        await loadCustomChannels();
        var st = readState();
        var sig = signature(st);
        if (sig === lastSig) return;
        lastSig = sig;
        try { await LN.cancel({ notifications: OUR_IDS }); } catch (e) {}
        var cache = await ensureCal(st);
        var p = plan(st, cache);
        diag.scheduled = p.notifs.length;
        diag.syncs++;
        diag.prayer = !!(st.prayerData && st.prayerData.timings);
        diag.timer = !!(st.timer && st.timer.running);
        try { localStorage.setItem('ff-native-diag', JSON.stringify(diag)); } catch (e) {}
        pendingIds(function (ids) { diag.pending = ids ? ids.length : -1; refreshTests(); });
        if (p.notifs.length) {
          try { await LN.schedule({ notifications: p.notifs }); } catch (e) { lastSig = ''; diag.lastError = 'schedule: ' + (e && e.message ? e.message : e); }
        }
        var PA = paPlugin();
        if (PA && PA.schedule && p.adhan.length) {
          try {
            var r = await PA.schedule({ alarms: p.adhan });
            diag.adhanAlarms = (r && r.scheduled) || 0;
            diag.paErr = '';
          } catch (e) {
            diag.paErr = 'alarms: ' + String((e && e.message) || e).slice(0, 70);
          }
        } else if (PA && PA.schedule) {
          // No prayer times this run (the calendar fetch failed). Do not touch the
          // alarms Android already holds: wiping them here is what leaves him with
          // nothing at all until he opens the app again.
          diag.paErr = 'no times to arm';
        } else {
          diag.adhanAlarms = 0;
        }
        prayerAlarmState();
      } catch (e) {
        diag.lastError = 'sync: ' + (e && e.message ? e.message : e);
      } finally { busy = false; paint(); }
    })();
  }

  // ---- Native adhan alarms, battery exemption and the honest numbers ----
  function prayerAlarmState() {
    var PA = paPlugin();
    if (!PA) { diag.paVer = ''; return; }
    try {
      if (PA.version) PA.version().then(function (r) { diag.paVer = String((r && r.version) || '؟'); refreshTests(); }).catch(function () {});
      if (PA.exactState) PA.exactState().then(function (r) { diag.exact = !!(r && r.allowed); diag.sdk = r && r.sdk; refreshTests(); }).catch(function () {});
      if (PA.batteryState) PA.batteryState().then(function (r) { diag.battery = !!(r && r.exempt); refreshTests(); }).catch(function () {});
      if (PA.alarmState) PA.alarmState().then(function (r) {
        diag.armArmed = Number(r && r.armed) || 0;
        diag.armNext = Number(r && r.next) || 0;
        diag.armUpcoming = Number(r && r.upcoming) || 0;
        if (r && typeof r.exact === 'boolean') diag.exact = r.exact;
        refreshTests();
      }).catch(function () { diag.armArmed = null; });
      if (PA.list) PA.list().then(function (r) {
        var list = (r && r.alarms) || [], next = 0;
        for (var i = 0; i < list.length; i++) {
          var at = Number(list[i] && list[i].at) || 0;
          if (at && (!next || at < next)) next = at;
        }
        diag.adhanAlarms = Number(r && r.count) || list.length;
        diag.nextAt = next;
        refreshTests();
      }).catch(function () {});
    } catch (e) { diag.paErr = String((e && e.message) || e).slice(0, 70); }
  }

  function askBattery() {
    var PA = paPlugin();
    if (!PA || !PA.requestBatteryExemption) { overlayMsg = 'الإضافة مش متسجلة في النسخة دي'; refreshTests(); return; }
    try {
      PA.requestBatteryExemption().then(function () {
        setTimeout(prayerAlarmState, 4000);
      }).catch(function () {});
    } catch (e) {}
  }

  // ---- First run inside the APK: location, then notifications, then arm.
  // The exact-alarm and battery settings cannot be granted from a dialog, so the
  // panel keeps a button for those two instead of pretending they are automatic.
  function firstRunArm() {
    try {
      if (localStorage.getItem('ff.native.onboard') === '1') return;
      var st = readState();
      if (!(st.profile && st.profile.welcomed)) return;
      localStorage.setItem('ff.native.onboard', '1');
      var arm = function () { lastSig = ''; sync(); prayerAlarmState(); refreshTests(); };
      var askNotif = function () {
        try {
          if (LN && LN.requestPermissions) {
            LN.requestPermissions().then(function (r) { diag.perm = (r && r.display) || diag.perm; arm(); }).catch(arm);
          } else { arm(); }
        } catch (e) { arm(); }
      };
      try {
        if (navigator.geolocation && navigator.geolocation.getCurrentPosition) {
          navigator.geolocation.getCurrentPosition(function () { askNotif(); }, function () { askNotif(); }, { timeout: 15000, maximumAge: 60000 });
        } else { askNotif(); }
      } catch (e) { askNotif(); }
    } catch (e) {}
  }

  function paint() {
    try { refreshTests(); } catch (e) {}
    try { refreshBanner(); } catch (e) {}
  }


  // ---- Settings card: inside the APK the browser wording is wrong. Show the
  // phone's own notification state and send the button to the Android prompt.
  var patching = false, mo = null, moTimer = 0;
  function askNative() {
    try {
      var p = LN.requestPermissions ? LN.requestPermissions() : null;
      if (p && p.then) p.then(function (r) { diag.perm = (r && r.display) || diag.perm; paint(); sync(); schedulePatch(); }).catch(function () {});
    } catch (e) {}
    try { if (LN.checkPermissions) LN.checkPermissions().then(function (r) { if (r && r.display) diag.perm = r.display; paint(); schedulePatch(); }).catch(function () {}); } catch (e) {}
  }
  function testNow() {
    try {
      LN.schedule({ notifications: [{
        id: 1301,
        title: 'اختبار الإشعارات ✅',
        body: 'لو وصلتك الرسالة دي يبقى الإشعارات شغالة جوه التطبيق.',
        schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true },
        channelId: 'ff-timer'
      }] }).catch(function () {});
    } catch (e) {}
  }
  function patchPushCard() {
    if (patching || !document.body) return;
    var card = document.querySelector('.push-card');
    if (!card) return;
    patching = true;
    if (mo) mo.disconnect();
    try {
      var ar = (document.documentElement.getAttribute('lang') || 'ar').indexOf('ar') === 0;
      var granted = diag.perm === 'granted', denied = diag.perm === 'denied';
      var sub = card.querySelector('.card-subtitle');
      var st = granted
        ? (ar ? 'شغّالة: إشعارات الصلاة والمؤقت هتوصلك والتطبيق مقفول.' : 'On: prayer and timer notifications arrive with the app closed.')
        : denied
          ? (ar ? 'مقفولة: اسمح بالإشعارات من إعدادات الموبايل ← التطبيقات ← FOCUS FLOW ← الإشعارات.' : 'Blocked: allow notifications in the Android settings for this app.')
          : (ar ? 'لسه مش مسموح: دوس فعّل ووافق على طلب الإذن اللي هيظهر.' : 'Not allowed yet: tap turn on and accept the Android prompt.');
      if (sub && sub.textContent !== st) sub.textContent = st;
      var note = card.querySelector('.push-note');
      if (note) note.remove();
      var btn = card.querySelector('.push-actions [data-action="push-enable"], .push-actions [data-action="push-test"], .push-actions [data-action="ff-native-notif"], .push-actions [data-action="ff-native-test"]');
      if (btn) {
        btn.removeAttribute('disabled');
        var want = granted ? 'ff-native-test' : 'ff-native-notif';
        var label = granted ? (ar ? 'إشعار تجريبي' : 'Test notification') : (ar ? 'فعّل إشعارات الموبايل' : 'Turn on phone notifications');
        if (btn.textContent !== label) btn.textContent = label;
        if (btn.getAttribute('data-action') !== want) {
          btn.setAttribute('data-action', want);
          btn.addEventListener('click', function (ev) {
            ev.preventDefault(); ev.stopPropagation();
            if (want === 'ff-native-test') testNow(); else askNative();
          }, true);
        }
      }
    } finally {
      patching = false;
      if (mo) mo.observe(document.body, { childList: true, subtree: true });
    }
  }

  // ---- Test panel: he judges the whole build by this. Three tests, each fires
  // through the native bridge 15 seconds after the tap, so he can close the app
  // and check it rings while it is closed.
  var TESTS = [
    { k: 'basic', label: 'إشعار عادي', title: 'إشعار تجريبي ✅', body: 'لو وصلتك الرسالة دي يبقى الإشعارات شغالة جوه التطبيق.', channel: 'ff-timer-v2', id: 1401 },
    { k: 'adhan', label: 'صوت الأذان', title: 'حان الآن موعد الصلاة 🕌', body: 'ده صوت الأذان اللي هيطلع في ميعاد الصلاة.', channel: 'ff-prayer-v2', id: 1402 },
    { k: 'timer', label: 'نهاية جلسة التركيز', title: 'خلصت جلسة التركيز', body: 'خد استراحة، أنت تستاهل', channel: 'ff-timer-v2', id: 1403 },
    { k: 'native', label: 'منبه أندرويد (١٥ ثانية)', title: 'حان الآن موعد الصلاة 🕌', body: 'منبه أندرويد — اقفل التطبيق واستنى الصوت.', channel: 'ff-adhan-alert-v3', id: 2999 },
    { k: 'salawat', label: 'صوت الصلاة على النبي (١٥ ثانية)', title: 'صلّوا على النبي ﷺ', body: 'تسجيل الصلاة على النبي — اقفل التطبيق واستنى الصوت.', channel: 'ff-salawat-alert-v1', id: 2998 }
  ];
  var testState = {};
  function fmtTime(ts) {
    try { return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true }).format(new Date(ts)); }
    catch (e) { return new Date(ts).toLocaleTimeString(); }
  }
  function testStatus(t) {
    var st = testState[t.k];
    if (diag.perm === 'denied') return 'الإشعارات مقفولة من إعدادات الموبايل';
    if (diag.perm !== 'granted') return 'محتاج إذن الإشعارات';
    if (!st) {
      if (diag.exact === false) return 'إذن المنبهات الدقيقة مقفول — دوس الزرار اللي تحت';
      return 'لسه متجربش';
    }
    var now = Date.now();
    var err = st.err ? ' — ' + String(st.err).slice(0, 110) : '';
    if (st.native) {
      var what = st.what || 'الأذان';
      if (now < st.at) return 'منبه أندرويد متظبط — اقفل التطبيق واستنى ' + fmtTime(st.at) + err;
      return 'ضرب الساعة ' + fmtTime(st.at) + ' — لو سمعت ' + what + ' يبقى المسار شغال والتطبيق مقفول' + err;
    }
    if (st.delivered === true) return 'وصلت للأندرويد الساعة ' + fmtTime(st.at) + err;
    if (st.delivered === false && now > st.at + 3000) return 'المنبه ماضربش — الإشعار ماتوصلش' + err;
    if (st.ok === false) return 'أندرويد رفض الجدولة' + err;
    if (now < st.at) return 'في القائمة — هتوصل ' + fmtTime(st.at) + ' (بعد ' + Math.max(0, Math.round((st.at - now) / 1000)) + ' ثانية)' + err;
    return 'اتبعت الساعة ' + fmtTime(st.at) + ' — بستنى التأكيد' + err;
  }
  function headText() {
    var perm = diag.perm === 'granted' ? 'مسموح' : diag.perm === 'denied' ? 'مقفول' : 'مش مسموح';
    var pend = diag.pending == null ? '' : (diag.pending < 0 ? '' : ' · أندرويد شايف ' + diag.pending);
    return 'الإشعارات: ' + perm + ' · مخطط ' + (diag.scheduled || 0) + pend + ' · كل اختبار بيوصل بعد ١٥ ثانية، اقفل التطبيق واستنى.';
  }
  function fireTest(k) {
    var t = null, i;
    for (i = 0; i < TESTS.length; i++) if (TESTS[i].k === k) t = TESTS[i];
    if (!t) return;
    // the native test proves the alarm path itself: it goes through AlarmManager,
    // the receiver and the adhan service, so it can be checked with the app closed
    if (k === 'native') {
      var PAt = paPlugin();
      if (!PAt || !PAt.testAlarm) {
        testState[k] = { at: Date.now() + 15000, ok: false, err: 'إضافة المنبهات مش متسجلة' };
        refreshTests();
        return;
      }
      if (diag.perm !== 'granted') { askNative(); return; }
      try {
        PAt.testAlarm({ seconds: 15, kind: 'adhan', prayer: 'تجربة' }).then(function (r) {
          testState[k] = { at: Number(r && r.at) || (Date.now() + 15000), ok: null, err: '', delivered: null, native: true, what: 'الأذان' };
          refreshTests();
          prayerAlarmState();
        }).catch(function (e) {
          testState[k] = { at: Date.now() + 15000, ok: false, err: String((e && e.message) || e) };
          refreshTests();
        });
      } catch (e) {}
      return;
    }
    // same alarm path as the adhan test, with his salawat recording when he set one
    if (k === 'salawat') {
      var PAt2 = paPlugin();
      if (!PAt2 || !PAt2.testAlarm) {
        testState[k] = { at: Date.now() + 15000, ok: false, err: 'إضافة المنبهات مش متسجلة' };
        refreshTests();
        return;
      }
      if (diag.perm !== 'granted') { askNative(); return; }
      var goSalawat = function (soundPath) {
        try {
          PAt2.testAlarm({ seconds: 15, kind: 'salawat', prayer: 'تجربة', soundPath: soundPath || '' }).then(function (r) {
            testState[k] = { at: Number(r && r.at) || (Date.now() + 15000), ok: null, err: '', delivered: null, native: true, what: 'الصلاة على النبي' };
            refreshTests();
          }).catch(function (e) {
            testState[k] = { at: Date.now() + 15000, ok: false, err: String((e && e.message) || e) };
            refreshTests();
          });
        } catch (e) {}
      };
      // the recording lives inside the page's own storage, so it is copied into a
      // real file first; with no recording the bundled salawat sound is used
      try {
        if (window.ffSalawatAudio) {
          window.ffSalawatAudio().then(function (snd) {
            if (snd && snd.base64 && PAt2.putSound) {
              PAt2.putSound({ name: snd.name, base64: snd.base64 }).then(function (r) { goSalawat(r && r.path); }).catch(function () { goSalawat(''); });
            } else goSalawat('');
          }).catch(function () { goSalawat(''); });
          return;
        }
      } catch (e) {}
      goSalawat('');
      return;
    }
    if (diag.perm !== 'granted') { askNative(); return; }
    if (!LN || !LN.schedule) { testState[k] = { at: Date.now(), ok: false, err: 'إشعارات محلية مش موجودة' }; refreshTests(); return; }
    var at = Date.now() + 15000;
    testState[k] = { at: at, ok: null, err: '', delivered: null };
    refreshTests();
    checkExact();
    function watchDelivery() {
      var wait = Math.max(0, at - Date.now()) + 4000;
      setTimeout(function () {
        try {
          if (!LN.getDeliveredNotifications) { testState[k].delivered = null; refreshTests(); return; }
          LN.getDeliveredNotifications().then(function (r) {
            var list = (r && r.notifications) || [], hit = false;
            for (var j = 0; j < list.length; j++) if (list[j].id === t.id) hit = true;
            testState[k].delivered = hit;
            if (hit) testState[k].ok = true;
            refreshTests();
          }).catch(function () {});
        } catch (e) {}
      }, wait);
    }
    function schedule(obj, exactFlag) {
      var n = { id: t.id, title: t.title, body: t.body, schedule: { at: new Date(at) }, channelId: t.channel };
      if (exactFlag) n.schedule.allowWhileIdle = true;
      return LN.schedule({ notifications: [n] });
    }
    var exact = diag.exact !== false;
    var pr;
    try { pr = schedule({}, exact); } catch (e) { pr = Promise.reject(e); }
    pr.then(function () {
      testState[k].ok = true;
      refreshTests();
      watchDelivery();
    }).catch(function (e) {
      var msg = String((e && (e.message || e.error || e)) || 'رفض');
      // An exact alarm can be refused; an inexact one still fires, just later.
      try {
        schedule({}, false).then(function () {
          testState[k].ok = true;
          testState[k].err = 'احتياطي غير دقيق: ' + msg;
          refreshTests();
          watchDelivery();
        }).catch(function (e2) {
          testState[k].ok = false;
          testState[k].err = msg + ' | ' + String((e2 && (e2.message || e2.error || e2)) || '');
          refreshTests();
        });
      } catch (e3) {
        testState[k].ok = false;
        testState[k].err = msg;
        refreshTests();
      }
      refreshTests();
    });
  }
  // ---- floating window style: three looks, capsule is the default ----------
  var ftStyle = 'capsule';
  function ftPlugin() { try { return pluginOf('FloatingTimer'); } catch (e) { return null; } }
  function paintStyleButtons() {
    try {
      var b = document.querySelectorAll('[data-ffstyle]');
      for (var i = 0; i < b.length; i++) {
        var on = b[i].getAttribute('data-ffstyle') === ftStyle;
        b[i].style.borderColor = on ? '#e0c06a' : '';
        b[i].style.color = on ? '#e0c06a' : '';
        b[i].style.fontWeight = on ? '700' : '';
        b[i].style.opacity = on ? '1' : '.7';
      }
    } catch (e) {}
  }
  function setFtStyle(v) {
    if (v !== 'bubble' && v !== 'capsule' && v !== 'card') v = 'capsule';
    ftStyle = v;
    paintStyleButtons();
    var p = ftPlugin();
    if (p && p.setStyle) {
      try {
        p.setStyle({ style: v }).then(function (r) {
          if (r && r.style) ftStyle = r.style;
          paintStyleButtons();
        }).catch(function () {});
      } catch (e) {}
    }
  }
  function loadFtStyle() {
    var p = ftPlugin();
    if (!p || !p.getStyle) { paintStyleButtons(); return; }
    try {
      p.getStyle().then(function (r) {
        if (r && r.style) ftStyle = r.style;
        paintStyleButtons();
      }).catch(function () { paintStyleButtons(); });
    } catch (e) { paintStyleButtons(); }
  }
  function testCardHtml() {
    var rows = '';
    var STYLES = [['bubble', 'فقاعة'], ['capsule', 'كبسولة'], ['card', 'كارت']];
    var sbtns = '';
    for (var sy = 0; sy < STYLES.length; sy++) {
      var onS = STYLES[sy][0] === ftStyle;
      sbtns += '<button class="secondary-control" type="button" data-ffstyle="' + STYLES[sy][0] + '"'
        + ' style="flex:1;padding:8px 4px;' + (onS ? 'border-color:#e0c06a;color:#e0c06a;font-weight:700;' : 'opacity:.7;') + '">'
        + STYLES[sy][1] + '</button>';
    }
    rows += '<div style="padding:10px 0;border-top:1px solid rgba(255,255,255,.07)">'
      + '<div style="font-weight:600;margin-bottom:6px">شكل النافذة العائمة</div>'
      + '<div style="display:flex;gap:8px">' + sbtns + '</div>'
      + '<div style="font-size:11px;opacity:.7;margin-top:6px">الكبسولة هي الافتراضي. التغيير بيسري على العداد الشغال على طول.</div></div>';
    for (var i = 0; i < TESTS.length; i++) {
      var t = TESTS[i];
      rows += '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-top:1px solid rgba(255,255,255,.07)">'
        + '<div style="min-width:0"><div style="font-weight:600">' + t.label + '</div>'
        + '<div data-fftest-status="' + t.k + '" style="font-size:11px;opacity:.75;margin-top:2px">' + testStatus(t) + '</div></div>'
        + '<button class="secondary-control" type="button" data-fftest="' + t.k + '">جرّب</button></div>';
    }
    if (diag.exact === false) {
      rows += '<div style="padding-top:10px;border-top:1px solid rgba(255,255,255,.07)">'
        + '<button class="secondary-control" type="button" data-ffexact="1" style="width:100%">فعّل إذن "المنبهات والتنبيهات"</button>'
        + '<div style="font-size:11px;opacity:.7;margin-top:6px">من غيره أندرويد بيأخر الإشعارات أو يلغيها.</div></div>';
    }
    if (diag.battery === false) {
      rows += '<div style="padding-top:10px;border-top:1px solid rgba(255,255,255,.07)">'
        + '<button class="secondary-control" type="button" data-ffbat="1" style="width:100%">اسمح بالتشغيل في الخلفية (استثناء البطارية)</button>'
        + '<div style="font-size:11px;opacity:.7;margin-top:6px">من غيره النظام بيوقف التطبيق وممكن الأذان يضيع.</div></div>';
    }
    rows += '<div style="padding-top:10px;border-top:1px solid rgba(255,255,255,.07)">'
      + '<button class="secondary-control" type="button" data-ffset="open" style="width:100%">افتح إعدادات التطبيق (الإشعارات والمنبهات)</button></div>';
    return '<div class="settings-heading"><span>اختبار الإشعارات · ' + BUILD + '</span><div class="card-subtitle" data-fftest-head>' + headText() + '</div></div>'
      + '<div data-ffdiag style="font-size:11px;line-height:1.7;opacity:.8;margin:2px 0 6px">' + bannerLines().join(' · ') + '</div>' + rows;
  }
  function mountTestCard(host, suffix, after) {
    if (!host || document.getElementById('ff-native-tests-' + suffix)) return;
    var card = document.createElement('section');
    card.id = 'ff-native-tests-' + suffix;
    card.className = 'panel settings-card';
    card.innerHTML = testCardHtml();
    card.addEventListener('click', function (ev) {
      var s0 = ev.target.closest && ev.target.closest('[data-ffexact]');
      if (s0) {
        ev.preventDefault(); ev.stopPropagation();
        var FX = ffOverlay();
        if (FX && FX.openExactAlarmSettings) { try { FX.openExactAlarmSettings(); } catch (e) {} }
        else { diag.ftErr = 'الإضافة مش متسجلة — مش عارف أفتح الإعداد'; refreshTests(); }
        return;
      }
      var sb = ev.target.closest && ev.target.closest('[data-ffbat]');
      if (sb) { ev.preventDefault(); ev.stopPropagation(); askBattery(); return; }
      var s1 = ev.target.closest && ev.target.closest('[data-ffset]');
      if (s1) { ev.preventDefault(); ev.stopPropagation(); openAppSettings(); return; }
      var ss = ev.target.closest && ev.target.closest('[data-ffstyle]');
      if (ss) { ev.preventDefault(); ev.stopPropagation(); setFtStyle(ss.getAttribute('data-ffstyle')); return; }
      var b = ev.target.closest && ev.target.closest('[data-fftest]');
      if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      fireTest(b.getAttribute('data-fftest'));
    }, true);
    if (after && after.parentElement === host) after.insertAdjacentElement('afterend', card);
    else host.insertBefore(card, host.firstChild);
  }
  function refreshTests() {
    try {
      var cards = document.querySelectorAll('[id^="ff-native-tests-"]');
      for (var i = 0; i < cards.length; i++) {
        var head = cards[i].querySelector('[data-fftest-head]');
        if (head) head.textContent = headText();
        for (var j = 0; j < TESTS.length; j++) {
          var el = cards[i].querySelector('[data-fftest-status="' + TESTS[j].k + '"]');
          if (el) el.textContent = testStatus(TESTS[j]);
        }
      }
      var ov = document.querySelector('[data-ffov-status]');
      if (ov) ov.textContent = overlayStatus();
      var dg = document.querySelectorAll('[data-ffdiag]');
      for (var d = 0; d < dg.length; d++) dg[d].textContent = bannerLines().join(' · ');
    } catch (e) {}
  }
  // The settings page is built by app.js and its <main> only carries the
  // page-from-left class during the slide animation, so that class is never a
  // reliable hook. Find the host from the settings cards themselves instead.
  function settingsHost() {
    var card = document.querySelector('.settings-card');
    if (!card) return null;
    var host = card.parentElement;
    var p = host;
    while (p && p.parentElement && p.parentElement !== document.body && p.tagName !== 'MAIN') p = p.parentElement;
    return p || host;
  }
  function visible(el) {
    try {
      if (!el || !el.getClientRects) return false;
      if (!el.getClientRects().length) return false;
      var st = window.getComputedStyle(el);
      return !!st && st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity || 1) > 0.01;
    } catch (e) { return false; }
  }
  function dropCard(suffix) {
    var el = document.getElementById('ff-native-tests-' + suffix);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  // He does not want this card scattered through the app: Settings only, plus
  // the top of the admin page. Both are checked for being on screen right now.
  function patchTests() {
    if (!document.body) return;
    var cards = document.querySelectorAll('.settings-card'), host = null;
    for (var i = 0; i < cards.length; i++) {
      if (visible(cards[i])) { host = cards[i].parentElement; break; }
    }
    if (host && visible(host)) {
      mountTestCard(host, 'app', host.children.length > 1 ? host.children[0] : null);
      mountOverlayCard(host, document.getElementById('ff-native-tests-app'));
    } else {
      dropCard('app');
    }
    var page = document.querySelector('section.adm-page');
    if (page && visible(page)) mountTestCard(page, 'admin', page.querySelector('.adm-tabs'));
    else dropCard('admin');
    refreshTests();
  }
  function anyPendingTest() {
    for (var k in testState) if (testState[k] && Date.now() < testState[k].at + 5000) return true;
    return false;
  }


  // ---- Ask Android what it actually has queued. If the exact-alarm permission
  // is missing the plugin call fails silently, so this is the only honest check.
  function pendingIds(cb) {
    try {
      if (!LN.getPending) { cb(null); return; }
      LN.getPending().then(function (r) {
        var list = (r && r.notifications) || [], ids = [];
        for (var i = 0; i < list.length; i++) ids.push(list[i].id);
        cb(ids);
      }).catch(function () { cb(null); });
    } catch (e) { cb(null); }
  }
  function openAppSettings() {
    var FT = overlayPlugin();
    if (FT && FT.openAppSettings) {
      try {
        FT.openAppSettings().then(function () { overlayMsg = 'اتفتحت إعدادات التطبيق'; refreshTests(); })
          .catch(function (e) { overlayMsg = 'الإعدادات مافتحتش: ' + String((e && e.message) || e); refreshTests(); });
        return;
      } catch (e) { overlayMsg = 'الإعدادات مافتحتش: ' + String(e && e.message ? e.message : e); refreshTests(); }
    }
    overlayMsg = 'الإضافة مش متسجلة في النسخة دي — مفيش زرار يفتح الإعدادات';
    refreshTests();
  }

  // ---- Floating timer overlay (native plugin, v3). Needs the "draw over other
  // apps" permission, which Android only grants from the settings screen.
  var overlayMsg = '';
  function probeOverlay() {
    var FT = ffOverlay();
    if (!FT) {
      diag.ftErr = 'Capacitor.Plugins.FloatingTimer فاضي — الملف مش متسجل في النسخة دي';
      return;
    }
    try {
      if (FT.version) {
        FT.version().then(function (r) { diag.pluginVer = String((r && r.version) || '؟'); diag.ftErr = ''; refreshBanner(); refreshTests(); })
          .catch(function (e) { diag.ftErr = 'version: ' + String((e && e.message) || e); refreshBanner(); refreshTests(); });
      } else {
        diag.ftErr = 'نسخة قديمة من الإضافة (مفيش version)';
      }
      if (FT.getStyle) {
        FT.getStyle().then(function (r) {
          overlayStyle = String((r && r.style) || 'capsule');
          refreshStyleButtons();
        }).catch(function () {});
      }
    } catch (e) { diag.ftErr = String(e && e.message ? e.message : e); }
  }
  function checkExact() {
    var FT = ffOverlay();
    if (!FT || !FT.exactAlarmState) return;
    try {
      FT.exactAlarmState().then(function (r) {
        diag.exact = !!(r && r.allowed);
        diag.sdk = r && r.sdk;
        refreshBanner(); refreshTests();
      }).catch(function () {});
    } catch (e) {}
  }
  function overlayPlugin() {
    try { return CAP.Plugins && CAP.Plugins.FloatingTimer; } catch (e) { return null; }
  }
  function overlayStatus() {
    if (!overlayPlugin()) return 'مش متسجلة في النسخة دي — ' + (diag.ftErr || 'الملف مش متسجل');
    if (diag.ftErr) return diag.ftErr;
    return overlayMsg || ('جاهزة' + (diag.pluginVer ? ' (إضافة v' + diag.pluginVer + ')' : '') + ' — بتفضل فوق أي تطبيق تاني، وتقفلها من علامة ✕.');
  }
  function overlayStart() {
    var FT = overlayPlugin();
    if (!FT) { overlayMsg = 'النسخة دي مش فيها النافذة العائمة'; refreshTests(); return; }
    var st = readState(), tm = st.timer || {}, now = Date.now();
    var remain = tm.running && Number(tm.deadline) > now ? Number(tm.deadline) - now : (Number(tm.remainingMs) || 0);
    if (!(remain > 60000)) remain = 25 * 60000;
    try {
      FT.isAllowed().then(function (r) {
        if (!r || !r.allowed) {
          overlayMsg = 'محتاج إذن "الرسم فوق التطبيقات التانية" — هيفتحلك الإعدادات، فعّله وارجع دوس تاني';
          refreshTests();
          try { FT.openSettings(); } catch (e) {}
          return;
        }
        return FT.start({ endAt: now + remain, totalMs: remain, mode: tm.mode || 'focus' }).then(function () {
          overlayMsg = 'شغالة دلوقتي — اقفل التطبيق وشوفها فوق';
          refreshTests();
        });
      }).catch(function () { overlayMsg = 'مش عرفت أشغل النافذة'; refreshTests(); });
    } catch (e) {
      overlayMsg = 'مش عرفت أشغل النافذة';
      refreshTests();
    }
  }
  function overlayStop() {
    var FT = overlayPlugin();
    if (FT && FT.stop) { try { FT.stop(); } catch (e) {} }
    overlayMsg = 'اتقفلت';
    refreshTests();
  }
  function overlayCardHtml() {
    return '<div class="settings-heading"><span>النافذة العائمة للمؤقت</span><div class="card-subtitle" data-ffov-status>' + overlayStatus() + '</div></div>'
      + '<div style="font-size:12px;opacity:.8;margin:4px 0 6px">شكل النافذة</div>'
      + '<div class="push-actions" data-ffstyles>' + styleButtonsHtml() + '</div>'
      + '<div class="push-actions">'
      + '<button class="solid-button" type="button" data-ffov="start">شغّل النافذة العائمة</button>'
      + '<button class="secondary-control" type="button" data-ffov="stop">اقفلها</button>'
      + '</div>';
  }
  // Three looks, remembered on the phone: capsule is the default, bubble is the
  // ring with the time, card adds the two buttons.
  var overlayStyle = '';
  function styleButtonsHtml() {
    var opts = [['capsule', 'كبسولة'], ['bubble', 'بابل'], ['card', 'كارت']];
    var out = '', i;
    for (i = 0; i < opts.length; i++) {
      var on = overlayStyle === opts[i][0];
      out += '<button class="' + (on ? 'solid-button' : 'secondary-control') + '" type="button" data-ffstyle="' + opts[i][0] + '">' + (on ? '✓ ' : '') + opts[i][1] + '</button>';
    }
    return out;
  }
  function refreshStyleButtons() {
    try {
      var hosts = document.querySelectorAll('[data-ffstyles]');
      for (var i = 0; i < hosts.length; i++) hosts[i].innerHTML = styleButtonsHtml();
    } catch (e) {}
  }
  function setOverlayStyle(s) {
    var FT = overlayPlugin();
    if (!FT || !FT.setStyle) { overlayMsg = 'النسخة دي مش فيها اختيار الشكل'; refreshTests(); return; }
    overlayStyle = s;
    refreshStyleButtons();
    try {
      FT.setStyle({ style: s }).then(function () {
        overlayMsg = 'الشكل اتغير وحفظناه';
        refreshTests();
      }).catch(function (e) {
        overlayMsg = 'الشكل ماتغيرش: ' + String((e && e.message) || e);
        refreshTests();
      });
    } catch (e) {}
  }
  function mountOverlayCard(host, after) {
    if (!host || document.getElementById('ff-native-overlay-app')) return;
    var card = document.createElement('section');
    card.id = 'ff-native-overlay-app';
    card.className = 'panel settings-card';
    card.innerHTML = overlayCardHtml();
    card.addEventListener('click', function (ev) {
      var st = ev.target.closest && ev.target.closest('[data-ffstyle]');
      if (st) {
        ev.preventDefault(); ev.stopPropagation();
        setOverlayStyle(st.getAttribute('data-ffstyle'));
        return;
      }
      var b = ev.target.closest && ev.target.closest('[data-ffov]');
      if (!b) return;
      ev.preventDefault(); ev.stopPropagation();
      if (b.getAttribute('data-ffov') === 'start') overlayStart(); else overlayStop();
    }, true);
    if (after && after.parentElement === host) after.insertAdjacentElement('afterend', card);
    else host.appendChild(card);
  }

  function schedulePatch() {
    if (moTimer) return;
    moTimer = setTimeout(function () {
      moTimer = 0;
      try { var a = document.querySelectorAll('.push-ask'); for (var i = 0; i < a.length; i++) a[i].remove(); } catch (e) {}
      patchPushCard();
      patchTests();
    }, 150);
  }
  function watch() {
    try {
      if (mo || !document.body) return;
      mo = new MutationObserver(schedulePatch);
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    schedulePatch();
  }


  // ---- Welcome notification: only after an actual sign-in (fresh login or
  // logout then login). A restored session on app open stays silent, and so
  // does coming back from the background.
  var authSeen = false, authUid = '';
  function welcome() {
    try {
      LN.schedule({ notifications: [{
        id: 1310,
        title: 'أهلاً بعودتك في فوكس فلو 👋',
        body: 'يلا نكمّل اللي بدأناه.',
        schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true },
        channelId: 'ff-timer'
      }] }).catch(function () {});
    } catch (e) {}
  }
  function authReady() {
    var f = window.firebase;
    if (!f || typeof f.auth !== 'function') return false;
    try {
      var au = f.auth();
      if (!au || typeof au.onAuthStateChanged !== 'function') return false;
      au.onAuthStateChanged(function (u) {
        var uid = u ? (u.uid || u.email || '') : '';
        if (!authSeen) { authSeen = true; authUid = uid; return; }
        if (uid && uid !== authUid) welcome();
        authUid = uid;
      });
      return true;
    } catch (e) { return false; }
  }
  function watchAuth() {
    if (authReady()) return;
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (authReady() || tries > 40) clearInterval(t);
    }, 1000);
  }

  var startDone = false;
  function start() {
    if (startDone || !LN) return;
    startDone = true;
    try {
      // read the state, do not prompt: the first-run flow asks for location, then
      // notifications, then arms, and a dialog fired from here would jump the queue
      var p = LN.checkPermissions ? LN.checkPermissions() : null;
      if (p && p.then) p.then(function (r) { diag.perm = (r && r.display) || 'unknown'; try { localStorage.setItem('ff-native-diag', JSON.stringify(diag)); } catch (e) {} paint(); }).catch(function (e) { diag.perm = 'error'; paint(); });
      else if (p && p.catch) p.catch(function () {});
    } catch (e) {}
    try {
      if (LN.createChannel) {
        // res/raw holds adhan.mp3, fajr.mp3, notify.mp3 and salawat.mp3; the
        // plugin wants the bare resource name, not the file name.
        var mk = function (id, name, imp, snd) {
          var c = { id: id, name: name, importance: imp, visibility: 1, vibration: true };
          if (snd) { c.sound = snd; }
          return LN.createChannel(c).catch(function (e) { diag.lastError = 'channel ' + id + ': ' + String((e && e.message) || e); });
        };
        mk(CH.prayer, 'أوقات الصلاة', 5, 'adhan');
        mk(CH.fajr, 'أذان الفجر', 5, 'fajr');
        mk(CH.timer, 'انتهاء الجلسة', 4, 'notify');
        mk(CH.salawat, 'الصلاة على النبي', 4, 'salawat');
        if (LN.deleteChannel) {
          ['ff-prayer', 'ff-prayer-fajr', 'ff-timer'].forEach(function (old) {
            try { LN.deleteChannel({ id: old }).catch(function () {}); } catch (e) {}
          });
        }
      }
    } catch (e) {}
    try {
      if (LN.checkPermissions) LN.checkPermissions().then(function (r) { if (r && r.display && r.display !== 'prompt') diag.perm = r.display; paint(); }).catch(function () {});
    } catch (e) {}
    paint();
    watchAuth();
    prayerAlarmState();
    setTimeout(firstRunArm, 5000);
    startTimers();
  }
  var timersDone = false;
  function startTimers() {
    if (timersDone) return;
    timersDone = true;
    sync();
    loadFtStyle();
    try { watch(); } catch (e) {}
    setInterval(sync, 20000);
    setInterval(function () { try { if (anyPendingTest()) refreshTests(); } catch (e) {} }, 1000);
    setInterval(function () { try { if (LN && LN.checkPermissions) LN.checkPermissions().then(function (r) { if (r && r.display) diag.perm = r.display; paint(); schedulePatch(); }).catch(function () {}); } catch (e) {} }, 15000);
    setInterval(function () { try { prayerAlarmState(); } catch (e) {} }, 30000);
    setInterval(function () { try { firstRunArm(); } catch (e) {} }, 20000);
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') { sync(); schedulePatch(); } });
    // the page tells us the moment a picked sound changes, so the pending timer
    // notification moves onto the new channel without waiting for the next pass
    document.addEventListener('ff-sound-changed', function () { lastSig = ''; sync(); });
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
  }
  installHttp();
  installXhr();
  installConsole();
  window.__ffNativeSync = sync;
  window.__ffNativeDiag = function () { return diag; };
  var capTries = 0;
  // ---- The ambience card in the shade. Android shows a media card only for a
  // real MediaSession, and a page's own session inside a WebView reads "not
  // playing" with no name. So the page's mediaSession is replaced by a shim that
  // forwards its state to the native Ambience service, which owns the session and
  // sends the card's buttons back into the page.
  var ambLast = '', ambIdle = 0, ambStarted = false;
  function ambPlugin() {
    try { return pluginOf('Ambience'); } catch (e) { return null; }
  }
  function pushAmbience() {
    var AM = ambPlugin();
    if (!AM) return;
    var ms = null, st = 'none', md = null;
    try { ms = navigator.mediaSession; st = (ms && ms.playbackState) || 'none'; md = (ms && ms.metadata) || null; } catch (e) {}
    var title = (md && md.title) || 'FOCUS FLOW';
    var artist = (md && md.artist) || 'أمواج';
    var sig = st + '|' + title;
    if (sig === ambLast) return;
    ambLast = sig;
    try {
      clearTimeout(ambIdle);
      if (st === 'playing') {
        diag.amb = 'playing';
        ambStarted = true;
        if (AM.start) AM.start({ title: title, artist: artist, playing: true }).catch(function () {});
      } else if (st === 'paused') {
        // the page marks itself paused on every load, so a paused state before we
        // ever started is not a session: it must not put a card in the shade
        if (!ambStarted) {
          diag.amb = 'idle';
          return;
        }
        diag.amb = 'paused';
        if (AM.update) AM.update({ title: title, artist: artist, playing: false }).catch(function () {});
        // a paused card nobody comes back to should not sit there forever
        ambIdle = setTimeout(function () {
          try { ambLast = ''; ambStarted = false; diag.amb = 'idle'; if (AM.stop) AM.stop().catch(function () {}); } catch (e) {}
        }, 600000);
      } else {
        diag.amb = 'idle';
        if (ambStarted && AM.stop) AM.stop().catch(function () {});
        ambStarted = false;
      }
    } catch (e) {}
  }
  function installMediaSessionShim() {
    if (!CAP) return;
    try {
      if (!window.MediaMetadata) {
        window.MediaMetadata = function (o) {
          o = o || {};
          this.title = o.title || '';
          this.artist = o.artist || '';
          this.album = o.album || '';
        };
      }
    } catch (e) {}
    var fake = {
      __st: 'none',
      __md: null,
      __handlers: {},
      setActionHandler: function (a, f) { try { this.__handlers[a] = f; } catch (e) {} },
      setPositionState: function () {}
    };
    try {
      Object.defineProperty(fake, 'playbackState', {
        get: function () { return this.__st; },
        set: function (v) { this.__st = v; pushAmbience(); }
      });
      Object.defineProperty(fake, 'metadata', {
        get: function () { return this.__md; },
        set: function (v) { this.__md = v; pushAmbience(); }
      });
    } catch (e) {}
    try {
      Object.defineProperty(navigator, 'mediaSession', { configurable: true, get: function () { return fake; } });
    } catch (e) {
      try { navigator.mediaSession = fake; } catch (e2) {}
    }
    window.__ffAmbienceCmd = function (cmd) {
      try {
        var h = fake.__handlers || {};
        var fn = cmd === 'stop' ? (h.stop || h.pause || h.play) : (cmd === 'pause' ? (h.pause || h.play) : (h.play || h.pause));
        if (fn) fn({ action: cmd });
      } catch (e) {}
    };
  }

  function init() {
    var ok = grabCap();
    try { installMediaSessionShim(); } catch (e) {}
    try { installGeo(); } catch (e) {}
    try { installHttp(); installXhr(); installConsole(); } catch (e) {}
    try { probeOverlay(); checkExact(); } catch (e) {}
    banner();
    try { start(); } catch (e) { errors.push('start: ' + String(e && e.message ? e.message : e)); refreshBanner(); }
    try { startTimers(); } catch (e) { errors.push('timers: ' + String(e && e.message ? e.message : e)); refreshBanner(); }
    if (!ok || !LN) {
      var t = setInterval(function () {
        capTries++;
        grabCap();
        try { installGeo(); } catch (e) {}
        try { installHttp(); installXhr(); } catch (e) {}
        try { probeOverlay(); checkExact(); } catch (e) {}
        refreshBanner();
        if (LN) { try { start(); } catch (e) { errors.push('start2: ' + String(e && e.message ? e.message : e)); } clearInterval(t); }
        else if (capTries > 20) clearInterval(t);
      }, 500);
    }
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') setTimeout(init, 1200);
  else document.addEventListener('DOMContentLoaded', function () { setTimeout(init, 1200); });
  // the settings DOM is built by app.js, so keep trying to mount the cards
  var mountTries = 0;
  var mountTimer = setInterval(function () {
    mountTries++;
    try { schedulePatch(); banner(); probeOverlay(); checkExact(); } catch (e) {}
    if (mountTries > 90) clearInterval(mountTimer);
  }, 1000);
})();
