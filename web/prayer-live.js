/* FOCUS FLOW - live prayer rows and location.
   Runs after app.js. It only adds to the page: a live counter under every
   prayer row (الشروق included), a الشروق row if the build leaves it out, the
   real place name instead of "استخدام موقعي", and a fresh position when the
   app opens. Nothing here writes to the app's own state. */
(function () {
  if (window.__ffPrayerLive) return;
  window.__ffPrayerLive = 1;

  var STORAGE = 'focus-flow-data-v1';
  var PLACE_KEY = 'ff-prayer-place-v1';
  var KEYS = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  var AR = { Fajr: 'الفجر', Sunrise: 'الشروق', Dhuhr: 'الظهر', Asr: 'العصر', Maghrib: 'المغرب', Isha: 'العشاء' };
  var EN = { Fajr: 'Fajr', Sunrise: 'Sunrise', Dhuhr: 'Dhuhr', Asr: 'Asr', Maghrib: 'Maghrib', Isha: 'Isha' };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hms(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60);
  }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function isArabic() { return String(document.documentElement.lang || '').indexOf('ar') === 0; }
  function readState() {
    try { return JSON.parse(localStorage.getItem(STORAGE) || '{}') || {}; } catch (e) { return {}; }
  }
  function clock12(value) {
    var m = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return '';
    var h = Number(m[1]), ar = isArabic();
    return ((h % 12) || 12) + ':' + m[2] + ' ' + (ar ? (h < 12 ? 'صباحًا' : 'مساءً') : (h < 12 ? 'AM' : 'PM'));
  }

  // ---- the times the app is showing right now
  function rowsData() {
    var pd = readState().prayerData;
    if (!pd || !pd.timings) return null;
    var now = new Date();
    if (pd.date && pd.date !== dayKey(now)) return null;
    var list = [];
    for (var i = 0; i < KEYS.length; i++) {
      var m = String(pd.timings[KEYS[i]] || '').match(/^(\d{1,2}):(\d{2})$/);
      if (!m) { list.push(null); continue; }
      var at = new Date(now);
      at.setHours(Number(m[1]), Number(m[2]), 0, 0);
      list.push(at);
    }
    return { now: now, list: list, ar: isArabic() };
  }

  function rowText(key, data) {
    if (!data) return '';
    var idx = KEYS.indexOf(key);
    if (idx < 0 || !data.list[idx]) return '';
    var now = data.now, at = data.list[idx], next = null, j;
    for (j = idx + 1; j < data.list.length; j++) { if (data.list[j]) { next = data.list[j]; break; } }
    if (!next) {
      for (j = 0; j < data.list.length; j++) {
        if (data.list[j]) { next = new Date(data.list[j]); next.setDate(next.getDate() + 1); break; }
      }
    }
    var sunrise = key === 'Sunrise';
    var name = data.ar ? AR[key] : EN[key];
    if (now < at) {
      return (sunrise ? (data.ar ? 'متبقي للشروق ' : 'Time left for sunrise ') : (data.ar ? 'متبقي للصلاة ' + name + ' ' : 'Time left for ' + name + ' ')) + hms(at - now);
    }
    if (next && now < next) {
      return (sunrise ? (data.ar ? 'مضى على الشروق ' : 'Since sunrise ') : (data.ar ? 'مضى على الصلاة ' + name + ' ' : 'Since ' + name + ' ')) + hms(now - at);
    }
    var tomorrow = new Date(at);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return (sunrise ? (data.ar ? 'متبقي للشروق ' : 'Time left for sunrise ') : (data.ar ? 'متبقي للصلاة ' + name + ' ' : 'Time left for ' + name + ' ')) + hms(tomorrow - now);
  }

  // ---- draw the counters, and الشروق if the build skipped it
  function decorate() {
    var panel = document.querySelector('.prayer-panel');
    if (!panel) return;
    var rows = Array.prototype.slice.call(panel.querySelectorAll('.prayer-time-row'));
    if (!rows.length) return;
    var data = rowsData();
    var mapping;
    if (rows.length >= 6) mapping = KEYS.slice(0, rows.length);
    else if (rows.length === 5) mapping = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
    else mapping = KEYS.slice(0, rows.length);

    if (rows.length === 5 && data && data.list[1]) {
      var clone = rows[0].cloneNode(true);
      clone.classList.remove('upcoming');
      var label = clone.querySelector('span');
      if (label) label.textContent = data.ar ? AR.Sunrise : EN.Sunrise;
      var time = clone.querySelector('time');
      if (time) time.textContent = clock12(readState().prayerData.timings.Sunrise) || '—';
      var old = clone.querySelector('[data-ff-count]');
      if (old) old.parentNode.removeChild(old);
      rows[0].parentNode.insertBefore(clone, rows[0].nextSibling);
      rows.splice(1, 0, clone);
      mapping = KEYS.slice(0, 6);
    }

    for (var i = 0; i < rows.length; i++) {
      var key = mapping[i];
      if (!key) continue;
      var tag = rows[i].querySelector('[data-ff-count]');
      if (!tag) {
        tag = document.createElement('small');
        tag.setAttribute('data-ff-count', '1');
        rows[i].appendChild(tag);
      }
      tag.setAttribute('data-ff-key', key);
      var text = rowText(key, data);
      if (text && tag.textContent !== text) tag.textContent = text;
    }
  }

  function tick() {
    var data = rowsData();
    var tags = document.querySelectorAll('[data-ff-count]');
    for (var i = 0; i < tags.length; i++) {
      var text = rowText(tags[i].getAttribute('data-ff-key'), data);
      if (text && tags[i].textContent !== text) tags[i].textContent = text;
    }
  }

  // ---- the place behind "استخدام موقعي"
  function cachedPlace(lat, lon) {
    try {
      var all = JSON.parse(localStorage.getItem(PLACE_KEY) || '{}') || {};
      return all[lat.toFixed(2) + ',' + lon.toFixed(2)] || '';
    } catch (e) { return ''; }
  }
  function savePlace(lat, lon, name) {
    try {
      var all = JSON.parse(localStorage.getItem(PLACE_KEY) || '{}') || {};
      all[lat.toFixed(2) + ',' + lon.toFixed(2)] = name;
      localStorage.setItem(PLACE_KEY, JSON.stringify(all));
    } catch (e) {}
  }
  function showPlace() {
    var panel = document.querySelector('.prayer-panel');
    if (!panel) return;
    var line = panel.querySelector('.section-title-row p');
    if (!line) return;
    var loc = (readState().settings || {}).prayerLocation || {};
    var lat = Number(loc.latitude), lon = Number(loc.longitude);
    if (loc.type !== 'coords' || !isFinite(lat) || !isFinite(lon)) return;
    var ar = isArabic();
    var write = function (name) {
      var where = name || (lat.toFixed(2) + ', ' + lon.toFixed(2));
      line.textContent = (ar ? 'المواقيت حسب: ' : 'Times for: ') + where;
    };
    var name = cachedPlace(lat, lon);
    if (name) { write(name); return; }
    write('');
    try {
      fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' + lat + '&longitude=' + lon + '&localityLanguage=' + (ar ? 'ar' : 'en'), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (p) {
          if (!p) return;
          var city = String(p.city || p.locality || p.principalSubdivision || '').trim();
          if (!city) return;
          savePlace(lat, lon, city);
          write(city);
        })
        .catch(function () {});
    } catch (e) {}
  }

  // ---- ask for a fresh position when the app opens or comes back
  var lastNudge = 0;
  function nudge(force) {
    if (!force && Date.now() - lastNudge < 30 * 60 * 1000) return;
    var settings = readState().settings || {};
    if (!settings.autoPrayerLocation) return;
    var loc = settings.prayerLocation || {};
    var hasCoords = loc.type === 'coords' && isFinite(Number(loc.latitude)) && isFinite(Number(loc.longitude));
    if (hasCoords && Date.now() - Number(loc.at || 0) < 6 * 3600 * 1000) return;
    var go = function () {
      lastNudge = Date.now();
      var button = document.querySelector('[data-action="use-location"]');
      if (button) { try { button.click(); } catch (e) {} }
    };
    try {
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'geolocation' }).then(function (p) {
          if (p && p.state === 'denied') return;
          go();
        }).catch(go);
        return;
      }
    } catch (e) {}
    go();
  }

  // ---- ask aladhan for the phone's own wall clock
  try {
    var originalFetch = window.fetch;
    if (typeof originalFetch === 'function') {
      window.fetch = function (input, init) {
        try {
          var url = typeof input === 'string' ? input : (input && input.url) || '';
          if (url.indexOf('api.aladhan.com') >= 0 && url.indexOf('timezonestring=') < 0) {
            var zone = '';
            try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
            if (zone) {
              var target = new URL(url, location.href);
              target.searchParams.set('timezonestring', zone);
              if (typeof input === 'string') return originalFetch.call(this, target.toString(), init);
              return originalFetch.call(this, target.toString(), init);
            }
          }
        } catch (e) {}
        return originalFetch.apply(this, arguments);
      };
    }
  } catch (e) {}

  var style = document.createElement('style');
  style.textContent = '.ff-prayer-count{display:block;color:var(--gold,#dfb85b);font-size:8.5px;line-height:1.45;letter-spacing:.2px;font-variant-numeric:tabular-nums;white-space:nowrap}@media (max-width:620px){.ff-prayer-count{margin-inline-start:auto;font-size:8px;text-align:end}}';
  (document.head || document.documentElement).appendChild(style);

  function start() {
    decorate();
    showPlace();
    nudge(true);
    setInterval(tick, 1000);
    setInterval(function () { decorate(); showPlace(); }, 5000);
    try {
      var target = document.getElementById('app') || document.body;
      var pending = null;
      new MutationObserver(function () {
        if (pending) return;
        pending = setTimeout(function () { pending = null; decorate(); showPlace(); }, 180);
      }).observe(target, { childList: true, subtree: true });
    } catch (e) {}
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      decorate();
      showPlace();
      nudge(false);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 300);
})();
