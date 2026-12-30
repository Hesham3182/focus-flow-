/* ==========================================================================
   FOCUS FLOW — v151 · إيمو جوه التطبيق
   --------------------------------------------------------------------------
   إيمو بيظهر كطبقة HTML/JS فوق محتوى الصفحة (مش overlay نظام)، عشان يشتغل
   بنفس الكود على الموقع وعلى الـAPK.

   اللي بيعمله:
     1. يقف ساكن أغلب الوقت (تنفّس ورمشة بس)، وكل ~20–35 ثانية يتحرك مسافة
        حقيقية لمكان تاني في الشاشة، يقف، وبعدين يتحرك تاني. مفيش نطة في
        نفس المكان ومفيش تنطيط مستمر.
     2. يشاور على أي عنصر في الواجهة: دايرة حوالين العنصر + سهم من إيده +
        فقاعة كلام فيها سطر عربي قصير.  API:  emo.pointTo(el, 'نص')
     3. يتكلم: emo.say('نص')
     4. ينفّذ أوامر عربي أوفلاين بالكامل (مطابقة نوايا محلية، مفيش أي نداء
        شبكة ولا AI): افتح التايمر / ابدأ المذاكرة / وقّف / ضيف مهمة /
        افتح المهام / الركن المسلم / الأجواء / الإعدادات / إيه الوقت.

   الرسم من مشروع emo (rig 2D بأجزاء منفصلة)، والأصوات mp3 محلية.
   ========================================================================== */
