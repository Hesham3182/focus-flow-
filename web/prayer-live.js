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

  // --- the sound icon opens a small menu instead of toggling straight away ---
  // Mute, the notifications section, and the test notification in one tap, so the
  // settings page does not have to be opened for the everyday ones. Nothing is
  // removed from settings: this is a shortcut on top of it.
  var ffSoundBypass = false;
  var ffSoundMenu = null;
  function ffSoundBtn() { return document.querySelector('[data-action="toggle-sound"]'); }
  function ffIsMuted() {
    var btn = ffSoundBtn();
    return !!(btn && btn.innerHTML.indexOf('#i-mute') >= 0);
  }
  function ffCloseSoundMenu() {
    if (ffSoundMenu && ffSoundMenu.parentNode) ffSoundMenu.parentNode.removeChild(ffSoundMenu);
    ffSoundMenu = null;
  }
  function ffGoSettings() {
    var nav = document.querySelector('[data-action="view"][data-view="settings"]');
    if (nav) { try { nav.click(); } catch (e) {} }
  }
  function ffGoPushCard() {
    ffGoSettings();
    setTimeout(function () {
      var card = document.querySelector('.push-card');
      if (card) { try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { card.scrollIntoView(); } }
    }, 450);
  }
  function ffTestNotification() {
    var ar = isArabic();
    ffGoPushCard();
    setTimeout(function () {
      var test = document.querySelector('[data-action="push-test"]');
      if (test) {
        try { test.click(); } catch (e) {}
        say(ar ? 'الإشعار التجريبي اتبعت، بيوصل خلال نص دقيقة' : 'Test notification sent, it arrives in about 30 seconds');
      } else {
        say(ar ? 'الإشعارات محتاجة تتفعّل الأول، القسم قدامك في الإعدادات' : 'Turn notifications on first, the section is open in settings');
      }
    }, 600);
  }
  function ffOpenSoundMenu(btn) {
    var ar = isArabic();
    ffCloseSoundMenu();
    var muted = ffIsMuted();
    var menu = document.createElement('div');
    menu.setAttribute('data-ff-sound-menu', '1');
    menu.style.cssText = 'position:fixed;z-index:2147483000;min-width:210px;padding:6px;border:1px solid var(--line,#2a3040);' +
      'border-radius:14px;background:var(--card,#151a22);box-shadow:0 18px 40px rgba(0,0,0,.45);display:grid;gap:2px;' +
      'font-family:inherit;direction:' + (ar ? 'rtl' : 'ltr');
    var rows = [
      { key: 'mute', glyph: muted ? '\ud83d\udd07' : '\ud83d\udd0a', label: muted ? (ar ? 'إلغاء كتم الصوت' : 'Unmute') : (ar ? 'كتم الصوت' : 'Mute') },
      { key: 'notif', glyph: '\ud83d\udd14', label: ar ? 'الإشعارات' : 'Notifications' },
      { key: 'test', glyph: '\ud83e\uddea', label: ar ? 'تجربة الإشعارات' : 'Test notifications' }
    ];
    for (var i = 0; i < rows.length; i++) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('data-ff-sound-item', rows[i].key);
      b.style.cssText = 'display:flex;align-items:center;gap:9px;width:100%;padding:10px 12px;border:0;border-radius:10px;' +
        'background:transparent;color:var(--text,#e9edf5);font:inherit;font-size:13px;font-weight:600;text-align:' + (ar ? 'right' : 'left') + ';cursor:pointer';
      b.innerHTML = '<span style="font-size:14px;line-height:1">' + rows[i].glyph + '</span><span>' + rows[i].label + '</span>';
      b.addEventListener('mouseenter', function () { this.style.background = 'rgba(255,255,255,.06)'; });
      b.addEventListener('mouseleave', function () { this.style.background = 'transparent'; });
      b.addEventListener('click', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        var key = this.getAttribute('data-ff-sound-item');
        ffCloseSoundMenu();
        if (key === 'mute') {
          var target = ffSoundBtn();
          if (target) { ffSoundBypass = true; try { target.click(); } catch (e) {} setTimeout(function () { ffSoundBypass = false; }, 50); }
          say(ffIsMuted() ? (ar ? 'الصوت مكتوم' : 'Sound muted') : (ar ? 'الصوت رجع' : 'Sound back on'));
        } else if (key === 'notif') {
          ffGoPushCard();
        } else {
          ffTestNotification();
        }
      });
      menu.appendChild(b);
    }
    document.body.appendChild(menu);
    var r = btn.getBoundingClientRect();
    var w = menu.offsetWidth || 210;
    var left = r.left + r.width / 2 - w / 2;
    if (left < 8) left = 8;
    if (left + w > window.innerWidth - 8) left = window.innerWidth - w - 8;
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(r.bottom + 8) + 'px';
    ffSoundMenu = menu;
  }
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('[data-action="toggle-sound"]') : null;
    if (btn && !ffSoundBypass) {
      e.preventDefault();
      e.stopPropagation();
      if (ffSoundMenu) { ffCloseSoundMenu(); return; }
      ffOpenSoundMenu(btn);
      return;
    }
    if (ffSoundMenu && e.target && !ffSoundMenu.contains(e.target)) ffCloseSoundMenu();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'Esc') ffCloseSoundMenu();
  });
  window.addEventListener('resize', ffCloseSoundMenu);
  window.addEventListener('scroll', ffCloseSoundMenu, true);

  function start() {
    decorate();
    showPlace();
    refreshNotif();
    sharePanel();
    followBlock();
    originNotice();
    ffCloseSoundMenu();
    nudge(true);
    setInterval(tick, 1000);
    setInterval(function () { decorate(); showPlace(); refreshNotif(); sharePanel(); followBlock(); }, 5000);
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
