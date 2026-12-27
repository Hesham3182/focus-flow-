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

  // ---- notifications on this phone: what is missing, and the one tap that fixes it
  function pa(method, opts) {
    try {
      if (window.Capacitor && typeof window.Capacitor.nativePromise === 'function') {
        return window.Capacitor.nativePromise('PrayerAlarms', method, opts || {});
      }
    } catch (e) {}
    return Promise.reject(new Error('no native bridge'));
  }
  function arText(ms) {
    if (!ms) return 'لسه';
    var mins = Math.round((Date.now() - ms) / 60000);
    if (mins < 60) return 'قبل ' + mins + ' دقيقة';
    var hours = Math.round(mins / 60);
    if (hours < 24) return 'قبل ' + hours + ' ساعة';
    return 'قبل ' + Math.round(hours / 24) + ' يوم';
  }
  function clockText(ms) {
    if (!ms) return '؟';
    var d = new Date(ms);
    var h = d.getHours(), m = d.getMinutes();
    return ((h % 12) || 12) + ':' + pad(m) + ' ' + (h < 12 ? 'صباحًا' : 'مساءً');
  }
  var notifState = null;
  function notifLine(info) {
    if (!info) return 'بقرأ حالة المنبهات من أندرويد…';
    return 'منبهات جاهزة: ' + info.armed + ' · الجاي ' + clockText(info.next) +
      ' · آخر تثبيت ' + arText(info.lastArmed) +
      ' · البطارية: ' + (info.battery ? 'مفتوحة' : 'مقيّدة') +
      ' · منبهات دقيقة: ' + (info.exact ? 'مسموحة' : 'مقفولة');
  }
  function notifCard() {
    // the notification card only makes sense where the native bridge exists
    if (!(window.Capacitor && typeof window.Capacitor.nativePromise === 'function')) return;
    var panel = document.querySelector('.prayer-panel');
    if (!panel) return;
    var card = panel.querySelector('[data-ff-notif]');
    if (!card) {
      card = document.createElement('div');
      card.setAttribute('data-ff-notif', '1');
      card.style.cssText = 'margin-top:12px;border:1px solid rgba(255,255,255,.12);border-radius:13px;padding:10px 12px;display:grid;gap:8px;background:rgba(255,255,255,.02)';
      card.innerHTML = '<span style="font-size:10px;color:var(--muted);line-height:1.7" data-ff-notif-line></span>' +
        '<button type="button" class="solid-button" style="font-size:10px;min-height:34px" data-ff-notif-fix>خلّي إشعارات الأذان تظبط</button>';
      var list = panel.querySelector('.prayer-list');
      if (list && list.parentNode) list.parentNode.insertBefore(card, list.nextSibling);
      else panel.appendChild(card);
      var btn = card.querySelector('[data-ff-notif-fix]');
      if (btn) btn.addEventListener('click', function () { void fixFlow(btn); });
    }
    var line = card.querySelector('[data-ff-notif-line]');
    if (line) line.textContent = notifLine(notifState);
  }
  function refreshNotif() {
    if (!(window.Capacitor && typeof window.Capacitor.nativePromise === 'function')) return;
    pa('deviceInfo', {}).then(function (info) {
      if (!info) return;
      notifState = {
        armed: info.armed || 0,
        stored: info.stored || 0,
        exact: !!info.exact,
        battery: !!info.battery,
        lastArmed: Number(info.lastArmed) || 0,
        next: 0,
        maker: String(info.manufacturer || '')
      };
      pa('alarmState', {}).then(function (a) {
        if (a && notifState) { notifState.next = Number(a.next) || 0; notifState.armed = Number(a.armed) || notifState.armed; notifCard(); }
      }).catch(function () { notifCard(); });
      notifCard();
    }).catch(function () {});
  }

  // ---- v139: arm the adhan alarms in Android from the times the app is showing.
  // Before this the page never called schedule() at all, so the only alarms in
  // Android were leftovers from an older build: stale times, nothing armed, and the
  // adhan rang whenever the leftovers happened to line up.
  var ADHAN_KEYS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];
  var lastArmAt = 0;
  function approachFor(key) {
    try {
      var ap = (readState().settings || {}).prayerApproach || {};
      if (ap && ap[key] !== undefined && ap[key] !== null) return Number(ap[key]) || 0;
    } catch (e) {}
    return 15;
  }
  function buildAlarms() {
    var pd = readState().prayerData;
    if (!pd || !pd.timings) return [];
    // v149: the stored date can be missing or stale; the times are still usable for
    // today, and refusing to build anything is what left Android with nothing armed.
    var base = pd.date ? new Date(String(pd.date) + 'T00:00:00') : new Date();
    if (isNaN(base.getTime())) base = new Date();
    base.setHours(0, 0, 0, 0);
    var pick = function (key) {
      var t = pd.timings[key];
      if (t) return t;
      for (var k in pd.timings) { if (String(k).toLowerCase() === key.toLowerCase()) return pd.timings[k]; }
      return '';
    };
    var out = [], id = 2000;
    for (var i = 0; i < ADHAN_KEYS.length; i++) {
      var key = ADHAN_KEYS[i];
      var m = String(pick(key) || '').match(/^(\d{1,2}):(\d{2})$/);
      if (!m) continue;
      var at = new Date(base.getTime());
      at.setHours(Number(m[1]), Number(m[2]), 0, 0);
      var lead = approachFor(key);
      var pname = isArabic() ? AR[key] : EN[key];
      if (lead > 0) out.push({ id: id++, at: at.getTime() - lead * 60000, kind: 'approach', prayer: pname });
      out.push({ id: id++, at: at.getTime(), kind: 'adhan', prayer: pname });
    }
    return out;
  }
  function armAlarms(force) {
    if (!(window.Capacitor && typeof window.Capacitor.nativePromise === 'function')) return;
    var now = Date.now();
    if (!force && now - lastArmAt < 5 * 60000) return;
    var all = buildAlarms();
    if (!all.length) return;
    var future = [];
    for (var i = 0; i < all.length; i++) if (all[i].at > now + 5000) future.push(all[i]);
    if (!future.length) return;
    lastArmAt = now;
    window.__ffArm = { at: now, built: all.length, future: future.length, sent: 0, armed: -1, err: '' };
    pa('schedule', { alarms: future }).then(function (r) {
      window.__ffArm.sent = (r && Number(r.scheduled)) || future.length;
      window.__ffArm.armed = (r && Number(r.armed)) || 0;
      if (r && Number(r.armed) === 0) {
        return pa('rearmNow', {}).then(function (r2) {
          if (r2 && Number(r2.armed) >= 0) window.__ffArm.armed = Number(r2.armed);
          return r2;
        });
      }
      return r;
    }).then(function () {
      refreshNotif();
    }).catch(function (e) {
      window.__ffArm.err = String((e && e.message) || e).slice(0, 120);
      try { console.warn('[adhan] schedule failed: ' + window.__ffArm.err); } catch (x) {}
    });
  }
  function say(message) {
    var el = document.getElementById('ff-say');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ff-say';
      el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#1b241f;color:#e5ebe3;border:1px solid rgba(223,184,91,.5);border-radius:12px;padding:10px 14px;font-size:11px;z-index:9999;max-width:88vw;text-align:center;line-height:1.6';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.style.display = 'block';
    clearTimeout(say.timer);
    say.timer = setTimeout(function () { el.style.display = 'none'; }, 6000);
  }
  function fixFlow(btn) {
    if (btn) { btn.disabled = true; }
    var done = function () { if (btn) { btn.disabled = false; } refreshNotif(); };
    pa('deviceInfo', {}).then(function (info) {
      if (!info.exact) {
        return pa('requestExact', {}).then(function () {
          say('دوس "السماح" في الرسالة اللي فتحت، عشان المنبهات تشتغل في معادها بالظبط');
        });
      }
      if (!info.battery) {
        return pa('requestBatteryExemption', {}).then(function () {
          say('دوس "السماح" عشان أندرويد يبطل يقيّد التطبيق ويوقف الأذان');
        });
      }
      return pa('rearmNow', {}).then(function () {
        return pa('openOemSettings', {}).then(function (r) {
          var maker = String((r && r.manufacturer) || info.manufacturer || '').toLowerCase();
          if (maker.indexOf('xiaomi') >= 0 || maker.indexOf('redmi') >= 0 || maker.indexOf('poco') >= 0) {
            say('فعّل "بدء تلقائي" لفوكس فلو، وخلّي توفير البطارية على "بلا قيود"');
          } else if (maker.indexOf('huawei') >= 0 || maker.indexOf('honor') >= 0) {
            say('اختار "إدارة يدوية" وفعّل "تشغيل تلقائي" و"تشغيل في الخلفية"');
          } else if (maker.indexOf('oppo') >= 0 || maker.indexOf('realme') >= 0 || maker.indexOf('oneplus') >= 0) {
            say('فعّل "البدء التلقائي" وخلّي التطبيق مسموح في الخلفية');
          } else if (maker.indexOf('infinix') >= 0 || maker.indexOf('tecno') >= 0 || maker.indexOf('itel') >= 0) {
            say('فعّل "البدء التلقائي" لفوكس فلو من شاشة الهاتف');
          } else {
            say('خلّي البطارية "غير مقيّدة" للتطبيق، وده اللي بيخلي الأذان يوصل في معاده');
          }
        });
      });
    }).then(done).catch(function (e) {
      say('مش عارف أفتح الإعداد من هنا: ' + String((e && e.message) || e).slice(0, 60));
      done();
    });
  }

  // ---- ask aladhan for the phone's own wall clock
  try {
    var originalFetch = window.fetch;
    if (typeof originalFetch === 'function') {
      window.fetch = function (input, init) {
        try {
          // v145: keep the real answer Google gave, so a refusal can be read instead
          // of guessed at. Nothing here changes the request.
          try {
            var aiUrl = typeof input === 'string' ? input : (input && input.url) || '';
            if (/generativelanguage|firebasevertexai|aiplatform/.test(aiUrl)) {
              var pr = originalFetch.apply(window, arguments);
              try {
                var model = '';
                var mm = String(aiUrl).match(/models\/([^:?\/]+)/);
                if (mm) model = mm[1];
                pr.then(function (res) {
                  var rec = { at: Date.now(), status: res ? res.status : 0, model: model, url: String(aiUrl).slice(0, 200), body: '' };
                  var keep = function () {
                    try {
                      var log = JSON.parse(localStorage.getItem('ff.aiLog') || '[]');
                      if (!Array.isArray(log)) log = [];
                      log.unshift(rec);
                      localStorage.setItem('ff.aiLog', JSON.stringify(log.slice(0, 8)));
                      if (rec.status !== 200) localStorage.setItem('ff.aiLastError', JSON.stringify(rec));
                    } catch (e) {}
                    try { console.warn('[IMO] ' + rec.status + ' ' + rec.model + ' ' + rec.url + (rec.body ? ' :: ' + rec.body : '')); } catch (e) {}
                  };
                  try {
                    if (res && res.ok === false) {
                      res.clone().text().then(function (txt) { rec.body = String(txt || '').slice(0, 200); keep(); }).catch(keep);
                    } else { keep(); }
                  } catch (e) { keep(); }
                }).catch(function () {});
              } catch (e) {}
              return pr;
            }
          } catch (e) {}
          // Emo answers who made the app, and points at his pages when asked,
          // as plain facts: no company, no team, nothing about the model.
          var body = init && init.body;
          var url0 = typeof input === 'string' ? input : (input && input.url) || '';
          if (typeof body === 'string' && url0.indexOf('generativelanguage') >= 0 && body.indexOf('\u0627\u0646\u062a \u0625\u064a\u0645\u0648') >= 0) {
            var extra = '';
            if (body.indexOf('\u0647\u0634\u0627\u0645 \u0645\u062d\u0645\u062f') < 0) {
              extra += ' \u0627\u0644\u062a\u0637\u0628\u064a\u0642 \u062f\u0647 \u0639\u0645\u0644\u0647 \u0647\u0634\u0627\u0645 \u0645\u062d\u0645\u062f. \u0644\u0648 \u062d\u062f \u0633\u0623\u0644 \u0645\u064a\u0646 \u0639\u0645\u0644 \u0627\u0644\u062a\u0637\u0628\u064a\u0642 \u0623\u0648 \u0645\u064a\u0646 \u0639\u0645\u0644\u0643\u060c \u0642\u0648\u0644 \u0625\u0646 \u0627\u0644\u0644\u064a \u0639\u0645\u0644\u0647 \u0647\u0634\u0627\u0645 \u0645\u062d\u0645\u062f\u060c \u0628\u0647\u062f\u0648\u0621 \u0648\u0645\u0646 \u063a\u064a\u0631 \u0645\u0628\u0627\u0644\u063a\u0629\u060c \u0648\u0645\u0646 \u063a\u064a\u0631 \u0645\u0627 \u062a\u062e\u062a\u0631\u0639 \u062a\u0641\u0627\u0635\u064a\u0644: \u0645\u0641\u064a\u0634 \u0634\u0631\u0643\u0629 \u0648\u0644\u0627 \u0641\u0631\u064a\u0642\u060c \u0648\u0645\u062a\u0642\u0648\u0644\u0634 \u0623\u064a \u062d\u0627\u062c\u0629 \u0639\u0646 \u0627\u0644\u0645\u0648\u062f\u064a\u0644 \u0627\u0644\u0644\u064a \u0634\u063a\u0627\u0644 \u0648\u0631\u0627 \u0625\u064a\u0645\u0648.';
            }
            if (SOCIALS.length && body.indexOf(SOCIALS[0].url) < 0) {
              extra += ' \u0644\u0648 \u062d\u062f \u0633\u0623\u0644 \u0639\u0646 \u0635\u0641\u062d\u0627\u062a \u0647\u0634\u0627\u0645 \u0639\u0644\u0649 \u0627\u0644\u0633\u0648\u0634\u064a\u0627\u0644 \u0645\u064a\u062f\u064a\u0627\u060c \u0627\u0628\u0639\u062a\u0647\u0627\u0644\u0647 \u0628\u0647\u062f\u0648\u0621: ' + socialLine(isArabic()) + '. \u0645\u062a\u0636\u064a\u0641\u0634 \u0635\u0641\u062d\u0627\u062a \u062a\u0627\u0646\u064a\u0629 \u0648\u0645\u062a\u062e\u062a\u0631\u0639\u0634 \u0644\u064a\u0646\u0643\u0627\u062a.';
            }
            if (extra) {
              init.body = body.replace(
                '\u0645\u0645\u0646\u0648\u0639 \u062a\u0637\u0644\u0628 \u0623\u0648 \u062a\u0643\u0631\u0631 \u0623\u064a \u0628\u064a\u0627\u0646\u0627\u062a \u0634\u062e\u0635\u064a\u0629 \u0639\u0646 \u0627\u0644\u0637\u0627\u0644\u0628.',
                '\u0645\u0645\u0646\u0648\u0639 \u062a\u0637\u0644\u0628 \u0623\u0648 \u062a\u0643\u0631\u0631 \u0623\u064a \u0628\u064a\u0627\u0646\u0627\u062a \u0634\u062e\u0635\u064a\u0629 \u0639\u0646 \u0627\u0644\u0637\u0627\u0644\u0628.' + extra
              );
            }
          }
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

  // ---- one-time notice after the origin change: the WebView's own storage starts
  // empty at the new address, so say it before he thinks his data is gone.
  function originNotice() {
    var FLAG = 'ff-origin-notice-v1';
    try { if (localStorage.getItem(FLAG)) return; } catch (e) { return; }
    if (!(window.Capacitor && typeof window.Capacitor.nativePromise === 'function')) return;
    try { localStorage.setItem(FLAG, '1'); } catch (e) {}
    var bar = document.createElement('div');
    bar.setAttribute('data-ff-origin-notice', '1');
    bar.style.cssText = 'position:fixed;left:10px;right:10px;bottom:14px;z-index:9998;background:#1b241f;color:#e5ebe3;border:1px solid rgba(223,184,91,.55);border-radius:14px;padding:12px 14px;font-size:11px;line-height:1.8;text-align:center';
    bar.innerHTML = '<div>لو كنت مسجّل قبل كده، سجّل دخول بنفس الإيميل وهترجع كل بياناتك زي ما هي.</div>' +
      '<button type="button" style="margin-top:8px;background:transparent;border:1px solid rgba(255,255,255,.25);color:#e5ebe3;border-radius:10px;padding:6px 14px;font-size:11px">تمام</button>';
    var btn = bar.querySelector('button');
    if (btn) btn.addEventListener('click', function () { bar.remove(); });
    document.body.appendChild(bar);
    setTimeout(function () { try { bar.remove(); } catch (e) {} }, 20000);
  }

  // ---- sharing: the app link and the site link, from the app and from the site.
  // A fixed release tag keeps one download link valid across every build.
  var APK_LINK = 'https://github.com/Hesham3182/focus-flow-/releases/download/apk-latest/focus-flow.apk';
  var SITE_LINK = 'https://hesham3182.github.io/focus-flow-/';
  // his pages, in one place: add a line here and the block and Emo both follow.
  var SOCIALS = [
    { key: 'tiktok', label: 'تيك توك', labelEn: 'TikTok', url: 'https://www.tiktok.com/@0hesham_mohamed', main: true },
    { key: 'youtube', label: 'يوتيوب', labelEn: 'YouTube', url: 'https://www.youtube.com/@Hesham_Mohamed-0', main: true }
  ];
  function shareLink(kind, e) {
    if (e) { try { e.preventDefault(); e.stopPropagation(); } catch (err) {} }
    var ar = isArabic(), site = kind === 'site';
    var url = site ? SITE_LINK : APK_LINK;
    var text = site
      ? (ar ? 'FOCUS FLOW، التطبيق على الويب:' : 'FOCUS FLOW on the web:')
      : (ar ? 'FOCUS FLOW، نزّل التطبيق من هنا:' : 'FOCUS FLOW, download the app here:');
    try {
      if (navigator.share) {
        navigator.share({ title: 'FOCUS FLOW', text: text, url: url }).catch(function () {});
        return;
      }
    } catch (err) {}
    try {
      navigator.clipboard.writeText(url);
      say(ar ? 'اتنسخ اللينك، ابعته لأي حد' : 'Link copied');
    } catch (err) {
      say(url);
    }
  }
  function socialLine(ar) {
    var parts = [];
    for (var i = 0; i < SOCIALS.length; i++) {
      parts.push((ar ? SOCIALS[i].label : SOCIALS[i].labelEn) + ': ' + SOCIALS[i].url);
    }
    return parts.join(' · ');
  }
  function followBlock() {
    var share = document.querySelector('.share-card');
    if (!share || !share.parentNode) return;
    var card = share.parentNode.querySelector('[data-ff-follow]');
    if (!card) {
      if (!SOCIALS.length) return;
      var ar = isArabic();
      card = document.createElement('section');
      card.className = 'panel settings-card';
      card.setAttribute('data-ff-follow', '1');
      var rows = '';
      for (var i = 0; i < SOCIALS.length; i++) {
        rows += '<a class="' + (SOCIALS[i].main ? 'solid-button' : 'secondary-control') +
          '" style="text-decoration:none;display:block;text-align:center;min-height:38px;line-height:38px" target="_blank" rel="noopener" href="' +
          SOCIALS[i].url + '">' + (ar ? SOCIALS[i].label : SOCIALS[i].labelEn) + '</a>';
      }
      card.innerHTML = '<div class="settings-heading"><span>' + (ar ? 'تابعنا' : 'Follow us') + '</span></div>' +
        '<div data-ff-follow-list style="display:grid;gap:8px;margin-top:8px">' + rows + '</div>';
      share.parentNode.insertBefore(card, share.nextSibling);
    }
  }
  function sharePanel() {
    var card = document.querySelector('.share-card');
    if (!card) return;
    var native = !!(window.Capacitor && typeof window.Capacitor.nativePromise === 'function');
    var original = card.querySelector('[data-action="share-app"]');
    if (original) original.style.display = 'none';
    if (card.querySelector('[data-ff-share]')) return;
    var ar = isArabic();
    var wrap = document.createElement('div');
    wrap.setAttribute('data-ff-share', '1');
    wrap.style.cssText = 'display:grid;gap:8px;margin-top:10px';
    wrap.innerHTML =
      '<button type="button" class="solid-button" data-ff-share-app>' + (ar ? 'شارك التطبيق' : 'Share the app') + '</button>' +
      '<button type="button" class="solid-button" data-ff-share-site>' + (ar ? 'شارك الموقع' : 'Share the site') + '</button>' +
      (native ? '' : '<a class="solid-button" style="text-decoration:none" href="' + APK_LINK + '">' + (ar ? 'نزّل التطبيق من هنا' : 'Download the app') + '</a>');
    card.appendChild(wrap);
    var a = wrap.querySelector('[data-ff-share-app]');
    var b = wrap.querySelector('[data-ff-share-site]');
    if (a) a.addEventListener('click', function (ev) { shareLink('app', ev); });
    if (b) b.addEventListener('click', function (ev) { shareLink('site', ev); });
  }

  // --- the bell opens the notifications page: every sound and alert lives there ---
  // The sound and alerts cards are physically moved out of Settings into this page,
  // so there is one home for them and no second copy in Settings. Nothing is rebuilt
  // by hand: the app's own cards keep their own handlers.
  var ffHolder = null;
  var ffPageEl = null;
  var ffAdminState = null;
  var ffHarvestView = '';
  var ffNotifSel = ['[data-fx-card="settings:sound"]', '[data-fx-card="settings:alerts"]', '.push-card'];
  // anything that tests or diagnoses a sound or a notification belongs to the admin
  // area only, so a normal user's notifications page holds settings and nothing else
  var ffTestSel = ['[data-action="push-test"]', '[data-action="prayer-approach-test"]', '[data-action="nf-sound-test"]'];
  function ffApplyTests() {
    var group = document.querySelector('[data-ff-admin-tests]');
    var isAdmin = ffAdminState === true;
    var found = [];
    for (var i = 0; i < ffTestSel.length; i++) {
      var n = ffHolder ? ffHolder.querySelector(ffTestSel[i]) : null;
      if (n) found.push(n);
    }
    if (!found.length) return;
    if (isAdmin && group) {
      while (group.firstChild) group.removeChild(group.firstChild);
      for (var k = 0; k < found.length; k++) { found[k].style.display = ''; group.appendChild(found[k]); }
    } else {
      for (var m = 0; m < found.length; m++) { found[m].style.display = 'none'; }
    }
  }
  function ffEnsureHolder() {
    if (ffHolder && document.body.contains(ffHolder)) return ffHolder;
    ffHolder = document.querySelector('[data-ff-notif-holder]');
    if (!ffHolder) {
      ffHolder = document.createElement('div');
      ffHolder.setAttribute('data-ff-notif-holder', '1');
      ffHolder.style.cssText = 'display:none;gap:12px;grid-auto-rows:min-content';
      ffAppRoot().appendChild(ffHolder);
    }
    return ffHolder;
  }
  function ffSyncNotifCards() {
    var scope = document.querySelector('.settings-layout');
    if (!scope) return;
    var holder = ffEnsureHolder();
    for (var i = 0; i < ffNotifSel.length; i++) {
      var fresh = scope.querySelector(ffNotifSel[i]);
      if (!fresh) continue;
      var old = holder.querySelector(ffNotifSel[i]);
      if (old && old !== fresh && old.parentNode) {
        old.parentNode.insertBefore(fresh, old);
        old.parentNode.removeChild(old);
      } else if (!old) {
        holder.appendChild(fresh);
      }
    }
    ffApplyTests();
  }
  function ffAppRoot() { return document.getElementById('app') || document.body; }
  function ffCurrentView() {
    var b = document.querySelector('.nav-button.active');
    return b ? (b.getAttribute('data-view') || '') : '';
  }
  function ffGoView(view) {
    if (!view) return;
    var b = document.querySelector('[data-action="view"][data-view="' + view + '"]');
    if (b) { try { b.click(); } catch (e) {} }
  }
  function ffIsAdmin() {
    if (ffAdminState !== null) return ffAdminState;
    ffAdminState = false;
    try {
      if (document.querySelector('[data-admin-panel]')) { ffAdminState = true; return true; }
      var logo = document.querySelector('.brand-logo');
      if (logo) {
        logo.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
        if (document.querySelector('[data-admin-panel]')) {
          ffAdminState = true;
          var back = document.querySelector('.adm-back');
          if (back) { try { back.click(); } catch (e) {} }
        }
      }
    } catch (e) {}
    return ffAdminState;
  }
  function ffOpenAdminNotif() {
    ffCloseNotifPage();
    setTimeout(function () {
      var logo = document.querySelector('.brand-logo');
      if (logo) logo.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
      setTimeout(function () {
        var tab = document.querySelector('[data-fx="admin-tab"][data-tab="notifications"]');
        if (tab) { try { tab.click(); } catch (e) {} }
      }, 600);
    }, 700);
  }
  function ffAdminBlock(ar) {
    var wrap = document.createElement('div');
    wrap.setAttribute('data-ff-admin-block', '1');
    wrap.style.cssText = 'display:grid;gap:8px;padding:12px;border:1px solid var(--line,#242b38);border-radius:14px;background:rgba(255,255,255,.02)';
    var note = document.createElement('div');
    note.style.cssText = 'font-size:10.5px;color:var(--muted,#8b94a6)';
    note.textContent = ar ? 'للأدمن فقط: التجربة والتشخيص' : 'Admin only: tests and diagnostics';
    var tests = document.createElement('div');
    tests.setAttribute('data-ff-admin-tests', '1');
    tests.style.cssText = 'display:grid;gap:8px';
    wrap.appendChild(note);
    wrap.appendChild(tests);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'secondary-control';
    btn.style.cssText = 'min-height:40px;border-radius:12px;font-weight:700';
    btn.textContent = ar ? 'إشعارات الأدمن (إرسال للمستخدمين)' : 'Admin notifications (send to users)';
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); ffOpenAdminNotif(); });
    wrap.appendChild(btn);
    return wrap;
  }
  function ffCloseNotifPage() {
    if (ffPageEl && ffPageEl.parentNode) ffPageEl.parentNode.removeChild(ffPageEl);
    ffPageEl = null;
    var holder = ffEnsureHolder();
    holder.style.display = 'none';
    if (!ffAppRoot().contains(holder)) ffAppRoot().appendChild(holder);
    if (ffHarvestView) { var back = ffHarvestView; ffHarvestView = ''; setTimeout(function () { ffGoView(back); }, 30); }
  }
  function ffOpenNotifPage() {
    var ar = isArabic();
    if (ffPageEl) { ffCloseNotifPage(); return; }
    ffSyncNotifCards();
    var page = document.createElement('div');
    page.setAttribute('data-ff-notif-page', '1');
    page.style.cssText = 'position:fixed;inset:0;z-index:2147482000;background:var(--bg,#0a0e15);display:flex;flex-direction:column;';
    var head = document.createElement('div');
    head.style.cssText = 'flex:0 0 auto;display:flex;align-items:center;gap:12px;padding:16px 16px 12px;border-bottom:1px solid var(--line,#242b38)';
    var back = document.createElement('button');
    back.type = 'button';
    back.className = 'icon-button';
    back.setAttribute('data-ff-notif-back', '1');
    back.setAttribute('aria-label', ar ? 'رجوع' : 'Back');
    back.textContent = ar ? '\u2192' : '\u2190';
    var titles = document.createElement('div');
    titles.style.cssText = 'min-width:0';
    titles.innerHTML = '<div style="font-size:16px;font-weight:800;line-height:1.3">' + (ar ? 'الإشعارات' : 'Notifications') + '</div>' +
      '<div style="font-size:10.5px;color:var(--muted,#8b94a6);margin-top:2px">' + (ar ? 'كل الأصوات والتنبيهات هنا' : 'Every sound and alert lives here') + '</div>';
    head.appendChild(back);
    head.appendChild(titles);
    var bodyEl = document.createElement('div');
    bodyEl.setAttribute('data-ff-notif-body', '1');
    bodyEl.style.cssText = 'flex:1 1 auto;overflow:auto;-webkit-overflow-scrolling:touch;padding:14px 14px 44px;display:grid;gap:12px;align-content:start';
    page.appendChild(head);
    page.appendChild(bodyEl);
    ffAppRoot().appendChild(page);
    ffPageEl = page;
    var holder = ffEnsureHolder();
    holder.style.display = 'grid';
    bodyEl.appendChild(holder);
    if (ffIsAdmin()) { bodyEl.appendChild(ffAdminBlock(ar)); ffApplyTests(); }
    back.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (window.history && window.history.state && window.history.state.ffNotif) { try { window.history.back(); return; } catch (err) {} }
      ffCloseNotifPage();
    });
    try { window.history.pushState({ ffNotif: 1 }, ''); } catch (e) {}
    if (!holder.querySelector('[data-fx-card="settings:sound"]')) {
      var current = ffCurrentView();
      if (current && current !== 'settings') ffHarvestView = current;
      ffGoView('settings');
      setTimeout(ffSyncNotifCards, 200);
      setTimeout(ffSyncNotifCards, 700);
    }
  }
  window.addEventListener('popstate', function () { if (ffPageEl) ffCloseNotifPage(); });
  function ffBell() {
    var actions = document.querySelector('.top-actions');
    if (!actions) return;
    var orig = actions.querySelector('[data-action="toggle-sound"]');
    if (orig) orig.style.display = 'none';
    if (actions.querySelector('[data-ff-bell]')) return;
    var ar = isArabic();
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-button';
    b.setAttribute('data-ff-bell', '1');
    b.setAttribute('aria-label', ar ? 'الإشعارات' : 'Notifications');
    b.title = ar ? 'الإشعارات' : 'Notifications';
    b.innerHTML = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:20px;height:20px"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); ffOpenNotifPage(); });
    if (orig && orig.parentNode === actions) actions.insertBefore(b, orig);
    else actions.appendChild(b);
  }
  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Escape' || e.key === 'Esc') && ffPageEl) ffCloseNotifPage();
  });

  // --- the sound he picks has to reach Android as well ---
  // Inside the app those sounds live in the WebView's own storage, which the
  // notification service cannot read. They are handed to the native side, which
  // writes a file, opens a channel of its own for it, and points the notification
  // that fires while the app is closed at that channel.
  var FF_SOUND_KINDS = ['focusStart', 'focusEnd', 'longBreak'];
  var FF_SOUND_MAX = 4 * 1024 * 1024;
  var ffSoundSig = '';
  function ffNativeReady() {
    try { return !!(window.Capacitor && window.Capacitor.nativePromise && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; }
  }
  function ffSoundDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('focus-flow-media-v1', 1);
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function ffSoundRecord(db, key) {
    return new Promise(function (resolve) {
      try {
        var rq = db.transaction('media', 'readonly').objectStore('media').get(key);
        rq.onsuccess = function () { resolve(rq.result || null); };
        rq.onerror = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
  }
  function ffBlobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var text = String(fr.result || '');
        var comma = text.indexOf(',');
        resolve(comma >= 0 ? text.slice(comma + 1) : text);
      };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsDataURL(blob);
    });
  }
  function ffSyncNativeSounds() {
    if (!ffNativeReady() || !window.indexedDB) return;
    ffSoundDb().then(function (db) {
      return Promise.all(FF_SOUND_KINDS.map(function (kind) {
        return ffSoundRecord(db, 'effect-' + kind).then(function (rec) { return { kind: kind, rec: rec }; });
      })).then(function (rows) {
        var sig = rows.map(function (r) {
          return r.kind + ':' + (r.rec ? String(r.rec.name || '') + '/' + String(r.rec.size || 0) : '-');
        }).join('|');
        if (sig === ffSoundSig) return;
        ffSoundSig = sig;
        var chain = Promise.resolve();
        rows.forEach(function (row) {
          chain = chain.then(function () {
            if (!row.rec || !row.rec.blob) {
              return window.Capacitor.nativePromise('SoundChannel', 'clearSound', { kind: row.kind }).catch(function () {});
            }
            if (Number(row.rec.size || 0) > FF_SOUND_MAX) {
              say(isArabic() ? 'الملف كبير أوي، اختار ملف أصغر من ٤ ميجا' : 'That file is too big, pick one under 4 MB');
              return null;
            }
            return ffBlobToBase64(row.rec.blob).then(function (b64) {
              return window.Capacitor.nativePromise('SoundChannel', 'setSound', {
                kind: row.kind,
                name: row.rec.name || 'sound.mp3',
                data: b64
              });
            }).catch(function () {});
          });
        });
        return chain.then(function () {
          try { document.dispatchEvent(new Event('ff-sound-changed')); } catch (e) {}
        });
      });
    }).catch(function () {});
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.matches && t.matches('[data-effect-audio]')) setTimeout(ffSyncNativeSounds, 900);
  }, true);

  function start() {
    decorate();
    showPlace();
    refreshNotif();
    armAlarms(true);
    setInterval(function () { armAlarms(false); }, 10 * 60000);
    sharePanel();
    followBlock();
    originNotice();
    ffBell();
    ffSyncNotifCards();
    ffSyncNativeSounds();
    setInterval(ffSyncNativeSounds, 15000);
    nudge(true);
    setInterval(tick, 1000);
    setInterval(function () { decorate(); showPlace(); refreshNotif(); sharePanel(); followBlock(); ffBell(); ffSyncNotifCards(); }, 5000);
    try {
      var target = document.getElementById('app') || document.body;
      var pending = null;
      new MutationObserver(function () {
        if (pending) return;
        pending = setTimeout(function () { pending = null; decorate(); showPlace(); ffBell(); ffSyncNotifCards(); }, 180);
      }).observe(target, { childList: true, subtree: true });
    } catch (e) {}
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      decorate();
      showPlace();
      nudge(false);
      armAlarms(false);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 300);
})();