(function () {
  'use strict';

  if (window.FFEmo && window.FFEmo.__v) return;

  var VERSION = 'v157';
  var POS_KEY = 'ff.emo.pos';
  var GUIDE_KEY = 'ff.emo.guided';
  var VOICE_ON_KEY = 'ff.emo.voice';
  var PIN_KEY = 'ff.emo.pin';

  /* ---------------------------------------------------------------- الرسم */
  // كل شكل أجزاؤه مرسومة على نفس الكانفس، فبنتطابق بالكومة (stack) فوق بعض.
  var SHAPES = {
    zomorod: { ar: 'زمرد', w: 250, h: 439, parts: ['leg_l', 'leg_r', 'body', 'arm_l', 'arm_r', 'head', 'ear_l', 'ear_r', 'eye_l', 'eye_r'] },
    qatna:   { ar: 'قطنة', w: 249, h: 439, parts: ['leg_l', 'leg_r', 'body', 'arm_l', 'arm_r', 'head', 'ear_l', 'ear_r', 'eye_l', 'eye_r'] },
    leil:    { ar: 'ليل',  w: 248, h: 438, parts: ['leg_l', 'leg_r', 'body', 'arm_l', 'arm_r', 'head', 'ear_l', 'ear_r', 'eye_l', 'eye_r'] },
    cat:     { ar: 'قط',   w: 372, h: 401, parts: ['tail', 'leg_l', 'leg_r', 'body', 'arm_l', 'arm_r', 'head', 'ear_l', 'ear_r', 'whisk', 'eye_l', 'eye_r'] },
    robot:   { ar: 'روبوت', w: 316, h: 407, parts: ['body', 'arm_l', 'arm_r', 'head', 'ear_l', 'eye_l', 'eye_r'] },
    blob:    { ar: 'بلوب',  w: 312, h: 351, parts: ['leg_l', 'leg_r', 'body', 'arm_l', 'arm_r', 'eye_l', 'eye_r'] }
  };
  var SHAPE_IDS = ['zomorod', 'qatna', 'leil', 'cat', 'robot', 'blob'];

  // v153: إيمو كان كبير أوي على الموبايل. الارتفاع بقى بالبكسل، والافتراضي صغير.
  var SIZES = { s: 96, m: 128, l: 168 };
  var size = 's';

  /* ---------------------------------------------------------------- نصوص */
  var LINES = {
    hello: 'أنا إيمو. دوس عليّا في أي وقت وقولّي عايز إيه.',
    guideStart: 'أنا إيمو. اضغط هنا عشان تبدأ المذاكرة، وأنا هقعد معاك.\n(دوس عليّا في أي وقت عشان الأوامر.)',
    start: 'يلا بينا، بدأنا. أنا معاك لحد آخر دقيقة.',
    paused: 'وقفت الجلسة. خد نفسك وارجع.',
    tasks: 'دي مهامك. اكتب المهمة واضغط إضافة.',
    taskAdded: 'تمام، ضفتها في المهام.',
    askTask: 'اكتب اسم المهمة هنا واضغط إضافة، وأنا سجلتها.',
    muslim: 'ده الركن المسلم: مواقيت الصلاة والأذكار.',
    ambience: 'من هنا تشغّل أجواء صوتية تذاكر عليها.',
    settings: 'كل حاجة بتتظبط من هنا.',
    focusView: 'دي شاشة التركيز. المؤقت قدامك.',
    notUnderstood: 'مش فاهمك. جرّب: «افتح التايمر»، «ضيف مهمة»، «الركن المسلم».',
    thanks: 'العفو، أنا هنا.',
    bye: 'تحت أمرك. لو احتجتني دوس عليّا.',
    help: 'أقدر أفتح التايمر والمهام والركن المسلم والأجواء والإعدادات، وأبدأ أو أوقف الجلسة، وأضيف مهمة، وأقولك الوقت. كله من غير نت.',
    voiceUnsupported: 'الصوت مش متاح على الجهاز ده. اكتب الأمر وأنا أنفذه.',
    voiceOffline: 'التعرف على الصوت في المتصفح محتاج نت. الكتابة والأزرار شغالة أوفلاين.',
    voiceFail: 'مسمعتش. جرّب تاني أو اكتب.',
    noTimer: 'مفيش جلسة شغالة. تحب نبدأ ٢٥ دقيقة؟',
    prayerNone: 'مش لاقي مواقيت الصلاة محفوظة. افتح الركن المسلم وأنا هجيبها.',
    sounds: 'إعدادات الأصوات في الإعدادات، تحت «الصوت» و«أصوات التنبيه».',
    idleFocus: 'دوس على «ابدأ التركيز» وخلص اللي وراك.',
    idleTasks: 'اكتب مهمة واحدة صغيرة واضغط إضافة.',
    idleMuslim: 'المواقيت والتذكير كلها هنا.',
    idleAmbience: 'شغّل صوت هادي وابدأ.',
    idleSettings: 'أي حاجة تحب تظبطها؟ أنا هنا.',
    listening: 'سامعك…'
  };

  /* ---------------------------------------------------------------- تشخيص */
  // v154: بنسجّل أي خطأ بنفسنا، عشان شاشة التشخيص تعرضه من غير console.
  var ERRORS = [];
  var bootAt = Date.now();
  function pushErr(where, e) {
    try {
      var msg = String((e && (e.stack || e.message)) || e || '');
      ERRORS.push({ t: new Date().toTimeString().slice(0, 8), where: String(where), msg: msg.slice(0, 400) });
      if (ERRORS.length > 10) ERRORS.shift();
    } catch (x) {}
  }
  try {
    window.addEventListener('error', function (ev) {
      pushErr('window.onerror', String((ev && ev.message) || '') + ' @ ' + String((ev && ev.filename) || '').split('/').pop() + ':' + ((ev && ev.lineno) || 0));
    });
    window.addEventListener('unhandledrejection', function (ev) {
      pushErr('promise', ev && ev.reason);
    });
  } catch (e) {}

  /* ---------------------------------------------------------------- أدوات */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function el(tag, cls, parent) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (parent) parent.appendChild(n);
    return n;
  }
  function arDigits(n) {
    try { return new Intl.NumberFormat('ar-EG').format(n); } catch (e) { return String(n); }
  }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }

  /* ---------------------------------------------------------------- الحالة */
  var host = null;          // بوابة التطبيق (app.js)
  var layer = null, emoEl = null, stageEl = null, artEl = null, shadowEl = null, hitEl = null;
  var bubbleEl = null, ringEl = null, arrowEl = null, arrowPath = null, panelEl = null, inputEl = null, micEl = null, heardEl = null;
  var W = 96, H = 168;
  var pos = { x: 0, y: 0 };
  var shape = 'zomorod', voice = 'f';
  var enabled = true, booted = false, gated = false, currentView = 'focus';
  var walking = false, walkTimer = null, lastMoveAt = Date.now();
  var idleTimer = null, blinkTimer = null, loopsOn = false;
  var bubbleTimer = null, lastText = '', lastTextAt = 0;
  var pointing = false, pointEl = null, pointTimer = null, arrowRAF = 0;
  var lastVoice = '', lastVoiceAt = 0;
  var audioCache = {};
  var listening = false, rec = null;

  /* ---------------------------------------------------------------- البوابة */
  function getHost() {
    if (!host && window.__ffEmoHost) host = window.__ffEmoHost;
    return host;
  }
  function h(name, fallback) {
    var g = getHost();
    if (!g || typeof g[name] !== 'function') return fallback;
    try { return g[name](); } catch (e) { return fallback; }
  }
  function settings() {
    var s = h('emo', null) || {};
    return {
      on: s.on !== false,
      shape: SHAPES[s.shape] ? s.shape : 'zomorod',
      voice: s.voice === 'm' ? 'm' : 'f',
      voiceOn: s.voiceOn !== false,
      size: SIZES[s.size] ? s.size : 's'
    };
  }
  function isAr() { return h('ar', true) !== false; }

  /* ---------------------------------------------------------------- المقاس */
  function measure() {
    var sh = SHAPES[shape] || SHAPES.zomorod;
    var vh = window.innerHeight || 640;
    var target = SIZES[size] || SIZES.s;
    // مايزيدش عن ٢٢٪ من ارتفاع الشاشة، ولا عن ١٢٠ بكسل
    var height = Math.min(target, Math.max(72, vh * 0.24));
    var width = height * sh.w / sh.h;
    W = Math.round(width);
    H = Math.round(height);
    if (emoEl) {
      emoEl.style.setProperty('--emo-w', W + 'px');
      emoEl.style.setProperty('--emo-h', H + 'px');
    }
  }
  // v156: مكانين مختلفين. الحركة الذاتية بتفضل بعيدة عن الشريط العلوي والشريط
  // السفلي، لكن لما هو يسحبه بإيده يقدر يسيبه في أي حتة في الشاشة (ده اختياره).
  function area(anywhere) {
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    if (anywhere) {
      return {
        minX: W / 2 + 4, maxX: Math.max(W / 2 + 4, vw - W / 2 - 4),
        minY: H + 4, maxY: Math.max(H + 4, vh - 4)
      };
    }
    return {
      minX: W / 2 + 8, maxX: Math.max(W / 2 + 8, vw - W / 2 - 8),
      minY: 92 + H, maxY: Math.max(92 + H, vh - 104)
    };
  }
  var POSLOG = [];
  var WALK_TICKS = 0, MOVE_COUNT = 0;
  function logPos(tag) {
    try {
      POSLOG.push({ s: Math.round((Date.now() - bootAt) / 1000), x: Math.round(pos.x), y: Math.round(pos.y), tag: String(tag || '') });
      if (POSLOG.length > 8) POSLOG.shift();
    } catch (e) {}
  }
  function setPos(x, y, anywhere) {
    var a = area(anywhere);
    pos.x = clamp(x, a.minX, a.maxX);
    pos.y = clamp(y, a.minY, a.maxY);
    if (emoEl) emoEl.style.transform = 'translate3d(' + Math.round(pos.x - W / 2) + 'px,' + Math.round(pos.y - H) + 'px,0)';
    if (bubbleEl && bubbleEl.classList.contains('is-on')) placeBubble();
  }
  // v156: المكان بيتحفظ بالبكسل مع مقاس الشاشة اللي اتحط عليه، فلو حطه فوق خالص
  // أو تحت خالص بيرجع لنفس النقطة بالظبط بعد ما يقفل التطبيق ويفتحه.
  function savePos() {
    store(POS_KEY, JSON.stringify({
      x: Math.round(pos.x), y: Math.round(pos.y),
      vw: window.innerWidth || 360, vh: window.innerHeight || 640
    }));
  }
  function restorePos() {
    var p = null;
    try { p = JSON.parse(store(POS_KEY) || 'null'); } catch (e) { p = null; }
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    if (p && typeof p.x === 'number' && typeof p.y === 'number') {
      var sx = vw / (Number(p.vw) || vw), sy = vh / (Number(p.vh) || vh);
      setPos(p.x * sx, p.y * sy, true);
      return;
    }
    if (p && typeof p.fx === 'number' && typeof p.fy === 'number') {
      var a = area();
      setPos(a.minX + p.fx * (a.maxX - a.minX), a.minY + p.fy * (a.maxY - a.minY));
      return;
    }
    // أول مرة: النص التاني من الشاشة، تحت شوية، بعيد عن المؤقت والزرار
    setPos(vw * 0.66, vh * 0.62);
  }

  /* --------------------------------------------------- السحب بالإيد (v156) */
  // لمسة واحدة تسحب: السحب بإصبع واحد، والإفلات في أي مكان، وبعدها يقف مكانه.
  // اللمس من غير سحب بيفتح لوحة الأوامر زي الأول.
  var drag = null, dragEndedAt = 0;
  function pinned() { return store(PIN_KEY) === '1'; }
  function setPinned(v) { store(PIN_KEY, v ? '1' : '0'); }
  function onDragStart(ev) {
    try {
      if (!enabled || !emoEl) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      stopWalk();
      drag = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, px: pos.x, py: pos.y, moved: false };
      try { hitEl.setPointerCapture(ev.pointerId); } catch (e) {}
      emoEl.classList.add('is-dragging');
    } catch (e) { pushErr('dragStart', e); }
  }
  function onDragMove(ev) {
    try {
      if (!drag || ev.pointerId !== drag.id) return;
      var dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 8) return; // دي لمسة، مش سحب
      drag.moved = true;
      setPos(drag.px + dx, drag.py + dy, true);
      if (ev.cancelable) ev.preventDefault();
    } catch (e) { pushErr('dragMove', e); }
  }
  function onDragEnd(ev) {
    try {
      if (!drag || (ev.pointerId != null && ev.pointerId !== drag.id)) return;
      var moved = drag.moved;
      drag = null;
      if (emoEl) emoEl.classList.remove('is-dragging');
      try { hitEl.releasePointerCapture(ev.pointerId); } catch (e) {}
      if (!moved) return; // اللمسة العادية بتفتح اللوحة من معالج الضغط
      dragEndedAt = Date.now();
      setPinned(true);   // هو اختار المكان ده، فمش هيتحرك لوحده تاني
      savePos();
      logPos('drop');
      say('قعدت هنا. هفضل مكاني.', { ms: 2000 });
    } catch (e) { pushErr('dragEnd', e); }
  }

  /* ---------------------------------------------------------------- الرسم */
  function partSrc(kind, id) {
    if (kind === 'eye_l' || kind === 'eye_r') return './emo/rig/' + id + '/' + kind + '_open.png';
    return './emo/rig/' + id + '/' + kind + '.png';
  }
  function buildCharacter() {
    if (!stageEl) return;
    var sh = SHAPES[shape] || SHAPES.zomorod;
    stageEl.innerHTML = '';
    artEl = el('div', 'ff-emo-art', stageEl);
    sh.parts.forEach(function (kind) {
      if (kind === 'eye_l' || kind === 'eye_r') {
        var eye = el('img', 'ff-emo-part p-' + kind.replace('_', '-'), artEl);
        eye.alt = '';
        eye.dataset.open = './emo/rig/' + shape + '/' + kind + '_open.png';
        eye.dataset.closed = './emo/rig/' + shape + '/' + kind + '_closed.png';
        eye.src = eye.dataset.open;
        return;
      }
      var img = el('img', 'ff-emo-part p-' + kind.replace('_', '-'), artEl);
      img.alt = '';
      img.src = partSrc(kind, shape);
    });
    var imgs = artEl.querySelectorAll('img');
    var left = imgs.length;
    function done() { left--; if (left <= 0 && emoEl) emoEl.classList.add('is-ready'); }
    Array.prototype.forEach.call(imgs, function (img) {
      if (img.complete) done();
      else { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); }
    });
    measure();
    setPos(pos.x || 0, pos.y || 0);
  }

  function blink() {
    if (!artEl || walking) { scheduleBlink(); return; }
    var eyes = artEl.querySelectorAll('.p-eye-l, .p-eye-r');
    if (!eyes.length) { scheduleBlink(); return; }
    Array.prototype.forEach.call(eyes, function (e) { e.src = e.dataset.closed; });
    setTimeout(function () {
      Array.prototype.forEach.call(eyes, function (e) { e.src = e.dataset.open; });
      if (Math.random() < 0.22) setTimeout(function () {
        Array.prototype.forEach.call(eyes, function (e) { e.src = e.dataset.closed; });
        setTimeout(function () { Array.prototype.forEach.call(eyes, function (e) { e.src = e.dataset.open; }); }, 110);
      }, 160);
    }, 120);
    scheduleBlink();
  }
  function scheduleBlink() {
    if (!loopsOn) return;
    clearTimeout(blinkTimer);
    blinkTimer = setTimeout(function () { if (document.visibilityState !== 'hidden') blink(); else scheduleBlink(); }, rand(2800, 6400));
  }

  /* ---------------------------------------------------------------- الحركة */
  function stopWalk() {
    walking = false;
    if (emoEl) emoEl.classList.remove('is-walking');
    try { clearInterval(walkTimer); } catch (e) {}
    try { clearTimeout(walkTimer); } catch (e) {}
    walkTimer = null;
  }

  // v154: الحركة بتتكتب على style.transform مباشرة كل 90 مللي عن طريق setInterval.
  // مفيش CSS transition ولا requestAnimationFrame — أضمن حاجة في WebView أندرويد.
  function walkTo(tx, ty, done) {
    try {
      var a = area();
      tx = clamp(tx, a.minX, a.maxX);
      ty = clamp(ty, a.minY, a.maxY);
      var x0 = pos.x, y0 = pos.y;
      var dx = tx - x0, dy = ty - y0;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (!isFinite(dist) || dist < 12) { setPos(tx, ty); logPos('short'); if (done) done(); return; }
      stopWalk();
      walking = true;
      lastMoveAt = Date.now();
      if (emoEl) {
        emoEl.classList.add('is-walking');
        emoEl.classList.toggle('is-flipped', dx < -6);
      }
      logPos('start');
      var dur = clamp(dist / 0.082, 900, 4200); // ~82 px في الثانية
      var t0 = Date.now();
      MOVE_COUNT++;
      walkTimer = setInterval(function () {
        try {
          WALK_TICKS++;
          var t = clamp((Date.now() - t0) / dur, 0, 1);
          var e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; // easeInOutQuad
          setPos(x0 + dx * e, y0 + dy * e);
          if (t >= 1) {
            clearInterval(walkTimer); walkTimer = null;
            walking = false;
            if (emoEl) emoEl.classList.remove('is-walking');
            logPos('end');
            savePos();
            if (done) done();
          }
        } catch (err) {
          pushErr('walk-tick', err);
          try { clearInterval(walkTimer); } catch (x) {}
          walkTimer = null;
          walking = false;
          if (done) done();
        }
      }, 90);
    } catch (err) {
      pushErr('walkTo', err);
      walking = false;
      if (done) done();
    }
  }

  // حركة واحدة: مسافة حقيقية لمكان تاني في الشاشة
  function doMove() {
    if (!enabled || !booted) return;
    if (pinned()) return; // هو حطه بإيده: يفضل مكانه
    var busy = walking || pointing || document.visibilityState === 'hidden' ||
      (panelEl && panelEl.classList.contains('is-on'));
    if (busy) {
      // مشغول دلوقتي؟ نعيد المحاولة بعد شوية — مش نسيب السلسلة تموت
      clearTimeout(idleTimer);
      idleTimer = setTimeout(doMove, 9000);
      return;
    }
    var a = area();
    var tx = rand(a.minX, a.maxX);
    var ty = rand(a.minY, Math.max(a.minY + 1, a.maxY - (a.maxY - a.minY) * 0.25));
    if (Math.abs(tx - pos.x) < (window.innerWidth || 360) * 0.18) {
      tx = pos.x > (window.innerWidth || 360) / 2 ? a.minX + (a.maxX - a.minX) * 0.1 : a.minX + (a.maxX - a.minX) * 0.9;
    }
    walkTo(tx, ty, function () { scheduleIdle(); });
  }

  // يقف ساكن، وكل 20–35 ثانية يتحرك لمكان تاني فعليًا
  function scheduleIdle() {
    if (!loopsOn) return;
    if (pinned()) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(doMove, rand(20000, 35000));
  }

  // حارس: لو مافيش حركة بقالها 45 ثانية لأي سبب، يتحرك بنفسه
  function watchdog() {
    if (!loopsOn || !enabled || !booted) return;
    if (pinned()) return;
    if (walking || pointing) return;
    if (panelEl && panelEl.classList.contains('is-on')) return;
    if (document.visibilityState === 'hidden') return;
    if (Date.now() - lastMoveAt < 40000) return;
    doMove();
  }

  /* ---------------------------------------------------------------- الكلام */
  function placeBubble() {
    if (!bubbleEl) return;
    var pad = 8;
    var bw = bubbleEl.offsetWidth || 220;
    var bh = bubbleEl.offsetHeight || 60;
    var x = clamp(pos.x - bw / 2, pad, Math.max(pad, window.innerWidth - bw - pad));
    var above = pos.y - H - bh - 16 > 8;
    var y = above ? pos.y - H - bh - 14 : Math.min(pos.y + 14, window.innerHeight - bh - pad);
    bubbleEl.style.left = Math.round(x) + 'px';
    bubbleEl.style.top = Math.round(y) + 'px';
    bubbleEl.dataset.side = above ? 'above' : 'below';
    // ذيل الفقاعة يفضل ناحية إيمو
    var tail = clamp(pos.x - x - 6, 14, bw - 26);
    bubbleEl.style.setProperty('--tail', Math.round(tail) + 'px');
  }

  function say(text, opts) {
    if (!bubbleEl || !enabled || !text) return;
    var t = String(text).slice(0, 240);
    bubbleEl.textContent = t;
    bubbleEl.classList.add('is-on');
    placeBubble();
    lastText = t; lastTextAt = Date.now();
    clearTimeout(bubbleTimer);
    var ms = (opts && opts.ms) || clamp(2600 + t.length * 65, 3200, 11000);
    bubbleTimer = setTimeout(function () { hideBubble(); }, ms);
    // v157: الجُمل الست المسجّلة تفضل للحظاتها، وأي سطر تاني بينطق بتعرّف أندرويد
    // العربي (أو speechSynthesis على الموقع). قبل كده ٩٠٪ من ردود إيمو كانت فقاعة ساكتة.
    if (opts && opts.voice) playVoice(opts.voice);
    else if (!(opts && opts.speak === false)) speakLine(t);
  }
  function hideBubble() {
    clearTimeout(bubbleTimer);
    if (bubbleEl) bubbleEl.classList.remove('is-on');
  }

  /* ---------------------------------------------------------------- الصوت */
  function voiceFile(kind) {
    var st = settings();
    return './emo/voice/' + kind + '_' + (st.voice === 'm' ? 'm' : 'f') + '.mp3';
  }

  // v154: الصوت بيحاول بمسارين: <audio> الأول، ولو الأوتوبلاي رفضه بنروح
  // Web Audio (fetch + decodeAudioData + BufferSource) اللي بيتخطى الرفض بعد
  // AudioContext.resume() على أول لمسة. وكل محاولة/خطأ بيتسجل للتشخيص.
  var AUDIO = { ctx: null, unlocked: false, attempts: 0, ok: 0, lastErr: '', pending: null };

  function ensureCtx() {
    try {
      if (AUDIO.ctx) return AUDIO.ctx;
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      AUDIO.ctx = new Ctx();
      return AUDIO.ctx;
    } catch (e) {
      AUDIO.lastErr = 'AudioContext: ' + String((e && e.message) || e);
      return null;
    }
  }

  // v157: قبل كده الفتح كان بيحصل مرة واحدة وبيتعلّم "اتفتح" قبل ما يعرف إذا كان
  // نجح فعلًا. لو أول لمسة جت والـAudioContext لسه suspended، الصوت كان يقفل خالص
  // لآخر الجلسة. دلوقتي بيتعاد على كل لمسة لحد ما مقطع يشتغل فعلًا.
  function unlockAudio() {
    if (AUDIO.unlocked && AUDIO.ok > 0) return;
    try {
      var ctx = ensureCtx();
      if (ctx) {
        if (ctx.state === 'suspended') {
          var r = ctx.resume();
          if (r && r.then) r.then(function () { AUDIO.unlocked = true; }).catch(function () {});
        } else {
          AUDIO.unlocked = true;
        }
        var b = ctx.createBuffer(1, 1, 22050);
        var src = ctx.createBufferSource();
        src.buffer = b;
        src.connect(ctx.destination);
        src.start(0);
      }
    } catch (e) { pushErr('unlock', e); }
    if (AUDIO.pending) { var k = AUDIO.pending; AUDIO.pending = null; playVoice(k, true); }
  }

  function webAudioPlay(file) {
    try {
      var ctx = ensureCtx();
      if (!ctx) { AUDIO.lastErr += ' | no AudioContext'; return; }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      fetch(file).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
        return new Promise(function (res, rej) { ctx.decodeAudioData(buf, res, rej); });
      }).then(function (decoded) {
        var src = ctx.createBufferSource();
        src.buffer = decoded;
        src.connect(ctx.destination);
        src.start(0);
        AUDIO.ok++;
        AUDIO.lastErr = '';
      }).catch(function (e) {
        AUDIO.lastErr = (AUDIO.lastErr ? AUDIO.lastErr + ' | ' : '') + 'webaudio: ' + String((e && e.message) || e);
      });
    } catch (e) {
      AUDIO.lastErr = (AUDIO.lastErr ? AUDIO.lastErr + ' | ' : '') + 'webaudio: ' + String((e && e.message) || e);
    }
  }

  /* ------------------------------------------------- صوت الكلام (v157) */
  // صوت أندرويد (TextToSpeech) على الجهاز، ومن غير نت. لو الجهاز مش فيه صوت عربي،
  // بنجرّب speechSynthesis، ولو الاتنين مش متاحين بنسكت ونسجّل السبب للتشخيص.
  var TTS = { ok: 0, fail: 0, lastErr: '', lastAt: 0 };
  function speakLine(text) {
    var t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) return false;
    var st = settings();
    if (!st.voiceOn) { TTS.lastErr = 'الصوت مقفول من إعدادات إيمو'; return false; }
    if (h('silent', false)) { TTS.lastErr = 'التطبيق في الوضع الصامت'; return false; }
    if (Date.now() - TTS.lastAt < 120) return false;   // سطر ورا سطر في نفس اللحظة
    TTS.lastAt = Date.now();
    t = t.slice(0, 180);
    var native = nativeSpeech();
    if (native && typeof native.speak === 'function') {
      try {
        native.speak({ text: t, lang: 'ar-EG' }).then(function () { TTS.ok++; TTS.lastErr = ''; })
          .catch(function (e) {
            TTS.fail++;
            var msg = String((e && e.message) || e || '');
            TTS.lastErr = 'tts: ' + msg;
            if (msg.indexOf('no-arabic') >= 0 || msg.indexOf('no-tts') >= 0) webSpeak(t);
          });
        return true;
      } catch (e) {
        TTS.lastErr = 'tts throw: ' + String((e && e.message) || e);
      }
    }
    return webSpeak(t);
  }
  function webSpeak(t) {
    try {
      if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
        TTS.lastErr = 'مفيش تعرّف صوتي في المتصفح';
        return false;
      }
      var synth = window.speechSynthesis;
      var voices = [];
      try { voices = synth.getVoices ? (synth.getVoices() || []) : []; } catch (e) { voices = []; }
      var ar = null;
      for (var i = 0; i < voices.length; i++) {
        if (/^ar([-_]|$)/i.test(String(voices[i].lang || ''))) { ar = voices[i]; break; }
      }
      if (!ar) {
        TTS.lastErr = voices.length ? 'مفيش صوت عربي في المتصفح' : 'المتصفح مفيش فيه أصوات';
        return false;
      }
      var u = new SpeechSynthesisUtterance(t);
      u.lang = ar.lang || 'ar-EG';
      u.rate = 0.96;
      u.volume = 0.95;
      u.voice = ar;
      try { synth.cancel(); } catch (e) {}
      synth.speak(u);
      TTS.ok++;
      TTS.lastErr = '';
      return true;
    } catch (e) {
      TTS.lastErr = 'web tts: ' + String((e && e.message) || e);
      return false;
    }
  }

  function playVoice(kind, force) {
    if (!kind) return false;
    var st = settings();
    if (!force && (!st.voiceOn || h('silent', false))) return false;
    var file = voiceFile(kind);
    if (!force && file === lastVoice && Date.now() - lastVoiceAt < 6000) return false; // مفيش تكرار ورا بعضه
    lastVoice = file; lastVoiceAt = Date.now();
    AUDIO.attempts++;
    try {
      var a = audioCache[file];
      if (!a) {
        a = new Audio();
        a.setAttribute('playsinline', '');
        a.setAttribute('webkit-playsinline', '');
        a.preload = 'auto';
        a.volume = 0.9;
        a.src = file;
        audioCache[file] = a;
      }
      try { a.currentTime = 0; } catch (e) {}
      a.onerror = function () {
        AUDIO.lastErr = 'media error ' + (a.error ? a.error.code : '?') + ' على ' + file;
      };
      var p = a.play();
      if (p && p.then) {
        p.then(function () { AUDIO.ok++; AUDIO.lastErr = ''; AUDIO.unlocked = true; })
         .catch(function (err) {
           AUDIO.lastErr = 'audio.play: ' + String((err && (err.name + ' ' + err.message)) || err);
           AUDIO.pending = kind;
           webAudioPlay(file);
           // محاولة تانية بعد ما الـAudioContext يتفتح باللمسة اللي حصلت
           setTimeout(function () {
             try {
               var ctx2 = ensureCtx();
               if (ctx2 && ctx2.state === 'suspended') { try { ctx2.resume(); } catch (e) {} }
               var again = a.play();
               if (again && again.then) again.then(function () { AUDIO.ok++; AUDIO.lastErr = ''; AUDIO.pending = null; }).catch(function () {});
             } catch (e) {}
           }, 320);
         });
      } else {
        AUDIO.ok++;
      }
      return true;
    } catch (e) {
      AUDIO.lastErr = 'audio: ' + String((e && e.message) || e);
      webAudioPlay(file);
      return false;
    }
  }

  /* ---------------------------------------------------------------- الإشارة */
  function resolve(target) {
    if (!target) return null;
    if (typeof target === 'string') {
      var parts = target.split(',');
      for (var i = 0; i < parts.length; i++) {
        var n = null;
        try { n = document.querySelector(parts[i].trim()); } catch (e) { n = null; }
        if (n) return n;
      }
      return null;
    }
    return target.nodeType === 1 ? target : null;
  }

  function ensureVisible(node) {
    var r = node.getBoundingClientRect();
    var vh = window.innerHeight || 640;
    if (r.top < 96 || r.bottom > vh - 96) {
      try { node.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { try { node.scrollIntoView(); } catch (e2) {} }
      return true;
    }
    return false;
  }

  function ringRect() {
    if (!pointEl) return null;
    var r = pointEl.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return null;
    return r;
  }

  function drawRing(r) {
    if (!ringEl) return;
    var pad = 7;
    ringEl.style.left = Math.round(r.left - pad) + 'px';
    ringEl.style.top = Math.round(r.top - pad) + 'px';
    ringEl.style.width = Math.round(r.width + pad * 2) + 'px';
    ringEl.style.height = Math.round(r.height + pad * 2) + 'px';
  }

  function handPoint() {
    var dir = emoEl && emoEl.classList.contains('is-flipped') ? -1 : 1;
    return { x: pos.x + dir * W * 0.46, y: pos.y - H * 0.6 };
  }

  function arrowLoop() {
    if (!pointing) return;
    var r = ringRect();
    if (!r) { arrowRAF = requestAnimationFrame(arrowLoop); return; }
    var hp = handPoint();
    var tx = clamp(hp.x, r.left, r.right);
    var ty = clamp(hp.y, r.top, r.bottom);
    var mx = (hp.x + tx) / 2, my = (hp.y + ty) / 2;
    var dx = tx - hp.x, dy = ty - hp.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var bow = Math.min(60, len * 0.22);
    var cx = mx + (-dy / len) * bow, cy = my + (dx / len) * bow;
    if (arrowPath) arrowPath.setAttribute('d', 'M' + hp.x.toFixed(1) + ',' + hp.y.toFixed(1) + ' Q' + cx.toFixed(1) + ',' + cy.toFixed(1) + ' ' + tx.toFixed(1) + ',' + ty.toFixed(1));
    drawRing(r);
    arrowRAF = requestAnimationFrame(arrowLoop);
  }

  function pointTo(target, text, opts) {
    var node = resolve(target);
    if (!node) { if (text) say(text, opts); return false; }
    clearPoint(true);
    var scrolled = ensureVisible(node);
    var run = function () {
      if (!ringEl || !arrowEl) return;
      pointEl = node;
      pointing = true;
      var r = ringRect();
      if (!r) { pointing = false; if (text) say(text); return; }
      drawRing(r);
      ringEl.classList.add('is-on');
      arrowEl.classList.add('is-on');
      if (emoEl) emoEl.classList.add('is-pointing');
      // يمشي جنب العنصر: فوقه لو في نص الشاشة التحتاني، وتحته لو فوق
      var a = area();
      var above = r.top > (window.innerHeight || 640) * 0.45;
      var ty = above ? Math.max(a.minY, r.top - 12) : Math.min(a.maxY, r.bottom + H * 0.55 + 12);
      var tx = clamp(r.left + r.width / 2, a.minX, a.maxX);
      walkTo(tx, ty);
      if (text) say(text, opts);
      arrowLoop();
      clearTimeout(pointTimer);
      pointTimer = setTimeout(function () { clearPoint(false); }, 11000);
      // لو المستخدم لمس العنصر نفسه، الإشارة تخلص
      try {
        node.addEventListener('click', function once() { node.removeEventListener('click', once); clearPoint(false); });
      } catch (e) {}
    };
    if (scrolled) setTimeout(run, 420); else setTimeout(run, 30);
    return true;
  }

  function clearPoint(keepBubble) {
    var wasPointing = pointing;
    pointing = false;
    pointEl = null;
    clearTimeout(pointTimer);
    if (arrowRAF) { cancelAnimationFrame(arrowRAF); arrowRAF = 0; }
    if (ringEl) ringEl.classList.remove('is-on');
    if (arrowEl) arrowEl.classList.remove('is-on');
    if (emoEl) emoEl.classList.remove('is-pointing');
    if (!keepBubble) hideBubble();
    if (wasPointing && loopsOn && enabled) scheduleIdle();
  }

  /* ---------------------------------------------------------------- الأوامر */
  // تطبيع عربي: نشيل التشكيل والتطويل، نوحّد الألف والياء والتاء، ونحوّل الأرقام
  // نفس التطبيع، بس مع خريطة بترجّع كل حرف لموضعه في النص الأصلي، عشان لما
  // المستخدم يقول «ضيف مهمة مراجعة الفيزياء» ناخد اسم المهمة زي ما كتبه بالظبط
  // (من غير ما نوريه «مراجعه» بدل «مراجعة»).
  function normMap(s) {
    var src = String(s || ''), out = '', map = [];
    for (var i = 0; i < src.length; i++) {
      var ch = src.charAt(i), code = src.charCodeAt(i), rep = null;
      if ((code >= 0x064B && code <= 0x065F) || code === 0x0670 || (code >= 0x06D6 && code <= 0x06ED) || code === 0x0640) continue;
      if (code === 0x0623 || code === 0x0625 || code === 0x0622 || code === 0x0671) rep = '\u0627';
      else if (code === 0x0649 || code === 0x0626) rep = '\u064A';
      else if (code === 0x0629) rep = '\u0647';
      else if (code === 0x0624) rep = '\u0648';
      else if (code >= 0x0660 && code <= 0x0669) rep = String(code - 0x0660);
      else if (code >= 0x06F0 && code <= 0x06F9) rep = String(code - 0x06F0);
      else if ((code >= 0x0600 && code <= 0x06FF) || (code >= 0x30 && code <= 0x39) || (code >= 0x41 && code <= 0x5A) || (code >= 0x61 && code <= 0x7A) || ch === ' ' || ch === '\u00A0') rep = ch === '\u00A0' ? ' ' : ch;
      else rep = ' ';
      out += rep;
      map.push(i);
    }
    // المسافات الزايدة: بنطابق الطول مع النص اللي رجعناه
    var collapsed = '', cmap = [], lastSpace = false;
    for (var j = 0; j < out.length; j++) {
      var c = out.charAt(j);
      if (c === ' ') { if (lastSpace) continue; lastSpace = true; } else lastSpace = false;
      collapsed += c; cmap.push(map[j]);
    }
    var lead = 0;
    while (lead < collapsed.length && collapsed.charAt(lead) === ' ') lead++;
    collapsed = collapsed.slice(lead);
    cmap = cmap.slice(lead);
    collapsed = collapsed.replace(/^(يا )?(ايمو|emo)\s*/i, function (m) { cmap = cmap.slice(m.length); return ''; });
    var tail = collapsed.replace(/\s+$/, '');
    cmap = cmap.slice(0, tail.length);
    return { text: tail, map: cmap, raw: src };
  }
  function norm(s) { return normMap(s).text; }

  var INTENTS = [
    { id: 'time', any: ['ايه الوقت', 'الوقت كام', 'الساعه كام', 'كام الساعه', 'الساعه', 'الوقت'] },
    { id: 'remaining', any: ['فاضل قد ايه', 'فاضل كام', 'باقي قد ايه', 'الوقت الباقي', 'فاضل اد ايه', 'فاضل قد ايش'] },
    { id: 'prayer', any: ['الصلاه الجايه امتي', 'الصلاه الجايه', 'امتي الصلاه', 'مواقيت الصلاه الجايه', 'الصلاة الجاية', 'صلي', 'صلّي'] },
    { id: 'sounds', any: ['اعدادات الاصوات', 'صوت الاذان', 'اعدادات الصوت', 'افتح صوت الاذان'] },
    { id: 'help', any: ['بتعرف تعمل ايه', 'تقدر تعمل ايه', 'بتعمل ايه', 'مساعده', 'ساعدني', 'انت مين', 'الاوامر', 'اوامر'] },
    { id: 'start', any: ['ابدأ المذاكره', 'ابدا المذاكره', 'ابدأ التركيز', 'ابدا التركيز', 'شغل التايمر', 'شغل المؤقت', 'يلا نذاكر', 'نبدأ', 'ابدأ', 'ابدا'] },
    { id: 'pause', any: ['وقف الجلسه', 'اقفل التايمر', 'خلص الجلسه', 'استراحه', 'بريك', 'وقف', 'اوقف', 'اقف', 'بطل'] },
    { id: 'addTask', any: ['ضيف مهمه جديده', 'ضيفلي مهمه', 'ضيف مهمه', 'اضف مهمه', 'زود مهمه', 'مهمه جديده'] },
    { id: 'tasks', any: ['افتح المهام', 'قايمه المهام', 'وريني المهام', 'روح للمهام', 'المهام'] },
    { id: 'muslim', any: ['الركن المسلم', 'ركن المسلم', 'مواقيت الصلاه', 'الصلاه', 'الاذان', 'الاذكار', 'القران'] },
    { id: 'ambience', any: ['افتح الاجواء', 'الاجواء', 'الموسيقي', 'الاصوات', 'شغل حاجه هاديه'] },
    { id: 'settings', any: ['افتح الاعدادات', 'الاعدادات', 'اعدادات', 'الضبط'] },
    { id: 'focus', any: ['افتح التايمر', 'شاشه التركيز', 'روح للتايمر', 'التايمر', 'المؤقت', 'التركيز'] },
    { id: 'bye', any: ['استخبي', 'اختفى', 'خلاص', 'اقفل', 'سيبني', 'باي'] },
    { id: 'thanks', any: ['شكرا', 'تسلم', 'ربنا يكرمك'] }
  ];

  function matchIntent(raw) {
    var nm = normMap(raw), text = nm.text;
    if (!text) return null;
    var best = null;
    for (var i = 0; i < INTENTS.length; i++) {
      var it = INTENTS[i];
      for (var j = 0; j < it.any.length; j++) {
        var p = it.any[j];
        var idx = text.indexOf(p);
        if (idx < 0) continue;
        var score = p.length + (idx === 0 ? 1000 : 0);
        if (!best || score > best.score) best = { id: it.id, score: score, at: idx, len: p.length, text: text, nm: nm };
      }
    }
    return best;
  }

  // النص اللي بعد الأمر، من الرسالة الأصلية (بالحروف اللي كتبها المستخدم)
  function restOfCommand(m) {
    var nm = m && m.nm;
    if (!nm || !nm.map) return '';
    var cut = m.at + m.len;
    var startRaw = cut < nm.map.length ? nm.map[cut] : nm.raw.length;
    return nm.raw.slice(startRaw).replace(/^[\s:،,.-]+/, '').trim();
  }

  function guideFor(view) {
    var map = {
      focus: { sel: '.timer-panel [data-action="timer-toggle"], [data-action="timer-toggle"]', text: LINES.focusView },
      tasks: { sel: 'form[data-form="add-task"] input[name="title"], form[data-form="add-task"]', text: LINES.tasks },
      muslim: { sel: 'main .prayer-times, main .panel, main', text: LINES.muslim },
      ambience: { sel: 'main .panel, main', text: LINES.ambience },
      settings: { sel: 'main .settings-card, main', text: LINES.settings },
      insights: { sel: 'main .panel, main', text: '' }
    };
    return map[view] || null;
  }

  function nowText() {
    var d = new Date();
    var time = '';
    try {
      time = new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(d);
    } catch (e) {
      time = String(d.getHours()) + ':' + ('0' + d.getMinutes()).slice(-2);
    }
    var out = 'الساعة ' + time;
    if (h('running', false)) {
      var left = h('timerText', '');
      if (left) out += '، وفاضل ' + left + ' في الجلسة';
    }
    return out;
  }

  function minutesFrom(text) {
    var m = String(text || '').match(/(\d{1,3})\s*(دقيق|دقايق|دقيقه|دقائق|min|minute)/);
    if (!m) return 0;
    var n = parseInt(m[1], 10);
    return n >= 1 && n <= 180 ? n : 0;
  }

  function runCommand(raw) {
    // «ابدأ ٢٥ دقيقة» / «٢٥ دقيقة» — نضبط مدة التركيز ونبدأ
    var pre = norm(raw);
    var mins = minutesFrom(pre);
    if (mins && /^(ابدأ|ابدا|شغل|نبدا|يلا|خليها|خلي|حط)/.test(pre) || (mins && pre.replace(/دقايق|دقيقه|دقائق|دقيق|minute|min|\d+|\s/g, '') === '')) {
      try { getHost() && getHost().setFocusMinutes(mins); getHost() && getHost().start(); } catch (e) {}
      say('تمام، ' + arDigits(mins) + ' دقيقة. يلا بينا.', { voice: 'study' });
      return { ok: true, id: 'startMinutes', minutes: mins };
    }
    var m = matchIntent(raw);
    if (!m) {
      notUnderstood(raw);
      return { ok: false, id: null };
    }
    var id = m.id;
    if (id === 'time') { say(nowText()); return { ok: true, id: id }; }
    if (id === 'remaining') {
      if (!h('running', false)) { say(LINES.noTimer); return { ok: true, id: id }; }
      say('فاضل ' + (h('timerText', '') || 'شوية') + ' في الجلسة. كمّل.');
      return { ok: true, id: id };
    }
    if (id === 'prayer') {
      var pr = h('nextPrayer', null);
      if (!pr) { say(LINES.prayerNone); try { getHost() && getHost().go('muslim'); } catch (e) {} return { ok: true, id: id }; }
      say('الصلاة الجاية ' + pr.label + (pr.tomorrow ? ' بكرة' : '') + ' الساعة ' + pr.time + '.');
      return { ok: true, id: id };
    }
    if (id === 'sounds') {
      try { getHost() && getHost().go('settings'); } catch (e) {}
      setTimeout(function () { pointTo('main .settings-card, main', LINES.sounds); }, 120);
      return { ok: true, id: id };
    }
    if (id === 'help') { say(LINES.help); return { ok: true, id: id }; }
    if (id === 'thanks') { say(LINES.thanks); return { ok: true, id: id }; }
    if (id === 'bye') { closePanel(); clearPoint(true); say(LINES.bye); setTimeout(hideBubble, 2600); return { ok: true, id: id }; }

    if (id === 'start') {
      if (h('running', false)) { say('الجلسة شغالة أصلًا. كمّل.'); return { ok: true, id: id }; }
      try { getHost() && getHost().start(); } catch (e) {}
      say(LINES.start, { voice: 'study' });
      return { ok: true, id: id };
    }
    if (id === 'pause') {
      if (!h('running', false)) { say('مفيش جلسة شغالة.'); return { ok: true, id: id }; }
      try { getHost() && getHost().pause(); } catch (e) {}
      say(LINES.paused);
      return { ok: true, id: id };
    }
    if (id === 'addTask') {
      var title = restOfCommand(m).replace(/^(باسم|اسمها|عن|لـ|ل)\s+/, '').trim();
      if (title.length >= 2) {
        var made = null;
        try { made = getHost() && getHost().addTask(title); } catch (e) {}
        if (made) { say(LINES.taskAdded + ' «' + title + '»', { voice: 'cheer' }); return { ok: true, id: id, task: title }; }
      }
      try { getHost() && getHost().go('tasks'); } catch (e) {}
      setTimeout(function () {
        var inp = resolve('form[data-form="add-task"] input[name="title"]');
        if (inp) { try { inp.focus(); } catch (e) {} pointTo(inp, LINES.askTask); }
        else say(LINES.tasks);
      }, 90);
      return { ok: true, id: id, task: null };
    }

    var views = { tasks: 'tasks', muslim: 'muslim', ambience: 'ambience', settings: 'settings', focus: 'focus' };
    var view = views[id];
    if (view) {
      try { getHost() && getHost().go(view); } catch (e) {}
      var g = guideFor(view);
      setTimeout(function () {
        if (g && g.sel) pointTo(g.sel, g.text || '');
        else if (g) say(g.text || '');
      }, 110);
      return { ok: true, id: id, view: view };
    }
    return { ok: false, id: null };
  }

  /* ---------------------------------------------------------------- لوحة الأوامر */
  function buildPanel() {
    panelEl = el('div', 'ff-emo-panel', layer);
    panelEl.setAttribute('role', 'dialog');
    panelEl.setAttribute('aria-label', 'أوامر إيمو');
    panelEl.innerHTML =
      '<div class="ff-emo-panel-head"><strong>إيمو معاك</strong>' +
      '<button class="ff-emo-x" type="button" data-emo="close" aria-label="إغلاق">✕</button></div>' +
      '<div class="ff-emo-voicebar">' +
      '<button class="ff-emo-mic" type="button" data-emo="mic" aria-label="اتكلم">' +
      '<span class="ff-emo-mic-glyph">🎙</span><span class="ff-emo-mic-label">اتكلم</span></button>' +
      '<span class="ff-emo-heard" data-emo-heard>دوس المايك وقول الأمر</span>' +
      '</div>' +
      '<form class="ff-emo-form" data-emo-form>' +
      '<input class="ff-emo-input" type="text" name="cmd" autocomplete="off" enterkeyhint="send" ' +
      'placeholder="أو اكتب الأمر هنا…" aria-label="أمر لإيمو"/>' +
      '<button class="ff-emo-btn" type="submit" aria-label="نفّذ">نفّذ</button>' +
      '</form>' +
      '<div class="ff-emo-chips">' +
      '<button class="ff-emo-chip" type="button" data-emo-cmd="افتح التايمر">افتح التايمر</button>' +
      '<button class="ff-emo-chip" type="button" data-emo-cmd="ضيف مهمة">ضيف مهمة</button>' +
      '<button class="ff-emo-chip" type="button" data-emo-cmd="افتح المهام">المهام</button>' +
      '<button class="ff-emo-chip" type="button" data-emo-cmd="الركن المسلم">الركن المسلم</button>' +
      '<button class="ff-emo-chip" type="button" data-emo-cmd="إيه الوقت">إيه الوقت</button>' +
      '</div>' +
      '<p class="ff-emo-note" data-emo-note>المايك هو الأساس. لو مش متاح، اكتب الأمر وهو بيتنفذ أوفلاين.</p>';

    inputEl = panelEl.querySelector('.ff-emo-input');
    micEl = panelEl.querySelector('[data-emo="mic"]');
    heardEl = panelEl.querySelector('[data-emo-heard]');

    panelEl.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t.closest('[data-emo="close"]')) { closePanel(); return; }
      if (t.closest('[data-emo="mic"]')) { listen(); return; }
      var chip = t.closest('[data-emo-cmd]');
      if (chip) { submitCommand(chip.dataset.emoCmd); }
    });
    panelEl.addEventListener('submit', function (ev) {
      ev.preventDefault();
      submitCommand(inputEl ? inputEl.value : '');
    });
  }

  function note(msg) {
    var n = panelEl && panelEl.querySelector('[data-emo-note]');
    if (n) n.textContent = msg;
  }

  function submitCommand(text) {
    var clean = String(text || '').trim();
    if (!clean) { if (inputEl) inputEl.focus(); return; }
    if (inputEl) inputEl.value = '';
    runCommand(clean);
  }

  function openPanel() {
    if (!panelEl) return;
    panelEl.classList.add('is-on');
    hideBubble();
    clearPoint(false);
    setHeard('دوس المايك وقول الأمر');
    // لو المايك متسمح بيه قبل كده، اللوحة بتبدأ سامعة على طول: دوسة واحدة وخلاص.
    setTimeout(function () {
      micAlreadyAllowed(function (ok) {
        if (!ok) { if (inputEl) { try { inputEl.focus(); } catch (e) {} } return; }
        if (panelEl && panelEl.classList.contains('is-on') && !listening) listen();
      });
    }, 320);
  }
  function closePanel() {
    if (panelEl) panelEl.classList.remove('is-on');
    if (listening) stopListen();
  }

  /* ------------------------------------------------------- الصوت (v156) */
  // المايك بقى الطريقة الأساسية: دوسة واحدة تسمع، إيمو يقول اللي سمعه، وبعدها ينفذ.
  // لو مافهمش بيقترح أقرب أمر، ولو التعرّف نفسه مش متاح على الجهاز بيقولها بالنص
  // وبيرجع للكتابة على طول.
  function speechCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }
  function nativeSpeech() {
    try {
      var pl = window.Capacitor && window.Capacitor.Plugins;
      return (pl && (pl.FFEmoSpeech || pl.EmoSpeech)) || null;
    } catch (e) { return null; }
  }
  function setHeard(text) {
    if (!heardEl) return;
    heardEl.textContent = String(text || '');
    heardEl.classList.toggle('is-on', !!text);
  }
  function heard(text) {
    var t = String(text || '').trim();
    if (!t) return;
    setHeard('سمعت: ' + t);
    note('سمعت: ' + t);
    say('سمعت: ' + t, { ms: 2400 });
  }
  // تشابه بسيط بين نصين: أطول جزء مشترك، منسوب لطول الأطول. «المهمات» و«المهام»
  // بيقربوا من بعض، و«قهوة» مش قريبة من أي أمر.
  function simScore(a, b) {
    var A = String(a || ''), B = String(b || '');
    if (!A || !B) return 0;
    var best = 0, prev = [];
    for (var j = 0; j <= B.length; j++) prev[j] = 0;
    for (var i = 1; i <= A.length; i++) {
      var cur = [0];
      for (var k = 1; k <= B.length; k++) {
        if (A.charAt(i - 1) === B.charAt(k - 1)) {
          cur[k] = prev[k - 1] + 1;
          if (cur[k] > best) best = cur[k];
        } else cur[k] = 0;
      }
      prev = cur;
    }
    return Math.round(100 * best / Math.max(A.length, B.length));
  }
  // أقرب أمر لما قاله، عشان «مش فاهم» ما تبقاش طريق مسدود
  function nearestCommand(raw) {
    var t = norm(raw);
    if (!t) return '';
    var best = '', bestScore = 0;
    for (var i = 0; i < INTENTS.length; i++) {
      var it = INTENTS[i];
      if (it.id === 'bye' || it.id === 'thanks') continue;
      for (var j = 0; j < it.any.length; j++) {
        var p = norm(it.any[j]);
        if (!p) continue;
        var score = (t.indexOf(p) >= 0 || p.indexOf(t) >= 0) ? 100 + Math.min(t.length, p.length) : simScore(t, p);
        if (score > bestScore) { bestScore = score; best = it.any[j]; }
      }
    }
    return bestScore >= 40 ? best : '';
  }
  function suggestChip(cmd) {
    try {
      var box = panelEl && panelEl.querySelector('.ff-emo-chips');
      if (!box || !cmd) return;
      var old = box.querySelector('[data-emo-suggest]');
      if (old) old.remove();
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'ff-emo-chip is-suggest';
      b.setAttribute('data-emo-suggest', '1');
      b.textContent = '«' + cmd + '»';
      b.addEventListener('click', function () { submitCommand(cmd); });
      box.insertBefore(b, box.firstChild);
    } catch (e) {}
  }
  function notUnderstood(raw) {
    var near = nearestCommand(raw || '');
    if (near) {
      setHeard('مش فاهم. قصدك «' + near + '»؟');
      note('مش فاهم. قصدك «' + near + '»؟');
      say('مش فاهم. قصدك «' + near + '»؟', { ms: 4200 });
      suggestChip(near);
      return;
    }
    setHeard(LINES.notUnderstood);
    note(LINES.notUnderstood);
    say(LINES.notUnderstood);
  }
  function micAlreadyAllowed(cb) {
    var native = nativeSpeech();
    if (native && typeof native.available === 'function') {
      try {
        native.available().then(function (r) { cb(!!(r && r.mic)); }).catch(function () { cb(false); });
        return;
      } catch (e) {}
    }
    try {
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'microphone' }).then(function (st) { cb(!!st && st.state === 'granted'); }).catch(function () { cb(false); });
        return;
      }
    } catch (e) {}
    cb(false);
  }
  function listen() {
    if (listening) { stopListen(); return; }
    // لو فيه جسر أندرويد أوفلاين (SpeechRecognizer) نستخدمه الأول
    var native = nativeSpeech();
    if (native && typeof native.listen === 'function') {
      listening = true;
      if (micEl) micEl.classList.add('is-live');
      setHeard(LINES.listening);
      note(LINES.listening);
      try {
        native.listen({ lang: 'ar-EG' }).then(function (res) {
          listening = false;
          if (micEl) micEl.classList.remove('is-live');
          var said = (res && (res.text || res.transcript)) || '';
          if (!String(said).trim()) { notUnderstood(''); return; }
          heard(said);
          setTimeout(function () { submitCommand(said); }, 480);
        }).catch(function (e) {
          listening = false;
          if (micEl) micEl.classList.remove('is-live');
          var code = String((e && e.message) || e || '');
          if (code.indexOf('no-mic') >= 0) {
            setHeard('إيمو محتاج إذن المايك.');
            note('إيمو محتاج إذن المايك — اقبله من إعدادات التطبيق، أو اكتب الأمر تحت.');
            if (inputEl) inputEl.focus();
          } else if (code.indexOf('unavailable') >= 0 || code.indexOf('no-activity') >= 0) {
            setHeard(LINES.voiceUnsupported);
            note(LINES.voiceUnsupported);
            if (inputEl) inputEl.focus();
          } else if (/error-(6|7|9|12)/.test(code)) {
            notUnderstood('');
          } else {
            setHeard(LINES.voiceFail);
            note(LINES.voiceFail);
            if (inputEl) inputEl.focus();
          }
        });
      } catch (e) { listening = false; note(LINES.voiceFail); }
      return;
    }
    var Ctor = speechCtor();
    if (!Ctor) {
      setHeard(LINES.voiceUnsupported);
      note(LINES.voiceUnsupported);
      if (inputEl) inputEl.focus();
      return;
    }
    if (navigator.onLine === false) {
      setHeard(LINES.voiceOffline);
      note(LINES.voiceOffline);
      if (inputEl) inputEl.focus();
      return;
    }
    try {
      rec = new Ctor();
      rec.lang = 'ar-EG';
      rec.interimResults = false;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      listening = true;
      if (micEl) micEl.classList.add('is-live');
      setHeard(LINES.listening);
      note(LINES.listening);
      rec.onresult = function (ev) {
        var said = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) said += ev.results[i][0].transcript;
        if (!said.trim()) { notUnderstood(''); return; }
        heard(said.trim());
        setTimeout(function () { submitCommand(said.trim()); }, 480);
      };
      rec.onerror = function (ev) {
        var code = String((ev && ev.error) || '');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setHeard('محتاج إذن المايك.');
          note('المتصفح رافض المايك. اقبله من إعدادات الموقع، أو اكتب الأمر تحت.');
        } else if (code === 'network') {
          setHeard(LINES.voiceOffline);
          note(LINES.voiceOffline);
        } else if (code === 'no-speech' || code === 'no-match' || code === 'aborted') {
          notUnderstood('');
        } else {
          setHeard(LINES.voiceFail);
          note(LINES.voiceFail);
        }
        if (inputEl) inputEl.focus();
      };
      rec.onend = function () { listening = false; if (micEl) micEl.classList.remove('is-live'); };
      rec.start();
    } catch (e) {
      listening = false;
      if (micEl) micEl.classList.remove('is-live');
      note(LINES.voiceFail);
    }
  }
  function stopListen() {
    try { if (rec) rec.abort(); } catch (e) {}
    rec = null; listening = false;
    if (micEl) micEl.classList.remove('is-live');
  }

  /* ---------------------------------------------------------------- إرشاد السكون */
  var lastAct = Date.now(), idleGuide = {}, idleTicker = null;
  function noteActivity() { lastAct = Date.now(); }
  function idleLine(v) {
    return v === 'tasks' ? LINES.idleTasks : v === 'muslim' ? LINES.idleMuslim : v === 'ambience' ? LINES.idleAmbience : v === 'settings' ? LINES.idleSettings : LINES.idleFocus;
  }
  // لو المستخدم قعد ٣٠ ثانية من غير أي فعل، إيمو يشاور على أهم زرار في الشاشة ويقول سطر واحد.
  // مرة كل ٣ دقايق للشاشة الواحدة، ومش بيقاطع لو فيه فقاعة أو لوحة أو إشارة شغالة.
  function idleTick() {
    idleTicker = setTimeout(idleTick, 5000);
    if (!enabled || !booted || gated) return;
    if (h('running', false)) return;
    if (pointing || walking) return;
    if (panelEl && panelEl.classList.contains('is-on')) return;
    if (bubbleEl && bubbleEl.classList.contains('is-on')) return;
    if (document.visibilityState === 'hidden') return;
    if (Date.now() - lastAct < 30000) return;
    var v = h('view', 'focus');
    if (idleGuide[v] && Date.now() - idleGuide[v] < 180000) return;
    var g = guideFor(v);
    if (!g || !g.sel) return;
    idleGuide[v] = Date.now();
    pointTo(g.sel, idleLine(v), { speak: false });
  }

  /* ---------------------------------------------------------------- التشخيص */
  var diagEl = null, diagTextEl = null, DIAGNOTE = '', cacheName = '؟';

  function reduceMotion() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return '؟'; }
  }

  function diagText() {
    var out = [];
    var host = getHost();
    out.push('إيمو ' + VERSION + ' · التطبيق ' + ((host && host.build) || '؟') + ' · الكاش ' + cacheName);
    out.push('emo.js اتحمّل: ' + (window.FFEmo ? 'أيوه' : 'لأ') + ' · الطبقة في الصفحة: ' + (document.getElementById('ff-emo-layer') ? 'أيوه' : 'لأ'));
    var e = emoEl;
    if (e) {
      var cs = null;
      try { cs = getComputedStyle(e); } catch (err) {}
      var r = e.getBoundingClientRect();
      out.push('العنصر: ' + e.offsetWidth + '×' + e.offsetHeight + ' · على الشاشة ' + Math.round(r.left) + ',' + Math.round(r.top) + ' · ' + Math.round(r.width) + '×' + Math.round(r.height));
      if (cs) out.push('display=' + cs.display + ' opacity=' + cs.opacity + ' visibility=' + cs.visibility);
      out.push('transform=' + String(cs && cs.transform || '').slice(0, 70));
      out.push('الرسم جاهز: ' + e.classList.contains('is-ready') + ' · بيمشي دلوقتي: ' + (walking ? 'أيوه' : 'لأ') + ' · بيشاور: ' + (pointing ? 'أيوه' : 'لأ'));
    } else {
      out.push('العنصر: مش موجود في الصفحة');
    }
    out.push('الشكل/الحجم/الصوت: ' + shape + ' / ' + size + ' / ' + voice + ' · إيمو مفعّل: ' + (enabled ? 'أيوه' : 'لأ'));
    out.push('آخر حركة: قبل ' + Math.round((Date.now() - lastMoveAt) / 1000) + ' ثانية · مكانه: ' + Math.round(pos.x) + ',' + Math.round(pos.y));
    out.push('المؤقّت الداخلي: ' + (walkTimer ? 'شغال' : 'واقف') + ' · نبضات المشي=' + WALK_TICKS + ' · عدد الحركات=' + MOVE_COUNT + ' · الحركة الجاية بعد ' + (idleTimer ? 'مجدولة' : 'مش مجدولة'));
    out.push('مثبّت في مكانه (سحبته بإيدك): ' + (pinned() ? 'أيوه — مابيتحركش لوحده' : 'لأ — بيتحرك لوحده'));
    out.push('المواضع: ' + (POSLOG.length ? POSLOG.map(function (q) { return q.s + 's ' + q.x + ',' + q.y + (q.tag ? ' ' + q.tag : ''); }).join(' | ') : 'مفيش'));
    out.push('الصوت: ctx=' + (AUDIO.ctx ? AUDIO.ctx.state : 'مفيش') + ' · اتفتح=' + (AUDIO.unlocked ? 'أيوه' : 'لأ') + ' · محاولات=' + AUDIO.attempts + ' · نجح=' + AUDIO.ok);
    if (AUDIO.lastErr) out.push('آخر خطأ صوت: ' + AUDIO.lastErr);
    out.push('كلام: صوت إيمو=' + (settings().voiceOn ? 'مفتوح' : 'مقفول') + ' · التطبيق صامت=' + (h('silent', false) ? 'أيوه (إيمو بيسكت)' : 'لأ') + ' · نطق=' + TTS.ok + '/' + (TTS.ok + TTS.fail));
    if (TTS.lastErr) out.push('آخر سبب للسكوت: ' + TTS.lastErr);
    out.push('reduce-motion=' + reduceMotion() + ' · الصفحة مخفية=' + document.hidden + ' · الشاشة ' + window.innerWidth + '×' + window.innerHeight + ' dpr=' + (window.devicePixelRatio || 1));
    out.push('UA: ' + String(navigator.userAgent || '').slice(0, 160));
    out.push('أخطاء JS (' + ERRORS.length + '):' + (ERRORS.length ? '' : ' مفيش'));
    for (var i = 0; i < ERRORS.length; i++) out.push('  ' + ERRORS[i].t + ' [' + ERRORS[i].where + '] ' + ERRORS[i].msg);
    if (DIAGNOTE) out.push('آخر اختبار: ' + DIAGNOTE);
    return out.join('\n');
  }

  function renderDiag() {
    try {
      if (diagTextEl) diagTextEl.textContent = diagText();
    } catch (e) { pushErr('renderDiag', e); }
  }

  function diagMove() {
    try {
      var a = area();
      var x0 = pos.x, y0 = pos.y;
      var tx = clamp(pos.x + (pos.x < (window.innerWidth || 360) / 2 ? 70 : -70), a.minX, a.maxX);
      var ty = clamp(pos.y - 50, a.minY, a.maxY);
      DIAGNOTE = 'بيتحرك…';
      renderDiag();
      walkTo(tx, ty, function () {
        DIAGNOTE = 'اتحرك من ' + Math.round(x0) + ',' + Math.round(y0) + ' لـ ' + Math.round(pos.x) + ',' + Math.round(pos.y);
        renderDiag();
      });
    } catch (e) {
      DIAGNOTE = 'فشل التحريك: ' + String((e && e.message) || e);
      pushErr('diagMove', e);
      renderDiag();
    }
  }

  function diagVoice() {
    try {
      unlockAudio();
      var before = AUDIO.ok;
      playVoice('hello', true);
      DIAGNOTE = 'بيجرّب الصوت…';
      renderDiag();
      setTimeout(function () {
        DIAGNOTE = AUDIO.ok > before
          ? 'الصوت اتشغل (' + AUDIO.ok + '/' + AUDIO.attempts + ')'
          : ('الصوت فشل: ' + (AUDIO.lastErr || 'مفيش استجابة') + ' (' + AUDIO.ok + '/' + AUDIO.attempts + ')');
        renderDiag();
      }, 1200);
    } catch (e) {
      DIAGNOTE = 'فشل الصوت: ' + String((e && e.message) || e);
      pushErr('diagVoice', e);
      renderDiag();
    }
  }

  function buildDiag() {
    diagEl = el('div', 'ff-emo-diag', layer);
    diagEl.innerHTML = '<div class="ff-emo-diag-head"><strong>تشخيص إيمو</strong>' +
      '<button class="ff-emo-diag-x" type="button" data-diag="close" aria-label="إغلاق">✕</button></div>' +
      '<pre class="ff-emo-diag-text" dir="auto"></pre>' +
      '<div class="ff-emo-diag-actions">' +
      '<button class="ff-emo-btn" type="button" data-diag="move">حرّكه الآن</button>' +
      '<button class="ff-emo-btn" type="button" data-diag="voice">جرّب الصوت</button>' +
      '<button class="ff-emo-btn" type="button" data-diag="refresh">تحديث</button>' +
      '</div>' +
      '<p class="ff-emo-diag-hint">صوّر الشاشة دي وابعتها لو فيه حاجة مش شغالة.</p>';
    diagTextEl = diagEl.querySelector('.ff-emo-diag-text');
    diagEl.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-diag]');
      if (!b) return;
      var act = b.dataset.diag;
      if (act === 'close') diagEl.classList.remove('is-on');
      else if (act === 'move') diagMove();
      else if (act === 'voice') diagVoice();
      else renderDiag();
    });
    try {
      if (window.caches && caches.keys) {
        caches.keys().then(function (ks) {
          cacheName = (ks || []).filter(function (k) { return k.indexOf('focus-flow') === 0; }).join(',') || 'مفيش';
          renderDiag();
        }).catch(function () {});
      }
    } catch (e) {}
  }

  function diag() {
    try {
      if (!layer) return false;
      if (!diagEl) buildDiag();
      if (layer) layer.style.display = '';
      renderDiag();
      diagEl.classList.add('is-on');
      diagEl.style.display = '';
      return true;
    } catch (e) {
      pushErr('diag', e);
      return false;
    }
  }

  /* ---------------------------------------------------------------- التركيب */
  function build() {
    layer = el('div', 'ff-emo-layer');
    layer.id = 'ff-emo-layer';

    emoEl = el('div', 'ff-emo', layer);
    emoEl.setAttribute('aria-hidden', 'false');
    shadowEl = el('div', 'ff-emo-shadow', emoEl);
    stageEl = el('div', 'ff-emo-stage', emoEl);
    hitEl = el('button', 'ff-emo-hit', emoEl);
    hitEl.type = 'button';
    hitEl.setAttribute('aria-label', 'إيمو — اضغط للأوامر، أو اسحبه بإيدك');
    hitEl.addEventListener('click', function (ev) {
      ev.preventDefault();
      if (Date.now() - dragEndedAt < 450) return; // ده آخر سحب، مش لمسة
      openPanel();
    });
    hitEl.addEventListener('pointerdown', onDragStart);
    hitEl.addEventListener('pointermove', onDragMove);
    hitEl.addEventListener('pointerup', onDragEnd);
    hitEl.addEventListener('pointercancel', onDragEnd);

    bubbleEl = el('div', 'ff-emo-bubble', layer);
    bubbleEl.setAttribute('role', 'status');
    bubbleEl.setAttribute('aria-live', 'polite');

    ringEl = el('div', 'ff-emo-ring', layer);

    var svgNS = 'http://www.w3.org/2000/svg';
    arrowEl = document.createElementNS(svgNS, 'svg');
    arrowEl.setAttribute('class', 'ff-emo-arrow');
    arrowEl.setAttribute('viewBox', '0 0 ' + (window.innerWidth || 360) + ' ' + (window.innerHeight || 640));
    var defs = document.createElementNS(svgNS, 'defs');
    var marker = document.createElementNS(svgNS, 'marker');
    marker.setAttribute('id', 'ff-emo-head');
    marker.setAttribute('markerWidth', '10');
    marker.setAttribute('markerHeight', '10');
    marker.setAttribute('refX', '7');
    marker.setAttribute('refY', '3');
    marker.setAttribute('orient', 'auto');
    var poly = document.createElementNS(svgNS, 'polygon');
    poly.setAttribute('points', '0,0 7,3 0,6');
    poly.setAttribute('fill', 'rgba(223,184,91,.95)');
    marker.appendChild(poly);
    defs.appendChild(marker);
    arrowEl.appendChild(defs);
    arrowPath = document.createElementNS(svgNS, 'path');
    arrowPath.setAttribute('class', 'ff-emo-arrow-line');
    arrowPath.setAttribute('marker-end', 'url(#ff-emo-head)');
    arrowEl.appendChild(arrowPath);
    layer.appendChild(arrowEl);

    document.body.appendChild(layer);
    buildPanel();
    buildCharacter();
    restorePos();
    loopsOn = true;
    scheduleBlink();
    scheduleIdle();
    ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(function (ev) {
      document.addEventListener(ev, noteActivity, { passive: true, capture: true });
    });
    // أول لمسة من المستخدم بتفتح الصوت (autoplay policy)
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
      document.addEventListener(ev, unlockAudio, { passive: true, capture: true });
    });
    setInterval(watchdog, 10000);
    idleTicker = setTimeout(idleTick, 5000);

    window.addEventListener('resize', function () {
      measure();
      if (arrowEl) arrowEl.setAttribute('viewBox', '0 0 ' + (window.innerWidth || 360) + ' ' + (window.innerHeight || 640));
      setPos(pos.x, pos.y);
      if (pointing) { var r = ringRect(); if (r) drawRing(r); }
    }, { passive: true });
    window.addEventListener('scroll', function () {
      if (pointing) { var r = ringRect(); if (r) drawRing(r); }
      if (bubbleEl && bubbleEl.classList.contains('is-on')) placeBubble();
    }, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { clearTimeout(idleTimer); clearTimeout(blinkTimer); scheduleIdle(); scheduleBlink(); }
    });
  }

  function applySettings() {
    var st = settings();
    enabled = st.on;
    voice = st.voice;
    if (layer) layer.style.display = enabled ? '' : 'none';
    if (!enabled) { closePanel(); clearPoint(false); stopWalk(); }
    var changed = false;
    if (SHAPES[st.shape] && st.shape !== shape) { shape = st.shape; changed = true; }
    if (st.size !== size) { size = st.size; changed = true; }
    if (changed) { measure(); buildCharacter(); }
  }

  function onAppRender() {
    if (!booted) { return; }
    if (diagEl && diagEl.classList.contains('is-on')) return;
    var v = h('view', 'focus');
    var wasGated = gated;
    gated = h('gated', false) === true;
    if (gated) { if (layer) layer.style.display = 'none'; return; }
    applySettings();
    if (!enabled) return;
    if (layer) layer.style.display = '';
    if (v !== currentView) { currentView = v; clearPoint(false); }
    if (wasGated && !gated) { setPos(pos.x, pos.y); }
  }

  /* ---------------------------------------------------------------- أول تشغيل */
  function firstRunGuide() {
    if (!enabled || gated) return;
    if (h('running', false)) return;
    var today = new Date().toDateString();
    if (store(GUIDE_KEY) === today) return;
    store(GUIDE_KEY, today);
    setTimeout(function () {
      if (!enabled || h('running', false)) return;
      pointTo('.timer-panel [data-action="timer-toggle"], [data-action="timer-toggle"]', LINES.guideStart, { voice: 'hello' });
    }, 1600);
  }

  function boot() {
    if (booted) return;
    getHost();
    var st = settings();
    shape = st.shape;
    voice = st.voice;
    size = st.size;
    enabled = st.on;
    build();
    booted = true;
    gated = h('gated', false) === true;
    currentView = h('view', 'focus');
    applySettings();
    if (gated) { layer.style.display = 'none'; return; }
    firstRunGuide();
  }

  /* ---------------------------------------------------------------- الواجهة */
  var api = {
    __v: VERSION,
    pointTo: function (target, text) { try { return pointTo(target, text); } catch (e) { return false; } },
    say: function (text) { try { say(text); } catch (e) {} },
    clear: function () { try { clearPoint(false); } catch (e) {} },
    open: function () { try { openPanel(); } catch (e) {} },
    close: function () { try { closePanel(); } catch (e) {} },
    hide: function () { try { if (layer) layer.style.display = 'none'; clearPoint(false); closePanel(); } catch (e) {} },
    show: function () { try { if (layer) layer.style.display = ''; } catch (e) {} },
    command: function (text) { try { return runCommand(text); } catch (e) { return { ok: false }; } },    parse: function (text) { try { return matchIntent(text); } catch (e) { return null; } },
    shapes: SHAPE_IDS.slice(),
    diag: function () { try { return diag(); } catch (e) { return false; } },
    testVoice: function () { try { unlockAudio(); return playVoice('hello', true); } catch (e) { return false; } },
    testMove: function () { try { doMove(); return true; } catch (e) { return false; } },
    // v157: بعد ما هو يسحبه، إيمو بيقف مكانه (ده اللي طلبه). الحالة دي بتظهر في
    // التشخيص وفي كارت الإعدادات، وينفع يلغيها لو عايزه يتحرك لوحده تاني.
    isPinned: function () { try { return pinned(); } catch (e) { return false; } },
    setPinned: function (v) {
      try {
        setPinned(!!v);
        if (v) { clearTimeout(idleTimer); idleTimer = null; }
        else { lastMoveAt = Date.now(); scheduleIdle(); }
        return true;
      } catch (e) { return false; }
    },
    onAppRender: function () { try { onAppRender(); } catch (e) {} }
  };
  window.FFEmo = api;
  window.emo = api;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(boot, 60); });
  else setTimeout(boot, 60);
})();
