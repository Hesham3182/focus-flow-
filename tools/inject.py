import io, os, shutil, sys

# v118 fixes, applied to app.js in BOTH builds (site and APK) so they behave the same:
#  1. the Android bridge scheduled the timer-end alarm on its own 20s tick, so a
#     session started and locked inside that window never got an alarm, and a paused
#     session kept the old one -> poke it whenever the timer changes;
#  2. a local change that had not been uploaded yet was overwritten by the cloud copy
#     as soon as the connection came back -> pending local wins until it lands;
#  3. the Android back button closed the app from any page -> it returns to the timer
#     page (the shell calls window.__ffBack).
V118 = [
    (
        "  function beginTimer(){",
        """  // v118: the native bridge scheduled the timer-end alarm on its own 20s tick, so a
  // session started and locked inside that window never got an alarm at all, and a
  // paused session kept the old one. Poke it whenever the timer changes.
  var ffPokeTimer = null;
  function ffNativePoke() {
    if (ffPokeTimer) { clearTimeout(ffPokeTimer); ffPokeTimer = null; }
    try { if (window.__ffNativeSync) window.__ffNativeSync(); } catch (e) {}
  }
  function ffNativePokeSoon() {
    if (ffPokeTimer) return;
    ffPokeTimer = setTimeout(function () { ffPokeTimer = null; ffNativePoke(); }, 300);
  }
  // v118: the Android back button used to close the app from any page.
  window.__ffBack = function () {
    try {
      if (typeof tzArrange !== 'undefined' && tzArrange) { tzArrange = false; render(); return true; }
      if (activeView !== 'focus') { activeView = 'focus'; try { render(); } catch (e) {} return true; }
    } catch (e) {}
    return false;
  };
  function beginTimer(){""",
        1,
    ),
    (
        "updateSalawatTimer();persist();render();startTicker();}",
        "updateSalawatTimer();persist();ffNativePoke();render();startTicker();}",
        4,
    ),
    (
        "    schedulePush();\n    try { pushAuto(); } catch (e) {}\n  }",
        "    schedulePush();\n    try { pushAuto(); } catch (e) {}\n    ffNativePokeSoon();\n  }",
        1,
    ),
    (
        "    const stamp=Math.max(Date.now(),(Number(syncLastRemote)||0)+1);\n    syncRef.set({...payload,updatedAt:stamp,device:syncDeviceId()},{merge:true})\n      .catch(",
        """    const stamp=Math.max(Date.now(),(Number(syncLastRemote)||0)+1);
    // v118: remember that a local change is still on its way up, so a snapshot from
    // the cloud cannot overwrite it before it lands.
    try{ lsSet('ff.syncDirty','1'); lsSet('ff.syncStamp',String(stamp)); }catch(e){}
    syncRef.set({...payload,updatedAt:stamp,device:syncDeviceId()},{merge:true})
      .then(()=>{ try{ if(lsGet('ff.syncStamp')===String(stamp)) lsSet('ff.syncDirty','0'); }catch(e){} })
      .catch(""",
        1,
    ),
    (
        "    const stamp=Number(remote.updatedAt)||0;\n    if(stamp<=syncLastRemote)return;",
        """    const stamp=Number(remote.updatedAt)||0;
    if(stamp<=syncLastRemote)return;
    // v118: a local change that has not been uploaded yet wins over the cloud copy.
    // Before this, anything changed offline was replaced by the old cloud value as
    // soon as the connection came back.
    let ffKeepLocal=false, ffMine=0;
    try{ ffKeepLocal = lsGet('ff.syncDirty')==='1'; ffMine = Number(lsGet('ff.syncStamp')||0)||0; }catch(e){}
    ffKeepLocal = ffKeepLocal && ffMine > stamp;""",
        1,
    ),
    (
        "      else state[k]=remote[k];\n    }",
        "      else if(!ffKeepLocal) state[k]=remote[k];\n    }",
        1,
    ),
    (
        "    syncLastHash=syncHash(syncPayload());\n    syncApplying=false;",
        "    syncLastHash=ffKeepLocal?'':syncHash(syncPayload());\n    syncApplying=false;\n    if(ffKeepLocal){ try{ syncLastRemote=Math.max(syncLastRemote,ffMine); pushSync(); }catch(e){} }",
        1,
    ),
]


# v119: Emo sees the real week (the timetable he imported from Google Calendar) and
# his study rules, the exam field starts filled instead of empty, and the plan screen
# says so when there are no lessons to plan around.
V119 = [
    (
        "  function aiPlanPrompt(req) {",
        """  // v119: the timetable week runs Saturday first, so a JS weekday maps to
  // (getDay()+1)%7. Getting this wrong would plan around the wrong day's lessons.
  function aiTtIndex(date) { return (new Date(date).getDay() + 1) % 7; }
  function aiTtItems(dayIndex) {
    const days = ttDays();
    const items = (days[dayIndex] && days[dayIndex].items) ? days[dayIndex].items : [];
    return items.filter(it => it && it.k === 'l' && it.a && it.b)
      .slice()
      .sort((a, b) => String(a.a).localeCompare(String(b.a)));
  }
  function aiLessonLines() {
    const days = ttDays();
    const out = [];
    for (let i = 0; i < 7; i++) {
      const items = aiTtItems(i);
      // the plan's week index is the JS weekday (0=الأحد .. 6=السبت), so spell it out:
      // the timetable week starts on Saturday, and a wrong mapping would plan around
      // the wrong day's lessons.
      const name = ((days[i] && days[i].ar) || '') + ' (d=' + ((i + 6) % 7) + ')';
      if (!items.length) { out.push(name + ': مفيش دروس'); continue; }
      out.push(name + ': ' + items.map(it => it.a + '-' + it.b + ' ' + ttItemName(it)).join('، '));
    }
    return out.join('\\n');
  }
  function aiTodayLessons(dateKey) {
    const items = aiTtItems(aiTtIndex(dateKey || localDateKey()));
    return items.length ? items.map(it => it.a + '-' + it.b + ' ' + ttItemName(it)).join('، ') : '';
  }
  function aiLessonCount() {
    let n = 0;
    for (let i = 0; i < 7; i++) n += aiTtItems(i).length;
    return n;
  }
  function aiTtSig() {
    const parts = [];
    for (let i = 0; i < 7; i++) parts.push(aiTtItems(i).map(it => it.a + it.b + it.n).join(','));
    return parts.join('|').slice(0, 400);
  }
  function aiPlanPrompt(req) {""",
        1,
    ),
    (
        "      `المواد، والكود اللي بين القوسين هو اللي تكتبه في s: ${subs}.`,",
        """      `المواد، والكود اللي بين القوسين هو اللي تكتبه في s: ${subs}.`,
      `دروسي في الأسبوع (مواعيد ثابتة، مش وقت مذاكرة):\\n${req.lessons || 'مفيش دروس مسجلة'}`,
      `دروسي النهاردة: ${req.todayLessons || 'مفيش'}`,
      'قواعد لازم تلتزم بيها:',
      '- ممنوع أي كتلة مذاكرة تتداخل مع وقت درس.',
      '- قبل كل درس، حط كتلة مراجعة قصيرة (١٥ لـ ٣٠ دقيقة) لنفس المادة، في نفس اليوم أو اليوم اللي قبله.',
      '- اليوم اللي فيه دروس كتير يبقى مذاكرته أخف، واليوم اللي فيه دروس قليلة يبقى أطول.',
      '- المادة التقيلة (الفيزياء لو موجودة في موادك) حطها في الأيام الخفيفة وبجلسات أطول.',
      '- كل ٧ أيام حط يوم لمراجعة التراكمات اللي فاتت بدل مواد جديدة.',""",
        1,
    ),
    (
        "    const req = { exam: p.exam, start: p.start, daily: p.daily, wake: p.wake || '07:00', sleep: p.sleep || '23:00', today: p.today || p.daily, subjects: p.subjects.map(id => [id, aiSubjectPlain(id)]) };",
        "    const req = { exam: p.exam, start: p.start, daily: p.daily, wake: p.wake || '07:00', sleep: p.sleep || '23:00', today: p.today || p.daily, subjects: p.subjects.map(id => [id, aiSubjectPlain(id)]), lessons: aiLessonLines(), todayLessons: aiTodayLessons(), ttSig: aiTtSig() };",
        1,
    ),
    (
        "    return [req.exam, req.start, req.daily, req.wake, req.sleep, req.today, req.subjects.map(x => x[0]).join('|')].join('#');",
        "    return [req.exam, req.start, req.daily, req.wake, req.sleep, req.today, req.subjects.map(x => x[0]).join('|'), req.ttSig || ''].join('#');",
        1,
    ),
    (
        """value="${planOk(p) ? p.exam : ''}"/>""",
        """dir="ltr" value="${planOk(p) ? p.exam : localDateKey(new Date(Date.now() + 30 * 86400000))}"/>""",
        1,
    ),
    (
        '''<div class="plan-form-actions"><button class="solid-button" type="submit">${icon('check')}${planOk(p) ? t('planUpdate') : t('planMake')}''',
        '''${aiLessonCount() ? "" : `<small class="plan-daily-note plan-tt-note">${isAr() ? "مفيش دروس في جدولك، فإيمو هيوزّع المواد على الوقت الفاضي بس. استورد دروسك من جوجل كالندر (الجدول ← استيراد) وهو هيبني الخطة حوالين مواعيدها." : "No lessons in your timetable yet, so the plan only fills free time. Import them from Google Calendar (Timetable, Import) and it will plan around them."}</small>`}<div class="plan-form-actions"><button class="solid-button" type="submit">${icon('check')}${planOk(p) ? t('planUpdate') : t('planMake')}''',
        1,
    ),

    # v119: with responseSchema attached the model never converged: it hit
    # maxOutputTokens at 4096 and again at 8192 with unparseable JSON (measured), so
    # no AI plan ever reached the screen. JSON mode without the schema returned a
    # compact valid plan, and normalizeAiPlan already rejects anything off-shape.
    (
        "        responseMimeType: 'application/json',\n        responseSchema: aiPlanSchema(aiSdk.Schema)\n      }",
        "        responseMimeType: 'application/json'\n      }",
        1,
    ),
    (
        "      '12) day.date لازم يكون ' + localDateKey() + '.',",
        "      '12) day.date لازم يكون ' + localDateKey() + '.',\n      '13) خلي الخطة مختصرة: كل يوم ٢ لـ ٣ عناصر بالكتير، وguidance جملة واحدة قصيرة.',",
        1,
    ),

    # v119: measured twice against the live model - it emits the phase name, weeks
    # and guidance but drops the nested per-phase week array, and normalizeAiPlan
    # threw the whole plan away for that. So the week is asked for once at the top
    # level and used for any phase that came back without one.
    (
        "      for (const day of (Array.isArray(ph.week) ? ph.week : [])) {",
        "      for (const day of (Array.isArray(ph.week) && ph.week.length ? ph.week : (Array.isArray(raw.week) ? raw.week : []))) {",
        1,
    ),
    (
        "      '3) لكل مرحلة week واحد كـ ٧ أيام: d من 0 (الأحد) لحد 6 (السبت)، وكل يوم فيه items، وكل item فيه s (كود المادة) وm (الدقايق).',",
        "      '3) week: ٧ عناصر بالظبط، واحد لكل يوم: d من 0 (الأحد) لحد 6 (السبت)، وكل يوم فيه items، وكل item فيه s (كود المادة) وm (الدقايق).',\n      '3ب) حط week ده مرة واحدة في آخر الـJSON بره المراحل. لو حبيت تدّي كل مرحلة أسبوع مختلف، حط لكل مرحلة week كمان، لكن الأساسي هو اللي بره.',",
        1,
    ),


    # v120: a share from another app (Android ACTION_SEND, or the PWA share_target)
    # opens the app on the ambience screen: a YouTube link plays there and joins the
    # link list, an audio file link plays too, anything else is kept as a link.
    (
        "  function ytAdd(raw){",
        """  // v120: shares arrive here - from the Android intent, or from ?url=/?text= when
  // the app was opened through the PWA share_target.
  let ffShareAudio = null;
  function ffSharedList() { return Array.isArray(state.sharedLinks) ? state.sharedLinks : []; }
  function ffSharedNote() {
    if (!ffSharedList().length) return '';
    return `<small class="plan-daily-note">${isAr() ? 'دي الحاجات اللي شاركتها من تطبيقات تانية. يوتيوب بيتشغل على طول، والباقي بيتفتح من هنا.' : 'These are the things you shared from other apps. YouTube plays straight away, the rest open from here.'}</small>`;
  }
  function ffSharedRows() {
    return ffSharedList().map(item => `<div class="playlist-track"><span class="playlist-track-index">${item.kind === 'audio' ? icon('music') : icon('link')}</span><div class="playlist-track-copy"><strong>${fxEsc(item.title || item.url)}</strong><small>${fxEsc(String(item.url || '').slice(0, 70))}</small></div><div class="playlist-track-actions"><button class="playlist-play-button" type="button" data-ff-share="play" data-ff-id="${fxEsc(item.id)}" aria-label="${t('playTrack')}">${icon('play')}</button><button class="delete-task" type="button" data-ff-share="remove" data-ff-id="${fxEsc(item.id)}" aria-label="${t('remove')}">${icon('trash')}</button></div></div>`).join('');
  }
  function ffSharedPlay(id) {
    const item = ffSharedList().find(x => x.id === id);
    if (!item) return;
    try { if (ffShareAudio) { ffShareAudio.pause(); ffShareAudio = null; } } catch (e) {}
    if (item.kind === 'video') { ffVideoOverlay(item.url); return; }
    if (item.kind === 'audio') {
      try {
        ffShareAudio = new Audio(item.url);
        const p = ffShareAudio.play();
        if (p && p.catch) p.catch(() => toast(isAr() ? 'مش قادر يشغّل الرابط ده' : 'Could not play that link'));
      } catch (e) {}
      return;
    }
    try { window.open(item.url, '_blank', 'noopener'); } catch (e) {}
  }
  // v124: a share can be a FILE (content:// URI) rather than text. The plugin streams
  // it from the loopback server so the WebView can play it.
  function ffShareFile(uri, mime, title) {
    const plugin = ffMediaPlugin();
    if (!plugin || !plugin.serve) { toast(isAr() ? 'استقبال الملفات شغال في التطبيق بس' : 'File shares work in the app only'); return; }
    plugin.serve({ uri: uri }).then(function (res) {
      const url = res && res.url;
      if (!url) return;
      const isVideo = String(mime).indexOf('video') === 0;
      const isAudio = String(mime).indexOf('audio') === 0;
      const id = 'sh-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      state.sharedLinks = [...ffSharedList(), { id: id, url: url, title: title || (isAudio ? (isAr() ? 'ملف صوتي' : 'Audio') : isVideo ? (isAr() ? 'فيديو' : 'Video') : (isAr() ? 'ملف' : 'File')), kind: isVideo ? 'video' : isAudio ? 'audio' : 'link', addedAt: Date.now() }].slice(-30);
      activeView = 'ambience'; persist();
      if (isVideo) ffVideoOverlay(url);
      else if (isAudio) ffSharedPlay(id);
      render();
      toast(isAr() ? 'اتضاف في المشاركات' : 'Added to your shares');
    }).catch(function () { toast(isAr() ? 'مش قادر أفتح الملف ده' : 'Could not open that file'); });
  }
  function ffShareHandle(data) {
    const uris = [];
    try {
      if (data && data.streamUri) uris.push(String(data.streamUri));
      if (data && Array.isArray(data.streamUris)) data.streamUris.forEach(function (u) { if (u) uris.push(String(u)); });
    } catch (e) {}
    if (uris.length) {
      const mime = String((data && data.mime) || '');
      const nm = String((data && data.title) || '');
      uris.forEach(function (u) { ffShareFile(u, mime, nm); });
      return true;
    }
    const raw = String((data && (data.url || data.text || data.title)) || '').trim();
    if (!raw) return false;
    const title = String((data && data.title) || '').trim().slice(0, 120);
    // a share usually arrives as "check this out https://youtu.be/xxx", so the link
    // inside the text is what matters.
    const linkMatch = raw.match(/https?:\/\/[^\s]+/);
    const target = linkMatch ? linkMatch[0] : raw;
    const vid = ytParseId(target);
    if (vid) {
      let row = (state.ytVideos || []).find(v => v.videoId === vid);
      if (!row) {
        row = { id: 'yt-' + vid + '-' + Date.now().toString(36), videoId: vid, title, addedAt: Date.now() };
        state.ytVideos = [...(state.ytVideos || []), row];
      }
      ytActiveId = row.id; destroyYtPlayer(); activeView = 'ambience'; persist(); render();
      try { toast(isAr() ? 'اتضافت في أجواء وبتشتغل' : 'Added to ambience and playing'); } catch (e) {}
      return true;
    }
    const isAudio = /\.(mp3|m4a|aac|wav|ogg|flac|opus)([?#]|$)/i.test(target);
    // the Android intent can reach the page twice while it boots; the same link
    // within ten seconds is the same share, not a second one.
    const dup = ffSharedList().find(x => x.url === raw.slice(0, 600) && Date.now() - (Number(x.addedAt) || 0) < 10000);
    if (dup) { if (dup.kind === 'audio') ffSharedPlay(dup.id); return true; }
    const id = 'sh-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    state.sharedLinks = [...ffSharedList(), { id, url: raw.slice(0, 600), title: title || (isAudio ? (isAr() ? 'ملف صوتي' : 'Audio') : (isAr() ? 'لينك' : 'Link')), kind: isAudio ? 'audio' : 'link', addedAt: Date.now() }].slice(-30);
    activeView = 'ambience'; persist();
    if (isAudio) ffSharedPlay(id);
    render();
    try { toast(isAudio ? (isAr() ? 'بيتشتغل في أجواء واتضاف في القائمة' : 'Playing and saved to your list') : (isAr() ? 'اتضاف في قائمة اللينكات' : 'Saved to your link list')); } catch (e) {}
    return true;
  }
  window.__ffShare = function (data) { try { return ffShareHandle(data); } catch (e) { return false; } };
  function ffShareFromUrl() {
    try {
      const q = new URLSearchParams(location.search);
      const url = q.get('url') || q.get('ffurl') || '';
      const text = q.get('text') || q.get('fftext') || '';
      const title = q.get('title') || q.get('fftitle') || '';
      if (!url && !text) return false;
      try {
        const u = new URL(location.href);
        ['url', 'text', 'title', 'ffurl', 'fftext', 'fftitle'].forEach(k => u.searchParams.delete(k));
        history.replaceState(null, '', u.toString());
      } catch (e) {}
      return ffShareHandle({ url, text, title });
    } catch (e) { return false; }
  }
  function ytAdd(raw){""",
        1,
    ),
    (
        "  render();startTicker();startPrayerMonitor();",
        """  // v120: a share that arrived before the app was ready, or a PWA share_target link.
  setTimeout(function () {
    try {
      if (window.__ffPendingShare) { const pending = window.__ffPendingShare; window.__ffPendingShare = null; ffShareHandle(pending); return; }
      ffShareFromUrl();
    } catch (e) {}
  }, 900);
  try {
    root.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-ff-share]') : null;
      if (!btn) return;
      ev.preventDefault();
      const act = btn.getAttribute('data-ff-share'), id = btn.getAttribute('data-ff-id');
      if (act === 'play') ffSharedPlay(id);
      else if (act === 'remove') { state.sharedLinks = ffSharedList().filter(x => x.id !== id); persist(); render(); }
    });
  } catch (e) {}
  render();startTicker();startPrayerMonitor();""",
        1,
    ),
    (
        "${ytRows || `<div class=\"playlist-empty\">${isAr() ? 'مفيش روابط لسه.' : 'No links yet.'}</div>`}",
        "${ytRows}${ffSharedRows()}${ffSharedNote()}${(ytRows || ffSharedRows()) ? '' : `<div class=\"playlist-empty\">${isAr() ? 'مفيش روابط لسه.' : 'No links yet.'}</div>`}",
        1,
    ),


    # v120: pick several songs or videos at once from the phone, and keep them in the
    # same place the single-file import already writes to.
    (
        '<input class="audio-file-input" id="user-video-file" type="file" accept="video/*,.mp4,.m4v,.webm,.mov,.ogv" aria-label="${t(\'addVideo\')}"/>',
        '<input class="audio-file-input" id="user-video-file" type="file" multiple accept="video/*,.mp4,.m4v,.webm,.mov,.ogv" aria-label="${t(\'addVideo\')}"/>',
        1,
    ),
    (
        "    if (c.matches('#user-video-file')) { const file = (c.files || [])[0]; c.value = ''; if (file) void saveUserVideo(file); return; }",
        "    if (c.matches('#user-video-file')) { const files = Array.from(c.files || []); c.value = ''; void (async () => { for (const file of files) { try { await saveUserVideo(file); } catch (e) {} } })(); return; }",
        1,
    ),


    # v121: a banner when a newer build is published, the phone's own media library
    # (Android only), and a short "?" explaining the new bits.
    (
        "  function ytAdd(raw){",
        """  // v121: update banner. The running build comes from the APK stamp (BUILD) or the
  // web constant, the newest from the GitHub release tag. Everything is wrapped and
  // time-boxed: no network means no banner, never a frozen app.
  function ffBuildNum() {
    const raw = String((typeof BUILD !== 'undefined' && BUILD) || APP_BUILD || '');
    const m = raw.match(/(\\d+)\\.(\\d+)\\.(\\d+)/);
    return m ? Number(m[1]) * 1000000 + Number(m[2]) * 1000 + Number(m[3]) : 0;
  }
  function ffUpdateDismissed() { try { return lsGet('ff.updateSkip') || ''; } catch (e) { return ''; } }
  function ffUpdateBanner(tag) {
    try {
      if (!tag) return;
      const num = tag.match(/(\\d+)\\.(\\d+)\\.(\\d+)/);
      if (!num) return;
      const remote = Number(num[1]) * 1000000 + Number(num[2]) * 1000 + Number(num[3]);
      if (!(remote > ffBuildNum())) return;
      if (ffUpdateDismissed() === tag) return;
      if (document.getElementById('ff-update-bar')) return;
      const bar = document.createElement('div');
      bar.id = 'ff-update-bar';
      bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;left:10px;right:10px;bottom:74px;z-index:9999;background:#12251c;border:1px solid #2f7a58;border-radius:16px;padding:12px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.45);font-family:inherit';
      bar.innerHTML = '<div style="flex:1;min-width:0"><strong style="display:block;font-size:14px;color:#e8f5ee">' + (isAr() ? 'فيه تحديث جديد' : 'A new update is ready') + '</strong><span style="font-size:11.5px;color:#9fc7b3">' + fxEsc(tag.replace('apk-', 'v')) + (isAr() ? ' · بيتثبت فوق القديم من غير ما تمسح حاجة' : ' · installs over the old one') + '</span></div>'
        + '<button type="button" id="ff-update-go" style="background:#2f7a58;color:#fff;border:0;border-radius:11px;padding:9px 13px;font-size:13px;font-weight:700">' + (isAr() ? 'حمّل التحديث' : 'Get it') + '</button>'
        + '<button type="button" id="ff-update-x" aria-label="' + (isAr() ? 'إخفاء' : 'Dismiss') + '" style="background:transparent;border:0;color:#9fc7b3;font-size:20px;line-height:1;padding:2px 4px">×</button>';
      document.body.appendChild(bar);
      const go = bar.querySelector('#ff-update-go');
      const x = bar.querySelector('#ff-update-x');
      if (go) go.addEventListener('click', function (ev) {
        ev.preventDefault();
        try {
          const plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FFUpdate) || null;
          if (plugin && plugin.install) { plugin.install({ url: 'https://github.com/Hesham3182/focus-flow-/releases/download/apk-latest/focus-flow.apk' }); toast(isAr() ? 'بنزّل التحديث…' : 'Downloading the update…'); return; }
          const w = window.open('https://github.com/Hesham3182/focus-flow-/releases/latest', '_blank', 'noopener');
          if (!w) location.href = 'https://github.com/Hesham3182/focus-flow-/releases/latest';
        } catch (e) {}
      });
      if (x) x.addEventListener('click', function (ev) {
        ev.preventDefault();
        try { lsSet('ff.updateSkip', tag); } catch (e) {}
        bar.remove();
      });
    } catch (e) {}
  }
  function ffUpdateCheck() {
    try {
      let cached = null;
      try { cached = JSON.parse(lsGet('ff.updateCheck') || 'null'); } catch (e) {}
      if (cached && cached.tag && Date.now() - (Number(cached.at) || 0) < 6 * 3600 * 1000) { ffUpdateBanner(cached.tag); return; }
      const ac = new AbortController();
      const to = setTimeout(function () { try { ac.abort(); } catch (e) {} }, 6000);
      fetch('https://api.github.com/repos/Hesham3182/focus-flow-/releases/latest', { signal: ac.signal, cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          clearTimeout(to);
          const tag = j && j.tag_name ? String(j.tag_name) : '';
          if (!tag) return;
          try { lsSet('ff.updateCheck', JSON.stringify({ at: Date.now(), tag: tag })); } catch (e) {}
          ffUpdateBanner(tag);
        })
        .catch(function () { clearTimeout(to); });
    } catch (e) {}
  }
  // v121: the phone's own library, Android only. The plugin streams the file from a
  // loopback server because a WebView cannot open a content:// URI.
  let ffMediaItems = null, ffMediaBusy = false;
  function ffMediaPlugin() {
    try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FFMedia) || null; } catch (e) { return null; }
  }
  function ffMediaRows() {
    if (!ffMediaItems) return `<div class="playlist-empty">${isAr() ? 'اضغط «افحص مكتبة الموبايل» تجيب أغانيك وفيديوهاتك.' : 'Tap scan to bring your songs and videos.'}</div>`;
    if (!ffMediaItems.length) return `<div class="playlist-empty">${isAr() ? 'مفيش حاجة في مكتبة الموبايل.' : 'Nothing in the phone library.'}</div>`;
    return ffMediaItems.slice(0, 300).map(function (it, i) {
      const mins = Math.round((Number(it.duration) || 0) / 60000);
      return `<div class="playlist-track"><span class="playlist-track-index">${i + 1}</span><div class="playlist-track-copy"><strong>${fxEsc(it.name || '')}</strong><small>${fxEsc(it.artist || (it.kind === 'video' ? (isAr() ? 'فيديو' : 'Video') : (isAr() ? 'صوت' : 'Audio')))}${mins ? ' · ' + mins + (isAr() ? ' د' : ' min') : ''}</small></div><div class="playlist-track-actions"><button class="playlist-play-button" type="button" data-ff-media="${fxEsc(String(it.id))}" data-ff-kind="${fxEsc(it.kind || 'audio')}">${icon('play')}</button></div></div>`;
    }).join('');
  }
  // v122: one "?" that lists everything new, in plain Egyptian Arabic, two lines each.
  function ffHelpRows() {
    return isAr() ? [
      ['المشاركة', 'لو شاركت أغنية أو لينك من يوتيوب أو أي تطبيق، فوكس فلو هيظهر في قائمة المشاركة. يوتيوب بيتشغل على طول ويتضاف في قايمة اللينكات.'],
      ['مكتبة الموبايل', 'زرار «افحص مكتبة الموبايل» بيجيب أغانيك وفيديوهاتك من تليفونك. أول مرة هيطلب صلاحية، اقبلها.'],
      ['التحديث', 'لما ننزل نسخة جديدة هيظهر شريط تحت. دوس «حمّل التحديث» وهو بيتثبت فوق القديم من غير ما تمسح حاجة.'],
      ['الملفات', '«أضف ملفات صوت» أو «أضف فيديو» بياخدوا أكتر من ملف مرة واحدة، وبيتشغلوا من جوه التطبيق.'],
      ['إيمو', 'خطة المذاكرة بتتولد من دروسك ومواعيدها وتاريخ الامتحان. لو الجدول فاضي، استورد دروسك من جوجل كالندر.']
    ] : [
      ['Sharing', 'Share a song or a link from YouTube or any app and FOCUS FLOW shows up in the share sheet. YouTube plays straight away and joins your links.'],
      ['Phone library', 'The scan button brings your own songs and videos in. It asks for permission the first time.'],
      ['Updates', 'When a newer build is out a bar appears at the bottom. Tap it and it installs over the old one.'],
      ['Files', 'The add buttons take several files at once, and they play inside the app.'],
      ['IMO', 'Your study plan is built from your lessons and exam date. Import your timetable from Google Calendar first.']
    ];
  }
  function ffHelpOpen() {
    try {
      if (document.getElementById('ff-help-box')) return;
      const box = document.createElement('div');
      box.id = 'ff-help-box';
      box.style.cssText = 'position:fixed;inset:0;z-index:10001;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:16px';
      const rows = ffHelpRows().map(function (r) {
        return '<div style="margin:0 0 12px"><strong style="display:block;color:#e8f5ee;font-size:14px;margin-bottom:3px">' + fxEsc(r[0]) + '</strong><span style="color:#9fc7b3;font-size:12.5px;line-height:1.7">' + fxEsc(r[1]) + '</span></div>';
      }).join('');
      box.innerHTML = '<div style="background:#12251c;border:1px solid #2f7a58;border-radius:18px;padding:18px;max-width:420px;width:100%;max-height:80vh;overflow:auto">'
        + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px"><strong style="color:#fff;font-size:16px">' + (isAr() ? 'الجديد في التطبيق' : 'What is new') + '</strong>'
        + '<button type="button" id="ff-help-x" style="background:transparent;border:0;color:#9fc7b3;font-size:22px;line-height:1">×</button></div>'
        + rows + '</div>';
      document.body.appendChild(box);
      box.querySelector('#ff-help-x').addEventListener('click', function () { box.remove(); });
      box.addEventListener('click', function (ev) { if (ev.target === box) box.remove(); });
    } catch (e) {}
  }
  function ffMediaCard() {
    const has = !!ffMediaPlugin();
    return `<section class="panel content-panel pl-media-panel"><div class="section-title-row"><div><h2>${isAr() ? 'مكتبة الموبايل' : 'Phone library'}</h2><p>${isAr() ? 'أغانيك وفيديوهاتك اللي على تليفونك، من غير ما تختار ملف ملف.' : 'The songs and videos on your phone, without picking files one by one.'}</p></div><button class="icon-button" type="button" data-ff-help="1" aria-label="${isAr() ? 'إيه الجديد' : 'What is new'}" title="${isAr() ? 'إيه الجديد' : 'What is new'}" style="margin-inline-start:auto">؟</button><span class="card-icon">${icon('music')}</span></div><div class="ambience-playlist-head"><button class="solid-button" type="button" data-ff-media-scan="1">${icon('refresh')}${isAr() ? 'افحص مكتبة الموبايل' : 'Scan the phone'}</button></div><div class="playlist-track-list" id="ff-media-list">${ffMediaRows()}</div><small class="plan-daily-note">${isAr() ? 'لو الزرار مش موجود يبقى إنت على الموقع: المتصفح مش بيسمح بمسح مكتبة الموبايل، استخدم «أضف ملفات صوت» تحت.' : 'On the website the browser cannot scan your library; use the add-files button instead.'}</small>${has ? '' : ''}</section>`;
  }
  function ffMediaRender() {
    const box = document.getElementById('ff-media-list');
    if (box) box.innerHTML = ffMediaRows();
  }
  function ffMediaScan() {
    const plugin = ffMediaPlugin();
    if (!plugin || !plugin.list) { toast(isAr() ? 'مسح المكتبة شغال في التطبيق بس' : 'Library scan works in the app only'); return; }
    if (ffMediaBusy) return;
    ffMediaBusy = true;
    const go = function () {
      plugin.list().then(function (res) {
        ffMediaItems = (res && res.items) || [];
        ffMediaBusy = false;
        ffMediaRender();
        const err = (res && res.err) ? String(res.err) : '';
        if (!ffMediaItems.length) {
          toast(isAr() ? ('المكتبة فاضية' + (err ? ' — ' + err : ' — يمكن الصلاحية لسه مش ممنوحة')) : ('Library empty' + (err ? ' - ' + err : ' - permission may not be granted')));
        } else {
          toast(isAr() ? ('لقيت ' + ffMediaItems.length + ' ملف') : ('Found ' + ffMediaItems.length));
        }
      }).catch(function (e) { ffMediaBusy = false; toast(isAr() ? 'مش قادر أقرا المكتبة' : 'Could not read the library'); });
    };
    try {
      if (plugin.requestAccess) {
        plugin.requestAccess().then(function (r) { if (r && r.granted === false) { ffMediaBusy = false; toast(isAr() ? 'محتاج صلاحية قراءة الميديا' : 'Media permission is needed'); return; } go(); })
          .catch(function () { go(); });
      } else { go(); }
    } catch (e) { ffMediaBusy = false; }
  }
  function ffMediaPlay(id, kind) {
    const plugin = ffMediaPlugin();
    if (!plugin || !plugin.open) return;
    plugin.open({ id: Number(id), kind: kind || 'audio' }).then(function (res) {
      const url = res && res.url;
      if (!url) return;
      if ((kind || 'audio') === 'video') { ffVideoOverlay(url); return; }
      try {
        if (ffShareAudio) { ffShareAudio.pause(); ffShareAudio = null; }
        ffShareAudio = new Audio(url);
        const p = ffShareAudio.play();
        if (p && p.catch) p.catch(function () { toast(isAr() ? 'مش قادر يشغّل الملف' : 'Could not play that file'); });
      } catch (e) {}
    }).catch(function () {});
  }
  function ffVideoOverlay(url) {
    try {
      let box = document.getElementById('ff-video-box');
      if (!box) {
        box = document.createElement('div');
        box.id = 'ff-video-box';
        box.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.92);display:flex;align-items:center;justify-content:center';
        box.innerHTML = '<video id="ff-video-el" controls playsinline style="width:100%;max-height:100%"></video><button type="button" id="ff-video-x" style="position:absolute;top:14px;inset-inline-end:14px;background:#000a;color:#fff;border:0;border-radius:50%;width:38px;height:38px;font-size:22px">×</button>';
        document.body.appendChild(box);
        box.querySelector('#ff-video-x').addEventListener('click', function () {
          const v = box.querySelector('#ff-video-el');
          try { v.pause(); v.src = ''; } catch (e) {}
          box.remove();
        });
      }
      const v = box.querySelector('#ff-video-el');
      v.src = url;
      v.play().catch(function () {});
    } catch (e) {}
  }
  function ytAdd(raw){""",
        1,
    ),
    (
        "${fxCard('ambience','library',libraryCard)}",
        "${fxCard('ambience','media',ffMediaCard())}${fxCard('ambience','library',libraryCard)}",
        1,
    ),
    (
        "  render();startTicker();startPrayerMonitor();",
        """  setTimeout(ffUpdateCheck, 3500);
  try {
    root.addEventListener('click', function (ev) {
      const helpBtn = ev.target && ev.target.closest ? ev.target.closest('[data-ff-help]') : null;
      if (helpBtn) { ev.preventDefault(); ffHelpOpen(); return; }
      const scan = ev.target && ev.target.closest ? ev.target.closest('[data-ff-media-scan]') : null;
      if (scan) { ev.preventDefault(); ffMediaScan(); return; }
      const play = ev.target && ev.target.closest ? ev.target.closest('[data-ff-media]') : null;
      if (play) { ev.preventDefault(); ffMediaPlay(play.getAttribute('data-ff-media'), play.getAttribute('data-ff-kind')); return; }
    });
  } catch (e) {}
  render();startTicker();startPrayerMonitor();""",
        1,
    ),


    # v123: the prayer page could stay empty for the whole day after a single failed
    # request: one attempt marked the day as tried, and the page refused to try again.
    # Now it retries, falls back to the last good times, says what happened, and the
    # location is saved by itself and refreshed once a month.
    (
        "    prayerFetchBusy=true; prayerLoadError=false; prayerFetchAttemptDate=day;",
        """    prayerFetchBusy=true; prayerLoadError=false; prayerFetchAttemptDate=day;
    ffPrayerLastTry=Date.now();""",
        1,
    ),
    (
        "  async function fetchPrayerTimes(location=state.settings.prayerLocation) {",
        """  let ffPrayerLastTry=0, ffPrayerTries=0, ffPrayerRetryTimer=null;
  function ffPrayerRetryLater() {
    if (ffPrayerTries >= 3) return;
    ffPrayerTries += 1;
    if (ffPrayerRetryTimer) return;
    ffPrayerRetryTimer = setTimeout(function () {
      ffPrayerRetryTimer = null;
      // a failed day must not stay failed: clearing the attempt marker is what lets
      // the 10s monitor and the page try again.
      prayerFetchAttemptDate = '';
      try { void fetchPrayerTimes(); } catch (e) {}
    }, 15000 * ffPrayerTries);
  }
  async function fetchPrayerTimes(location=state.settings.prayerLocation) {""",
        1,
    ),
    (
        """      state.prayerData={date:day,timings,hijri:payload.data.date?.hijri||null,locationName:location?.name||location?.city||'Cairo',tz:String(payload.data.meta?.timezone||'')};
      state.settings.prayerLocation=location; prayerLoadError=false; persist();""",
        """      state.prayerData={date:day,timings,hijri:payload.data.date?.hijri||null,locationName:location?.name||location?.city||'Cairo',tz:String(payload.data.meta?.timezone||'')};
      state.prayerCache={date:day,timings,tz:String(payload.data.meta?.timezone||''),locationName:state.prayerData.locationName};
      state.prayerErr='';
      state.settings.prayerLocation=location; prayerLoadError=false; ffPrayerTries=0; persist();""",
        1,
    ),
    (
        """    }catch{
      prayerLoadError=true;
      if(!state.prayerData)toast(t('prayerTimesUnavailable'));
    }finally{""",
        """    }catch(err){
      prayerLoadError=true;
      try { state.prayerErr=String((err && err.message) || err || 'error').slice(0,120); } catch (e) {}
      if(!state.prayerData)toast(t('prayerTimesUnavailable'));
      ffPrayerRetryLater();
    }finally{""",
        1,
    ),
    (
        "    const data=state.prayerData?.timings&&state.prayerData.date===localDateKey()?state.prayerData:null;",
        """    let data=state.prayerData?.timings&&state.prayerData.date===localDateKey()?state.prayerData:null;
    let ffStale=false;
    if(!data&&state.prayerCache&&state.prayerCache.timings){data=state.prayerCache;ffStale=true;}""",
        1,
    ),
    (
        "    const prayerRows=PRAYERS_DISPLAY.map(",
        """    let prayerRows=PRAYERS_DISPLAY.map(""",
        1,
    ),
    (
        "    if((!data||!data.timings?.Sunrise||state.prayerData?.date!==localDateKey())&&!prayerFetchBusy&&!prayerLoadError&&prayerFetchAttemptDate!==localDateKey())setTimeout(()=>{if(activeView==='muslim')void fetchPrayerTimes();},0);",
        """    // one failed try used to lock the page for the rest of the day; now a stale page
    // retries itself twenty seconds after the last attempt.
    const ffCanTry = !prayerFetchBusy && (Date.now() - ffPrayerLastTry > 20000) && (!prayerLoadError || Date.now() - ffPrayerLastTry > 20000);
    if((!data||!data.timings?.Sunrise||state.prayerData?.date!==localDateKey())&&ffCanTry)setTimeout(()=>{if(activeView==='muslim')void fetchPrayerTimes();},0);
    if(ffStale||prayerLoadError){
      prayerRows+=`<div class="plan-daily-note" style="margin-top:8px">${ffStale?(isAr()?'دي أوقات آخر تحديث ناجح، النهاردة لسه محتاج نت وصل.':'These are the last times that loaded; today still needs a connection.'):(isAr()?'مش قادر أجيب مواقيت النهاردة. دوس «تحديث المواقيت».':'Could not load today\\'s times. Tap refresh.')}</div><button class="solid-button" type="button" data-action="prayer-refresh" style="margin-top:8px">${isAr()?'تحديث المواقيت':'Refresh times'}</button>`;
    }""",
        1,
    ),
    (
        "  function requestPrayerLocation(quiet=false) {",
        """  // v123: the city is saved by itself the first time, and checked again once a month.
  function ffSaveLocStamp() { try { lsSet('ff.locAt', String(Date.now())); } catch (e) {} }
  function ffLocStale() {
    try { const at = Number(lsGet('ff.locAt') || 0); return !at || Date.now() - at > 30 * 86400000; } catch (e) { return true; }
  }
  function ffAutoLocation() {
    // A city he picked by hand is never replaced by the phone's position: only an
    // empty location, or one that came from the phone itself, is refreshed - and only
    // after a month.
    try {
      const loc = state.settings.prayerLocation;
      const fromPhone = !loc || loc.type === 'coords' || !loc.city || loc.city === 'Cairo';
      if (fromPhone && ffLocStale()) { requestPrayerLocation(true); return; }
      if (!state.prayerData || state.prayerData.date !== localDateKey()) { prayerFetchAttemptDate = ''; void fetchPrayerTimes(); }
    } catch (e) {}
  }
  function requestPrayerLocation(quiet=false) {""",
        1,
    ),
    (
        """      const location={type:'coords',latitude:position.coords.latitude,longitude:position.coords.longitude,name:t('useLocation')};
      void fetchPrayerTimes(location);""",
        """      const location={type:'coords',latitude:position.coords.latitude,longitude:position.coords.longitude,name:t('useLocation')};
      ffSaveLocStamp();
      void fetchPrayerTimes(location);""",
        1,
    ),
    (
        "if(state.settings.autoPrayerLocation)requestPrayerLocation(true);",
        """if(state.settings.autoPrayerLocation)ffAutoLocation();
  window.addEventListener('online',function(){try{if(!state.prayerData||state.prayerData.date!==localDateKey()){prayerFetchAttemptDate='';void fetchPrayerTimes();}}catch(e){}});""",
        1,
    ),

    (
        "prayerData: saved.prayerData && typeof saved.prayerData === 'object' ? saved.prayerData : null, prayerLastAlert:",
        "prayerData: saved.prayerData && typeof saved.prayerData === 'object' ? saved.prayerData : null, prayerCache: saved.prayerCache && typeof saved.prayerCache === 'object' ? saved.prayerCache : null, prayerErr: typeof saved.prayerErr === 'string' ? saved.prayerErr : '', prayerLastAlert:",
        1,
    ),

    # v126: "what is new" fed by changelog.json, so the changes can be read inside
    # the app. The copy kept on the device is what shows when there is no network.
    (
        "  function ffHelpRows() {",
        """  // v126: the changelog, fetched from the repo and kept on the device.
  const FF_CHANGELOG_URL = 'https://raw.githubusercontent.com/Hesham3182/focus-flow-/main/changelog.json';
  let ffChangelog = null, ffChangelogStale = false, ffChangelogBusy = false;
  function ffVerNum(v) {
    const p = String(v || '').replace(/^v/, '').split('.').map(function (x) { return Number(x) || 0; });
    return (p[0] || 0) * 1000000 + (p[1] || 0) * 1000 + (p[2] || 0);
  }
  function ffMyVersion() {
    return String((typeof BUILD !== 'undefined' && BUILD) || APP_BUILD || '').replace(/^v/, '');
  }
  function ffChangelogCached() {
    try { const raw = lsGet('ff.changelog'); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  function ffChangelogLoad(done) {
    if (ffChangelogBusy) return;
    ffChangelogBusy = true;
    const cached = ffChangelogCached();
    if (cached && cached.versions) { ffChangelog = cached; ffChangelogStale = true; }
    const finish = function () { ffChangelogBusy = false; try { if (done) done(); } catch (e) {} };
    try {
      const ac = new AbortController();
      const to = setTimeout(function () { try { ac.abort(); } catch (e) {} }, 6000);
      fetch(FF_CHANGELOG_URL, { signal: ac.signal, cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          clearTimeout(to);
          if (j && Array.isArray(j.versions) && j.versions.length) {
            ffChangelog = j;
            ffChangelogStale = false;
            try { lsSet('ff.changelog', JSON.stringify(j)); } catch (e) {}
          }
          finish();
        })
        .catch(function () { clearTimeout(to); ffChangelogStale = true; finish(); });
    } catch (e) { finish(); }
  }
  function ffChangelogLatest() {
    const data = ffChangelog || ffChangelogCached() || null;
    let best = '';
    if (data && Array.isArray(data.versions)) data.versions.forEach(function (it) { if (it && it.v && ffVerNum(it.v) > ffVerNum(best)) best = String(it.v); });
    try {
      const chk = JSON.parse(lsGet('ff.updateCheck') || 'null');
      const tag = chk && chk.tag ? String(chk.tag).replace('apk-', '') : '';
      if (tag && ffVerNum(tag) > ffVerNum(best)) best = tag;
    } catch (e) {}
    return best || ffMyVersion();
  }
  function ffChangelogHtml() {
    const data = ffChangelog || ffChangelogCached() || null;
    const mine = ffMyVersion();
    const newest = ffChangelogLatest();
    const list = data && Array.isArray(data.versions) ? data.versions.slice(0, 4) : [];
    const head = '<div style="margin:0 0 10px;color:#e8f5ee;font-size:13px">'
      + (isAr() ? ('إنت على النسخة ' + fxEsc(mine) + '، وآخر نسخة ' + fxEsc(newest)) : ('You are on ' + fxEsc(mine) + ', latest is ' + fxEsc(newest)))
      + '</div>';
    const rows = list.map(function (item) {
      const notes = Array.isArray(item.notes) ? item.notes.slice(0, 3) : [];
      return '<div style="margin:0 0 12px"><strong style="display:block;color:#cfe9db;font-size:13px">v' + fxEsc(String(item.v || '')) + (item.date ? ' · ' + fxEsc(String(item.date)) : '') + '</strong>'
        + notes.map(function (n) { return '<span style="display:block;color:#9fc7b3;font-size:12.5px;line-height:1.7">• ' + fxEsc(String(n)) + '</span>'; }).join('')
        + '</div>';
    }).join('');
    const stale = ffChangelogStale ? '<div style="color:#e0b06a;font-size:11.5px;margin-top:4px">' + (isAr() ? 'دي آخر قائمة محفوظة عندك — يمكن تكون قديمة.' : 'This is the last list saved on your device; it may be out of date.') + '</div>' : '';
    return head + rows + stale;
  }
  function ffHelpRows() {""",
        1,
    ),
    (
        """        + rows + '</div>';
      document.body.appendChild(box);
      box.querySelector('#ff-help-x').addEventListener('click', function () { box.remove(); });""",
        """        + rows
        + '<div style="border-top:1px solid #2f7a58;margin:4px 0 12px"></div>'
        + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px"><strong style="color:#fff;font-size:14px">' + (isAr() ? 'الجديد في التطبيق' : 'What is new') + '</strong>'
        + '<button type="button" id="ff-check-updates" style="background:#2f7a58;color:#fff;border:0;border-radius:10px;padding:7px 11px;font-size:12px;font-weight:700">' + (isAr() ? 'بحث عن تحديثات' : 'Check for updates') + '</button></div>'
        + '<div id="ff-changelog">' + ffChangelogHtml() + '</div>'
        + '</div>';
      document.body.appendChild(box);
      box.querySelector('#ff-help-x').addEventListener('click', function () { box.remove(); });
      const chk = box.querySelector('#ff-check-updates');
      if (chk) chk.addEventListener('click', function (ev) {
        ev.preventDefault();
        chk.disabled = true;
        ffChangelogLoad(function () {
          const area = document.getElementById('ff-changelog');
          if (area) area.innerHTML = ffChangelogHtml();
          chk.disabled = false;
          ffUpdateCheck();
        });
      });
      ffChangelogLoad(function () {
        const area = document.getElementById('ff-changelog');
        if (area) area.innerHTML = ffChangelogHtml();
      });""",
        1,
    ),


    # v127: the media scan told the user nothing when it came back empty, and the
    # permission answer was a single yes/no that was always "no" on Android 13+.
    (
        "  let ffMediaItems = null, ffMediaBusy = false;",
        "  let ffMediaItems = null, ffMediaBusy = false, ffMediaDiag = '';",
        1,
    ),
    (
        """    if (!ffMediaItems.length) return `<div class="playlist-empty">${isAr() ? 'مفيش حاجة في مكتبة الموبايل.' : 'Nothing in the phone library.'}</div>`;
    return ffMediaItems.slice(0, 300).map(""",
        """    if (!ffMediaItems.length) return `<div class="playlist-empty">${isAr() ? 'مفيش حاجة في مكتبة الموبايل.' : 'Nothing in the phone library.'}</div>` + (ffMediaDiag ? '<small class="plan-daily-note" style="display:block;margin-top:8px;color:#e0b06a">' + fxEsc(ffMediaDiag) + '</small>' : '');
    return (ffMediaDiag ? '<small class="plan-daily-note" style="display:block;margin-bottom:8px;color:#9fc7b3">' + fxEsc(ffMediaDiag) + '</small>' : '') + ffMediaItems.slice(0, 300).map(""",
        1,
    ),
    (
        """    const go = function () {
      plugin.list().then(function (res) {
        ffMediaItems = (res && res.items) || [];
        ffMediaBusy = false;
        ffMediaRender();
        const err = (res && res.err) ? String(res.err) : '';
        if (!ffMediaItems.length) {""",
        """    const go = function (access) {
      plugin.list().then(function (res) {
        ffMediaItems = (res && res.items) || [];
        ffMediaBusy = false;
        const err = (res && res.err) ? String(res.err) : '';
        const a = (res && typeof res.audio === 'boolean') ? res.audio : (!access || access.audio !== false);
        const v = (res && typeof res.video === 'boolean') ? res.video : (!access || access.video !== false);
        const sdk = (res && res.sdk) ? String(res.sdk) : '';
        ffMediaDiag = isAr()
          ? ('صلاحيات: صوت ' + (a ? 'ممنوح' : 'مرفوض') + ' · فيديو ' + (v ? 'ممنوح' : 'مرفوض') + (sdk ? ' · أندرويد ' + sdk : '') + ' · الملفات: ' + ffMediaItems.length + (err ? ' · ' + err : ''))
          : ('permissions: audio ' + (a ? 'granted' : 'denied') + ' · video ' + (v ? 'granted' : 'denied') + (sdk ? ' · Android ' + sdk : '') + ' · files: ' + ffMediaItems.length + (err ? ' · ' + err : ''));
        ffMediaRender();
        if (!ffMediaItems.length) {""",
        1,
    ),
    (
        """        plugin.requestAccess().then(function (r) { if (r && r.granted === false) { ffMediaBusy = false; toast(isAr() ? 'محتاج صلاحية قراءة الميديا' : 'Media permission is needed'); return; } go(); })
          .catch(function () { go(); });
      } else { go(); }""",
        """        plugin.requestAccess().then(function (r) { go(r || null); })
          .catch(function () { go(null); });
      } else { go(null); }""",
        1,
    ),
    (
        "      }).catch(function (e) { ffMediaBusy = false; toast(isAr() ? 'مش قادر أقرا المكتبة' : 'Could not read the library'); });",
        """      }).catch(function (e) { ffMediaBusy = false; ffMediaDiag = String((e && e.message) || e).slice(0, 140); ffMediaRender(); toast(isAr() ? 'مش قادر أقرا المكتبة' : 'Could not read the library'); });""",
        1,
    ),


    # v128: a notifications page of its own behind a bell in the top bar, and the
    # alert rows taken out of Settings - they had grown into a crowd there.
    (
        "  const UI_NAV_IDS = ['focus', 'tasks', 'timetable', 'insights', 'ambience', 'muslim', 'settings'];",
        "  const UI_NAV_IDS = ['focus', 'tasks', 'timetable', 'insights', 'ambience', 'muslim', 'notifications', 'settings'];",
        1,
    ),
    (
        """<div class="top-actions"><button class="icon-button tour-help-button" type="button" data-action="start-tour\"""",
        """<div class="top-actions"><button class="icon-button ff-bell-button" type="button" data-action="view" data-view="notifications" aria-label="${isAr() ? 'الإشعارات' : 'Notifications'}" title="${isAr() ? 'الإشعارات' : 'Notifications'}">${icon('bell')}</button><button class="icon-button tour-help-button" type="button" data-action="start-tour\"""",
        1,
    ),
    (
        "body=activeView==='focus'?renderFocus()",
        "body=activeView==='notifications'?renderNotifications():activeView==='focus'?renderFocus()",
        1,
    ),
    (
        "activeView==='admin'?'adminTitle':activeView)}",
        "activeView==='admin'?'adminTitle':activeView==='notifications'?(isAr()?'الإشعارات':'Notifications'):activeView)}",
        1,
    ),
    (
        ": id === 'ambience' ? t('musicNav') : id === 'muslim' ? t('muslimCorner') : t('settings');",
        ": id === 'ambience' ? t('musicNav') : id === 'muslim' ? t('muslimCorner') : id === 'notifications' ? (isAr() ? 'الإشعارات' : 'Notifications') : t('settings');",
        1,
    ),
    (
        " alerts: fxCard('settings', 'alerts', renderAlertSettings()),",
        "",
        1,
    ),
    (
        "<p class=\"prayer-note\">${t('muslimCornerNotice')}</p>${pushCardHtml()}",
        "<p class=\"prayer-note\">${t('muslimCornerNotice')}</p>",
        1,
    ),
    (
        "  function renderSettings() {",
        """  // v128: notifications and sounds live on their own page now. The bell in the
  // top bar opens it, and Settings keeps only the things that are not notifications.
  function renderNotifications() {
    const ar = isAr();
    const intro = ar
      ? 'كل حاجة بتخص الإشعارات والأصوات هنا: إشعارات الخلفية اللي بتيجي والتطبيق مقفول، وأصوات التنبيه جوه التطبيق.'
      : 'Everything about notifications and sounds lives here: background notifications while the app is closed, and the in-app alert sounds.';
    const note = '<section class="panel settings-card" data-fx-card="notifications:note"><div class="settings-heading"><span>' + icon('bell') + (ar ? 'الإشعارات' : 'Notifications') + '</span><div class="card-subtitle">' + intro + '</div></div>'
      + '<p class="prayer-note">' + (ar ? 'التنبيهات اللي بتخص الصلاة والأذان مكانها في رُكن المسلم.' : 'Prayer and adhan alerts stay in the Muslim corner.') + '</p></section>';
    return pageHead(ar ? 'الإشعارات' : 'Notifications', ar ? 'الإشعارات والأصوات في مكان واحد.' : 'Notifications and sounds in one place.', false)
      + '<div class="settings-layout">' + note
      + fxCard('notifications', 'push', pushCardHtml())
      + fxCard('notifications', 'alerts', renderAlertSettings())
      + '</div>';
  }
  function renderSettings() {""",
        1,
    ),


    # v129: one "?" for everything. The feature list comes from changelog.json so a
    # new version only edits that file, the tour moved inside the panel, and the
    # extra "?" the media card had is gone.
    (
        """<button class="icon-button" type="button" data-ff-help="1" aria-label="${isAr() ? 'إيه الجديد' : 'What is new'}" title="${isAr() ? 'إيه الجديد' : 'What is new'}" style="margin-inline-start:auto">؟</button>""",
        "",
        1,
    ),
    (
        "  function ffHelpRows() {",
        """  function ffHelpRows() {
    const ffFeat = (ffChangelog && Array.isArray(ffChangelog.features)) ? ffChangelog.features : null;
    if (ffFeat && ffFeat.length) return ffFeat.map(function (x) { return [String(x.t || ''), String(x.d || '')]; });""",
        1,
    ),
    (
        "  function ffHelpOpen() {",
        """  function ffHelpFeatureHtml() {
    return ffHelpRows().map(function (r) {
      return '<div style="margin:0 0 12px"><strong style="display:block;color:#e8f5ee;font-size:14px;margin-bottom:3px">' + fxEsc(r[0]) + '</strong><span style="color:#9fc7b3;font-size:12.5px;line-height:1.7">' + fxEsc(r[1]) + '</span></div>';
    }).join('');
  }
  function ffHelpOpen() {""",
        1,
    ),
    (
        """        + rows
        + '<div style="border-top:1px solid #2f7a58;margin:4px 0 12px"></div>'""",
        """        + '<div id="ff-help-features">' + ffHelpFeatureHtml() + '</div>'
        + '<div style="border-top:1px solid #2f7a58;margin:4px 0 12px"></div>'""",
        1,
    ),
    (
        """        + '<div id="ff-changelog">' + ffChangelogHtml() + '</div>'""",
        """        + '<div id="ff-changelog">' + ffChangelogHtml() + '</div>'
        + '<button type="button" id="ff-help-tour" style="margin-top:4px;background:transparent;border:1px solid #2f7a58;color:#cfe9db;border-radius:10px;padding:9px 12px;font-size:12px;width:100%">' + (isAr() ? 'ابدأ الجولة' : 'Start the tour') + '</button>'""",
        1,
    ),
    (
        """      ffChangelogLoad(function () {
        const area = document.getElementById('ff-changelog');
        if (area) area.innerHTML = ffChangelogHtml();
      });""",
        """      ffChangelogLoad(function () {
        const area = document.getElementById('ff-changelog');
        if (area) area.innerHTML = ffChangelogHtml();
        const feat = document.getElementById('ff-help-features');
        if (feat) feat.innerHTML = ffHelpFeatureHtml();
      });""",
        1,
    ),
    (
        "      box.addEventListener('click', function (ev) { if (ev.target === box) box.remove(); });",
        """      const tourBtn = box.querySelector('#ff-help-tour');
      if (tourBtn) tourBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        box.remove();
        try { startPageTour(); } catch (e) {}
      });
      box.addEventListener('click', function (ev) { if (ev.target === box) box.remove(); });""",
        1,
    ),
    (
        "else if(action==='start-tour')startPageTour();",
        "else if(action==='start-tour'){if(typeof ffHelpOpen==='function'){ffHelpOpen();}else{startPageTour();}}",
        1,
    ),


    # v130: the "?" goes back to being the animated page tour (it never was meant to
    # be a text panel), a small spark next to it opens "what is new", and the tour
    # learned the cards added since it was written.
    (
        "else if(action==='start-tour'){if(typeof ffHelpOpen==='function'){ffHelpOpen();}else{startPageTour();}}",
        """else if(action==='start-tour')startPageTour();
    else if(action==='ff-whatsnew')ffHelpOpen();""",
        1,
    ),
    (
        """<button class="icon-button ff-bell-button" type="button" data-action="view" data-view="notifications\"""",
        """<button class="icon-button ff-whatsnew-button" type="button" data-action="ff-whatsnew" aria-label="${isAr() ? 'الجديد في التطبيق' : 'What is new'}" title="${isAr() ? 'الجديد في التطبيق' : 'What is new'}">${icon('spark')}</button><button class="icon-button ff-bell-button" type="button" data-action="view" data-view="notifications\"""",
        1,
    ),
    (
        """        + '<button type="button" id="ff-help-tour" style="margin-top:4px;background:transparent;border:1px solid #2f7a58;color:#cfe9db;border-radius:10px;padding:9px 12px;font-size:12px;width:100%">' + (isAr() ? 'ابدأ الجولة' : 'Start the tour') + '</button>'""",
        "",
        1,
    ),
    (
        "  const PAGE_TOURS = {",
        """  Object.assign(TEXT.ar, { tourA4t:'مكتبة الموبايل', tourA4d:'زرار «افحص مكتبة الموبايل» بيجيب أغانيك وفيديوهاتك من تليفونك. أول مرة هيطلب صلاحية، اقبلها.', tourA5t:'اللينكات والمشاركات', tourA5d:'أي لينك أو ملف بيتبعت من تطبيق تاني بيتجمع هنا، وتشغّله بدوسة.', tourU1t:'شريط التحديث', tourU1d:'لما تنزل نسخة جديدة يظهر شريط تحت. دوسة واحدة بتثبتها فوق القديمة من غير ما تمسح حاجة.' });
  Object.assign(TEXT.en, { tourA4t:'Phone library', tourA4d:'The scan button brings your own songs and videos in. It asks for permission the first time.', tourA5t:'Links and shares', tourU1d:'When a newer build is out a bar appears at the bottom; one tap installs it over the old one.', tourA5d:'Anything shared from another app lands here, ready to play.' });
  const PAGE_TOURS = {""",
        1,
    ),
    (
        """      { sel:'.timer-panel', title:'tourF1t', desc:'tourF1d' },""",
        """      { sel:'.timer-panel', title:'tourF1t', desc:'tourF1d' },
      { sel:'#ff-update-bar', title:'tourU1t', desc:'tourU1d' },""",
        1,
    ),
    (
        """      { sel:'.pl-list-panel', title:'tourA1t', desc:'tourA1d' },""",
        """      { sel:'.pl-list-panel', title:'tourA1t', desc:'tourA1d' },
      { sel:'.pl-media-panel', title:'tourA4t', desc:'tourA4d' },
      { sel:'.pl-yt-panel', title:'tourA5t', desc:'tourA5d' },""",
        1,
    ),


    # v131: the top bar had two bell-looking buttons. The sound toggle's speaker read
    # as a second bell, so it goes; muting stays in Settings -> الصوت, and the bar is
    # now EN | ▶ | ? | bell | spark.
    (
        """<button class="icon-button" type="button" data-action="toggle-sound" aria-label="${t('silentMode')}" title="${t('soundTitle')}">${icon(state.settings.silent?'mute':'sound')}</button>""",
        "",
        1,
    ),


    # v132: the phone library and the shares were one mixed list each. They are split
    # now (songs / recordings / videos, and videos / audio / links), and a failed
    # open says why instead of doing nothing.
    (
        """    return (ffMediaDiag ? '<small class="plan-daily-note" style="display:block;margin-bottom:8px;color:#9fc7b3">' + fxEsc(ffMediaDiag) + '</small>' : '') + ffMediaItems.slice(0, 300).map(function (it, i) {
      const mins = Math.round((Number(it.duration) || 0) / 60000);
      return `<div class="playlist-track"><span class="playlist-track-index">${i + 1}</span><div class="playlist-track-copy"><strong>${fxEsc(it.name || '')}</strong><small>${fxEsc(it.artist || (it.kind === 'video' ? (isAr() ? 'فيديو' : 'Video') : (isAr() ? 'صوت' : 'Audio')))}${mins ? ' · ' + mins + (isAr() ? ' د' : ' min') : ''}</small></div><div class="playlist-track-actions"><button class="playlist-play-button" type="button" data-ff-media="${fxEsc(String(it.id))}" data-ff-kind="${fxEsc(it.kind || 'audio')}">${icon('play')}</button></div></div>`;
    }).join('');""",
        """    const diag = ffMediaDiag ? '<small class="plan-daily-note" style="display:block;margin-bottom:8px;color:#9fc7b3">' + fxEsc(ffMediaDiag) + '</small>' : '';
    const row = function (it, i) {
      const mins = Math.round((Number(it.duration) || 0) / 60000);
      return `<div class="playlist-track"><span class="playlist-track-index">${i + 1}</span><div class="playlist-track-copy"><strong>${fxEsc(it.name || '')}</strong><small>${fxEsc(it.artist || '')}${mins ? ' · ' + mins + (isAr() ? ' د' : ' min') : ''}</small></div><div class="playlist-track-actions"><button class="playlist-play-button" type="button" data-ff-media="${fxEsc(String(it.id))}" data-ff-kind="${fxEsc(it.kind || 'audio')}">${icon('play')}</button></div></div>`;
    };
    const sec = function (title, items) {
      if (!items.length) return '';
      return '<div class="section-title-row" style="margin:14px 0 6px"><div><h3 style="font-size:13.5px;color:#cfe9db;margin:0">' + title + ' <span style="color:#7fae95;font-size:11.5px">' + items.length + '</span></h3></div></div>' + items.slice(0, 200).map(row).join('');
    };
    const songs = ffMediaItems.filter(function (x) { return x.kind !== 'video' && x.music; });
    const recs = ffMediaItems.filter(function (x) { return x.kind !== 'video' && !x.music; });
    const vids = ffMediaItems.filter(function (x) { return x.kind === 'video'; });
    return diag + sec(isAr() ? 'أغاني' : 'Songs', songs) + sec(isAr() ? 'تسجيلات وصوت' : 'Recordings and audio', recs) + sec(isAr() ? 'فيديوهات' : 'Videos', vids);""",
        1,
    ),
    (
        """    return ffSharedList().map(item => `<div class="playlist-track"><span class="playlist-track-index">${item.kind === 'audio' ? icon('music') : icon('link')}</span><div class="playlist-track-copy"><strong>${fxEsc(item.title || item.url)}</strong><small>${fxEsc(String(item.url || '').slice(0, 70))}</small></div><div class="playlist-track-actions"><button class="playlist-play-button" type="button" data-ff-share="play" data-ff-id="${fxEsc(item.id)}" aria-label="${t('playTrack')}">${icon('play')}</button><button class="delete-task" type="button" data-ff-share="remove" data-ff-id="${fxEsc(item.id)}" aria-label="${t('remove')}">${icon('trash')}</button></div></div>`).join('');""",
        """    const row = (item) => `<div class="playlist-track"><span class="playlist-track-index">${item.kind === 'audio' ? icon('music') : item.kind === 'video' ? icon('video') : icon('link')}</span><div class="playlist-track-copy"><strong>${fxEsc(item.title || item.url)}</strong><small>${fxEsc(String(item.url || '').slice(0, 70))}</small></div><div class="playlist-track-actions"><button class="playlist-play-button" type="button" data-ff-share="play" data-ff-id="${fxEsc(item.id)}" aria-label="${t('playTrack')}">${icon('play')}</button><button class="delete-task" type="button" data-ff-share="remove" data-ff-id="${fxEsc(item.id)}" aria-label="${t('remove')}">${icon('trash')}</button></div></div>`;
    const all = ffSharedList();
    const sec = function (title, items) {
      if (!items.length) return '';
      return '<div class="section-title-row" style="margin:14px 0 6px"><div><h3 style="font-size:13.5px;color:#cfe9db;margin:0">' + title + ' <span style="color:#7fae95;font-size:11.5px">' + items.length + '</span></h3></div></div>' + items.map(row).join('');
    };
    return sec(isAr() ? 'فيديوهات' : 'Videos', all.filter(x => x.kind === 'video'))
      + sec(isAr() ? 'صوت وتسجيلات' : 'Audio and recordings', all.filter(x => x.kind === 'audio'))
      + sec(isAr() ? 'لينكات' : 'Links', all.filter(x => x.kind !== 'video' && x.kind !== 'audio'));""",
        1,
    ),
    (
        """    }).catch(function () {});
  }
  function ffVideoOverlay(url) {""",
        """    }).catch(function (e) { toast((isAr() ? 'مش قادر أفتح الملف — ' : 'Could not open the file - ') + String((e && e.message) || e).slice(0, 90)); });
  }
  function ffVideoOverlay(url) {""",
        1,
    ),


    # v135: pressing update now shows how far the download got, in the bar itself and
    # as an ongoing notification with the percentage.
    (
        """<span style="font-size:11.5px;color:#9fc7b3">' + fxEsc(tag.replace('apk-', 'v')) + (isAr() ? ' · بيتثبت فوق القديم من غير ما تمسح حاجة' : ' · installs over the old one') + '</span></div>'""",
        """<span id="ff-update-sub" style="font-size:11.5px;color:#9fc7b3">' + fxEsc(tag.replace('apk-', 'v')) + (isAr() ? ' · بيتثبت فوق القديم من غير ما تمسح حاجة' : ' · installs over the old one') + '</span><div id="ff-update-bar-fill" style="height:4px;border-radius:4px;background:#2f7a58;width:0%;margin-top:6px"></div></div>'""",
        1,
    ),
    (
        """          if (plugin && plugin.install) { plugin.install({ url: 'https://github.com/Hesham3182/focus-flow-/releases/download/apk-latest/focus-flow.apk' }); toast(isAr() ? 'بنزّل التحديث…' : 'Downloading the update…'); return; }""",
        """          if (plugin && plugin.install) {
            const sub = document.getElementById('ff-update-sub');
            const fill = document.getElementById('ff-update-bar-fill');
            const setPct = function (pct, done, total) {
              try {
                const mb = function (b) { return (Number(b || 0) / 1048576).toFixed(1); };
                if (pct >= 0) {
                  if (sub) sub.textContent = (isAr() ? 'بنزّل التحديث… ' : 'Downloading… ') + pct + '%' + (total > 0 ? ' · ' + mb(done) + ' / ' + mb(total) + (isAr() ? ' ميجا' : ' MB') : '');
                  if (fill) fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
                } else {
                  if (sub) sub.textContent = isAr() ? 'التحميل وقف — جرّب تاني' : 'The download stopped - try again';
                }
              } catch (e) {}
            };
            try { if (plugin.addListener) plugin.addListener('progress', function (d) { setPct(Number(d && d.pct), d && d.done, d && d.total); }); } catch (e) {}
            setPct(0, 0, 0);
            plugin.install({ url: 'https://github.com/Hesham3182/focus-flow-/releases/download/apk-latest/focus-flow.apk' });
            toast(isAr() ? 'بنزّل التحديث…' : 'Downloading the update…');
            return;
          }""",
        1,
    ),


    # v136: "check for updates" answers instead of guessing: a spinner while it asks
    # GitHub, then either "a new update is out" with a download button or "you are on
    # the latest", and a plain failure line if the answer never came.
    (
        """        + '<div id="ff-changelog">' + ffChangelogHtml() + '</div>'""",
        """        + '<div id="ff-update-result"></div>'
        + '<div style="margin-top:6px;font-size:10.5px;color:#7fae95;line-height:1.7;word-break:break-all">' + (isAr() ? 'لو إيمو بيرفض الطلبات: توكن App Check ' : 'If IMO refuses requests, App Check token ') + '<span dir="ltr">' + FF_APPCHECK_DEBUG + '</span></div>'
        + '<div id="ff-changelog">' + ffChangelogHtml() + '</div>'""",
        1,
    ),
    (
        "  let ffChangelog = null, ffChangelogStale = false, ffChangelogBusy = false;",
        """  let ffChangelog = null, ffChangelogStale = false, ffChangelogBusy = false;
  let ffUpdateState = null;
  function ffCheckUpdates(done) {
    ffUpdateState = { status: 'checking', remote: '', mine: ffMyVersion(), at: Date.now() };
    if (done) done();
    let settled = false;
    const finish = function (st, remote) {
      if (settled) return;
      settled = true;
      ffUpdateState = { status: st, remote: remote || '', mine: ffMyVersion(), at: Date.now() };
      if (done) done();
    };
    try {
      const ac = new AbortController();
      const to = setTimeout(function () { try { ac.abort(); } catch (e) {} finish('error', ''); }, 10000);
      fetch('https://api.github.com/repos/Hesham3182/focus-flow-/releases/latest', { signal: ac.signal, cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          clearTimeout(to);
          const tag = j && j.tag_name ? String(j.tag_name) : '';
          if (!tag) { finish('error', ''); return; }
          try { lsSet('ff.updateCheck', JSON.stringify({ at: Date.now(), tag: tag })); } catch (e) {}
          const remote = tag.replace('apk-', '').replace(/^v/, '');
          finish(ffVerNum(remote) > ffVerNum(ffMyVersion()) ? 'new' : 'current', remote);
        })
        .catch(function () { clearTimeout(to); finish('error', ''); });
    } catch (e) { finish('error', ''); }
  }
  function ffUpdateResultHtml() {
    const s = ffUpdateState;
    if (!s) return '';
    const box = 'margin-top:8px;font-size:12.5px;line-height:1.7';
    if (s.status === 'checking') return '<div style="color:#9fc7b3;' + box + '">⏳ ' + (isAr() ? 'بيدور على تحديثات…' : 'Checking for updates…') + '</div>';
    if (s.status === 'new') return '<div style="color:#e8f5ee;' + box + '">' + (isAr() ? ('فيه تحديث جديد — ' + fxEsc(s.remote) + ' (إنت على ' + fxEsc(s.mine) + ')') : ('A new update is out - ' + fxEsc(s.remote) + ' (you are on ' + fxEsc(s.mine) + ')')) + '</div><button type="button" id="ff-do-update" style="margin-top:6px;background:#2f7a58;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-size:12.5px;font-weight:700">' + (isAr() ? 'نزّل التحديث' : 'Download the update') + '</button>';
    if (s.status === 'current') return '<div style="color:#9fc7b3;' + box + '">✓ ' + (isAr() ? ('إنت على آخر تحديث — ' + fxEsc(s.mine)) : ('You are on the latest - ' + fxEsc(s.mine))) + '</div>';
    return '<div style="color:#e0b06a;' + box + '">' + (isAr() ? 'معرفتش أتأكد، جرّب تاني.' : 'Could not check, try again.') + '</div>';
  }
  function ffStartUpdate(remote) {
    try {
      ffUpdateBanner('apk-' + String(remote || ''));
      const g = document.getElementById('ff-update-go');
      if (g) g.click();
    } catch (e) {}
  }""",
        1,
    ),
    (
        """      const chk = box.querySelector('#ff-check-updates');
      if (chk) chk.addEventListener('click', function (ev) {
        ev.preventDefault();
        chk.disabled = true;
        ffChangelogLoad(function () {
          const area = document.getElementById('ff-changelog');
          if (area) area.innerHTML = ffChangelogHtml();
          chk.disabled = false;
          ffUpdateCheck();
        });
      });""",
        """      const chk = box.querySelector('#ff-check-updates');
      const res = box.querySelector('#ff-update-result');
      const renderRes = function () {
        if (!res) return;
        res.innerHTML = ffUpdateResultHtml();
        const go = res.querySelector('#ff-do-update');
        if (go) go.addEventListener('click', function (e2) {
          e2.preventDefault();
          ffStartUpdate(ffUpdateState && ffUpdateState.remote);
        });
      };
      if (chk) chk.addEventListener('click', function (ev) {
        ev.preventDefault();
        if (chk.disabled) return;
        chk.disabled = true;
        chk.textContent = isAr() ? 'بيدور…' : 'Checking…';
        ffChangelogLoad(function () {
          const area = document.getElementById('ff-changelog');
          if (area) area.innerHTML = ffChangelogHtml();
        });
        ffCheckUpdates(function () {
          renderRes();
          if (ffUpdateState && ffUpdateState.status === 'checking') return;
          chk.disabled = false;
          chk.textContent = isAr() ? 'بحث عن تحديثات' : 'Check for updates';
        });
      });
      renderRes();""",
        1,
    ),


    # v137: the download link comes from the release the check actually found, so a
    # renamed asset cannot leave the button pointing at a file that is not there.
    (
        """          const tag = j && j.tag_name ? String(j.tag_name) : '';
          if (!tag) { finish('error', ''); return; }
          try { lsSet('ff.updateCheck', JSON.stringify({ at: Date.now(), tag: tag })); } catch (e) {}""",
        """          const tag = j && j.tag_name ? String(j.tag_name) : '';
          if (!tag) { finish('error', ''); return; }
          try { lsSet('ff.updateCheck', JSON.stringify({ at: Date.now(), tag: tag })); } catch (e) {}
          try {
            const asset = (j && Array.isArray(j.assets) && j.assets[0] && j.assets[0].browser_download_url) ? String(j.assets[0].browser_download_url) : '';
            if (asset) lsSet('ff.updateUrl', asset);
          } catch (e) {}""",
        1,
    ),
    (
        """            plugin.install({ url: 'https://github.com/Hesham3182/focus-flow-/releases/download/apk-latest/focus-flow.apk' });""",
        """            const dl = (function () { try { return lsGet('ff.updateUrl') || 'https://github.com/Hesham3182/focus-flow-/releases/download/apk-latest/focus-flow.apk'; } catch (e) { return 'https://github.com/Hesham3182/focus-flow-/releases/download/apk-latest/focus-flow.apk'; } })();
            plugin.install({ url: dl });""",
        1,
    ),


    # v138: an "adhan status" card. It says whether the three things Android needs
    # are really on, what is armed next, and which alarms actually fired, so a missed
    # adhan can be explained instead of guessed at.
    (
        "  function renderMuslimCorner() {",
        """  function ffPrayerPlugin() {
    try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PrayerAlarms) || null; } catch (e) { return null; }
  }
  let ffAdhanState = null;
  function ffAdhanOk(ok, label) {
    return '<div style="display:flex;gap:8px;align-items:center;margin:0 0 6px;font-size:12.5px;color:' + (ok ? '#9fc7b3' : '#e0b06a') + '"><span>' + (ok ? '✓' : '✗') + '</span><span>' + label + '</span></div>';
  }
  function ffAdhanWhen(ms) {
    try { return new Date(Number(ms) || 0).toLocaleString(isAr() ? 'ar-EG' : 'en-GB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }); } catch (e) { return ''; }
  }
  function ffAdhanCardHtml() {
    if (!ffPrayerPlugin()) return '';
    const s = ffAdhanState;
    const btn = function (act, label) {
      return '<button type="button" data-ff-adhan="' + act + '" style="background:#2f7a58;color:#fff;border:0;border-radius:10px;padding:7px 10px;font-size:12px;font-weight:700;margin:6px 6px 0 0">' + label + '</button>';
    };
    const rows = s
      ? ffAdhanOk(s.exact, isAr() ? 'المنبهات الدقيقة مسموحة' : 'Exact alarms allowed')
        + ffAdhanOk(s.battery, isAr() ? 'استثناء البطارية مفعّل' : 'Battery exemption on')
        + ffAdhanOk(s.notif, isAr() ? 'الإشعارات مسموحة' : 'Notifications allowed')
        + ffAdhanOk(s.armed > 0, (isAr() ? 'منبهات متظبطة دلوقتي: ' : 'Alarms armed now: ') + (s.armed || 0))
      : '<div style="color:#9fc7b3;font-size:12.5px">' + (isAr() ? 'بقرا الحالة…' : 'Reading the state…') + '</div>';
    const next = (s && s.alarms ? s.alarms : []).slice(0, 3).map(function (a) {
      return '<div style="font-size:12px;color:#9fc7b3">• ' + fxEsc(String(a.prayer || a.kind || '')) + ' — ' + fxEsc(ffAdhanWhen(a.at)) + '</div>';
    }).join('');
    const fired = (s && s.history ? s.history : []).slice(0, 4).map(function (h) {
      return '<div style="font-size:12px;color:#7fae95">• ' + fxEsc(String(h.prayer || '')) + ' — ' + fxEsc(ffAdhanWhen(h.at)) + '</div>';
    }).join('');
    return '<section class="panel settings-card" data-fx-card="muslim:adhanstate"><div class="settings-heading"><span>' + icon('timer') + (isAr() ? 'حالة الأذان' : 'Adhan status') + '</span><div class="card-subtitle">' + (isAr() ? 'من هنا تعرف ليه الأذان ممكن ميرنش.' : 'Why an adhan might not ring.') + '</div></div>'
      + rows
      + '<div>' + btn('battery', isAr() ? 'استثناء البطارية' : 'Battery exemption') + btn('exact', isAr() ? 'المنبهات الدقيقة' : 'Exact alarms') + btn('notif', isAr() ? 'الإشعارات' : 'Notifications') + btn('rearm', isAr() ? 'أعد الجدولة' : 'Re-arm') + '</div>'
      + (next ? '<div style="margin-top:12px"><strong style="font-size:12px;color:#cfe9db">' + (isAr() ? 'المنبهات الجاية' : 'Next alarms') + '</strong>' + next + '</div>' : '')
      + (fired ? '<div style="margin-top:10px"><strong style="font-size:12px;color:#cfe9db">' + (isAr() ? 'آخر مرة رنّ' : 'Last firings') + '</strong>' + fired + '</div>' : '')
      + '</section>';
  }
  function ffAdhanPaint() {
    const el = document.querySelector('[data-fx-card="muslim:adhanstate"]');
    if (el) el.outerHTML = ffAdhanCardHtml();
    else if (activeView === 'muslim') render();
  }
  function ffAdhanRefresh() {
    const p = ffPrayerPlugin();
    if (!p) return;
    const ask = function (name) { try { return p[name] ? p[name]().catch(function () { return {}; }) : Promise.resolve({}); } catch (e) { return Promise.resolve({}); } };
    Promise.all([ask('exactState'), ask('batteryState'), ask('notifState'), ask('list'), ask('history')]).then(function (r) {
      ffAdhanState = {
        exact: !!(r[0] && r[0].allowed),
        battery: !!(r[1] && r[1].exempt),
        notif: !(r[2] && r[2].granted === false),
        armed: (r[3] && r[3].count) || 0,
        alarms: (r[3] && r[3].alarms) || [],
        history: (r[4] && r[4].history) || []
      };
      ffAdhanPaint();
    }).catch(function () {});
  }
  function ffAdhanAct(act) {
    const p = ffPrayerPlugin();
    if (!p) return;
    try {
      if (act === 'battery' && p.requestBatteryExemption) p.requestBatteryExemption().then(ffAdhanRefresh).catch(function () {});
      else if (act === 'exact' && p.requestExact) p.requestExact().then(ffAdhanRefresh).catch(function () {});
      else if (act === 'notif' && p.openNotifSettings) p.openNotifSettings().catch(function () {});
      else if (act === 'rearm' && p.rearmNow) p.rearmNow().then(function () { toast(isAr() ? 'أعدت الجدولة' : 'Re-armed'); ffAdhanRefresh(); }).catch(function () {});
    } catch (e) {}
  }
  function renderMuslimCorner() {""",
        1,
    ),
    (
        """      <div class="muslim-settings-grid" data-fx-card="muslim:audio">""",
        """      ${ffAdhanCardHtml()}
      <div class="muslim-settings-grid" data-fx-card="muslim:audio">""",
        1,
    ),
    (
        "      const play = ev.target && ev.target.closest ? ev.target.closest('[data-ff-media]') : null;",
        """      const adh = ev.target && ev.target.closest ? ev.target.closest('[data-ff-adhan]') : null;
      if (adh) { ev.preventDefault(); ffAdhanAct(adh.getAttribute('data-ff-adhan')); return; }
      const play = ev.target && ev.target.closest ? ev.target.closest('[data-ff-media]') : null;""",
        1,
    ),
    (
        """    return `${pageHead(t('muslimCorner'),t('muslimCornerDesc'),false)}""",
        """    if (!ffAdhanState) setTimeout(ffAdhanRefresh, 80);
    return `${pageHead(t('muslimCorner'),t('muslimCornerDesc'),false)}""",
        1,
    ),


    # v140: one version, in one format. The page used a frozen constant ("112") while
    # Android said 3.7.145, so the comparison was nonsense and the answer contradicted
    # itself. The real version now comes from the package manager, and an unreadable
    # version says so instead of claiming the app is up to date.
    (
        """  function ffVerNum(v) {
    const p = String(v || '').replace(/^v/, '').split('.').map(function (x) { return Number(x) || 0; });
    return (p[0] || 0) * 1000000 + (p[1] || 0) * 1000 + (p[2] || 0);
  }""",
        """  function ffVerNum(v) {
    const raw = String(v || '').replace(/^v/, '').trim();
    if (!/^\\d+\\.\\d+\\.\\d+$/.test(raw)) return -1;
    const p = raw.split('.').map(function (x) { return Number(x) || 0; });
    return p[0] * 1000000 + p[1] * 1000 + p[2];
  }""",
        1,
    ),
    (
        """  function ffMyVersion() {
    return String((typeof BUILD !== 'undefined' && BUILD) || APP_BUILD || '').replace(/^v/, '');
  }""",
        """  function ffMyVersion() {
    try {
      const native = lsGet('ff.nativeVersion');
      if (native && /^\\d+\\.\\d+\\.\\d+$/.test(String(native))) return String(native);
    } catch (e) {}
    return String((typeof BUILD !== 'undefined' && BUILD) || APP_BUILD || '').replace(/^v/, '');
  }
  function ffLoadVersion() {
    try {
      const plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FFUpdate) || null;
      if (!plugin || !plugin.info) return;
      plugin.info().then(function (r) {
        const v = r && r.versionName ? String(r.versionName) : '';
        if (!/^\\d+\\.\\d+\\.\\d+$/.test(v)) return;
        try { lsSet('ff.nativeVersion', v); } catch (e) {}
        const feat = document.getElementById('ff-changelog');
        if (feat) feat.innerHTML = ffChangelogHtml();
        const res = document.getElementById('ff-update-result');
        if (res) res.innerHTML = ffUpdateResultHtml();
      }).catch(function () {});
    } catch (e) {}
  }""",
        1,
    ),
    (
        """          const remote = tag.replace('apk-', '').replace(/^v/, '');
          finish(ffVerNum(remote) > ffVerNum(ffMyVersion()) ? 'new' : 'current', remote);""",
        """          const remote = tag.replace('apk-', '').replace(/^v/, '');
          const mineNum = ffVerNum(ffMyVersion()), remoteNum = ffVerNum(remote);
          if (mineNum < 0 || remoteNum < 0) { finish('unknown', remote); return; }
          finish(remoteNum > mineNum ? 'new' : 'current', remote);""",
        1,
    ),
    (
        """    return '<div style="color:#e0b06a;' + box + '">' + (isAr() ? 'معرفتش أتأكد، جرّب تاني.' : 'Could not check, try again.') + '</div>';""",
        """    if (s.status === 'unknown') return '<div style="color:#e0b06a;' + box + '">' + (isAr() ? ('معرفتش أتأكد من نسختك (' + fxEsc(s.mine) + ') — آخر نسخة على GitHub ' + fxEsc(s.remote) + '.') : ('Could not confirm your version (' + fxEsc(s.mine) + ') - newest on GitHub is ' + fxEsc(s.remote) + '.')) + '</div><button type="button" id="ff-do-update" style="margin-top:6px;background:#2f7a58;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-size:12.5px;font-weight:700">' + (isAr() ? 'نزّل أحدث نسخة' : 'Get the newest build') + '</button>';
    return '<div style="color:#e0b06a;' + box + '">' + (isAr() ? 'معرفتش أتأكد، جرّب تاني.' : 'Could not check, try again.') + '</div>';""",
        1,
    ),
    (
        "  setTimeout(ffUpdateCheck, 3500);",
        "  setTimeout(ffUpdateCheck, 3500);\n  setTimeout(ffLoadVersion, 1200);",
        1,
    ),


    # v143: App Check reported 100% unverified, and it becomes enforced on 21 Jan
    # 2027 - so IMO would stop dead that day. The APK now sends a debug token that
    # can be registered in the console, and a 403 says what to check instead of
    # "something failed".
    (
        "  let aiServicePromise = null, aiPlanLoading = false;",
        """  let aiServicePromise = null, aiPlanLoading = false;
  // v143: the APK skips the reCAPTCHA attestation (a WebView cannot run it), so its
  // requests count as unverified and App Check enforcement on 21 Jan 2027 would stop
  // IMO dead. This token is what gets registered in the Firebase console.
  try {
    if (window.Capacitor && typeof window.Capacitor.nativePromise === 'function') {
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = FF_APPCHECK_DEBUG;
    }
  } catch (e) {}""",
        1,
    ),
    (
        """  const AI_PLAN_CONFIG = { appCheckSiteKey: '6Leb2EAuAAAAAHz_ij4j5ez2l_d1fJs-bV6fVnWx', model: 'gemini-3.8-flash', askModel: 'gemini-3.5-flash-lite' };""",
        """  const AI_PLAN_CONFIG = { appCheckSiteKey: '6Leb2EAuAAAAAHz_ij4j5ez2l_d1fJs-bV6fVnWx', model: 'gemini-3.8-flash', askModel: 'gemini-3.5-flash-lite' };
  // v143: the token to paste into App Check -> Apps -> Manage debug tokens.
  const FF_APPCHECK_DEBUG = 'ff-appcheck-8f3a2c71-4d5e-4b9a-9c1d-2f6b7a8e3c10';""",
        1,
    ),
    (
        """      + (fired ? '<div style="margin-top:10px"><strong style="font-size:12px;color:#cfe9db">' + (isAr() ? 'آخر مرة رنّ' : 'Last firings') + '</strong>' + fired + '</div>' : '')""",
        """      + (fired ? '<div style="margin-top:10px"><strong style="font-size:12px;color:#cfe9db">' + (isAr() ? 'آخر مرة رنّ' : 'Last firings') + '</strong>' + fired + '</div>' : '')""",
        1,
    ),


    # v145: show the real answer Google gave for the refused IMO call (status, URL,
    # first 200 characters), captured by the fetch wrapper in prayer-live.js.
    (
        "  let aiServicePromise = null, aiPlanLoading = false;",
        """  function ffAiErrorHtml() {
    try {
      const rec = JSON.parse(lsGet('ff.aiLastError') || 'null');
      if (!rec || !rec.at) return '';
      return '<div style="margin-top:6px;font-size:10px;color:#e0b06a;line-height:1.6;word-break:break-all" dir="ltr">IMO ' + fxEsc(String(rec.status || '')) + ' ' + fxEsc(String(rec.url || '')) + '<br>' + fxEsc(String(rec.body || '')) + '</div>';
    } catch (e) { return ''; }
  }
  let aiServicePromise = null, aiPlanLoading = false;""",
        1,
    ),
    (
        """        + '<div style="margin-top:6px;font-size:10.5px;color:#7fae95;line-height:1.7;word-break:break-all">' + (isAr() ? 'لو إيمو بيرفض الطلبات: توكن App Check ' : 'If IMO refuses requests, App Check token ') + '<span dir="ltr">' + FF_APPCHECK_DEBUG + '</span></div>'""",
        """        + '<div style="margin-top:6px;font-size:10.5px;color:#7fae95;line-height:1.7;word-break:break-all">' + (isAr() ? 'لو إيمو بيرفض الطلبات: توكن App Check ' : 'If IMO refuses requests, App Check token ') + '<span dir="ltr">' + FF_APPCHECK_DEBUG + '</span></div>'
        + ffAiErrorHtml()""",
        1,
    ),


    # v146: the adhan card shows whether the app may break through Do Not Disturb, and
    # offers the one system screen that grants it.
    (
        """        + ffAdhanOk(s.notif, isAr() ? 'الإشعارات مسموحة' : 'Notifications allowed')""",
        """        + ffAdhanOk(s.notif, isAr() ? 'الإشعارات مسموحة' : 'Notifications allowed')
        + ffAdhanOk(s.dnd, isAr() ? 'الأذان بيعدّي وضع عدم الإزعاج' : 'Adhan bypasses Do Not Disturb')""",
        1,
    ),
    (
        """    Promise.all([ask('exactState'), ask('batteryState'), ask('notifState'), ask('list'), ask('history')]).then(function (r) {
      ffAdhanState = {
        exact: !!(r[0] && r[0].allowed),
        battery: !!(r[1] && r[1].exempt),
        notif: !(r[2] && r[2].granted === false),""",
        """    Promise.all([ask('exactState'), ask('batteryState'), ask('notifState'), ask('list'), ask('history'), ask('dndState')]).then(function (r) {
      ffAdhanState = {
        exact: !!(r[0] && r[0].allowed),
        battery: !!(r[1] && r[1].exempt),
        notif: !(r[2] && r[2].granted === false),
        dnd: !(r[5] && r[5].granted === false),""",
        1,
    ),
    (
        """      else if (act === 'notif' && p.openNotifSettings) p.openNotifSettings().catch(function () {});""",
        """      else if (act === 'notif' && p.openNotifSettings) p.openNotifSettings().catch(function () {});
      else if (act === 'dnd' && p.openDndSettings) p.openDndSettings().catch(function () {});""",
        1,
    ),
    (
        """btn('notif', isAr() ? 'الإشعارات' : 'Notifications')""",
        """btn('notif', isAr() ? 'الإشعارات' : 'Notifications') + btn('dnd', isAr() ? 'عدم الإزعاج' : 'Do Not Disturb')""",
        1,
    ),


    # v147: the salawat reminder keeps quiet between the sleep and wake times he sets,
    # so it never lands while he is asleep.
    (
        """  function salawatReminderAllowed() { return Boolean(state.settings.salawatReminder && !focusSessionInProgress()); }""",
        """  function ffQuietHours(now) {
    try {
      const s = state.settings || {};
      const parse = function (v, dflt) {
        const m = String(v || '').match(/^(\\d{1,2}):(\\d{2})$/);
        if (!m) return dflt;
        return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
      };
      const wake = parse(s.wakeTime, 7 * 60), sleep = parse(s.sleepTime, 23 * 60);
      if (wake === sleep) return false;
      const mins = now.getHours() * 60 + now.getMinutes();
      if (wake < sleep) return mins < wake || mins >= sleep;
      return mins >= sleep && mins < wake;
    } catch (e) { return false; }
  }
  function salawatReminderAllowed() { return Boolean(state.settings.salawatReminder && !focusSessionInProgress() && !ffQuietHours(new Date())); }""",
        1,
    ),
    (
        """      else if(key==='salawatInterval'){""",
        """      else if(key==='sleepTime'||key==='wakeTime'){state.settings[key]=String(control.value||'');updateSalawatTimer();}
      else if(key==='salawatInterval'){""",
        1,
    ),
    (
        """        ${settingRow(t('salawatInCorner'),t('salawatReminderNote'),`<input class="switch" data-setting="salawatReminder" type="checkbox" ${state.settings.salawatReminder?'checked':''} aria-label="${t('salawatInCorner')}"/>`)}""",
        """        ${settingRow(t('salawatInCorner'),t('salawatReminderNote'),`<input class="switch" data-setting="salawatReminder" type="checkbox" ${state.settings.salawatReminder?'checked':''} aria-label="${t('salawatInCorner')}"/>`)}
        <div class="setting-row"><div class="setting-name">${isAr() ? 'مش بيبعت بين الساعة' : 'Quiet between'}</div><div style="display:flex;gap:6px;align-items:center"><input class="field compact-field" data-setting="sleepTime" type="time" value="${state.settings.sleepTime || '23:00'}" aria-label="${isAr() ? 'وقت النوم' : 'Sleep time'}"/><span style="color:#9fc7b3;font-size:11px">${isAr() ? 'و' : 'and'}</span><input class="field compact-field" data-setting="wakeTime" type="time" value="${state.settings.wakeTime || '07:00'}" aria-label="${isAr() ? 'وقت الاستيقاظ' : 'Wake time'}"/></div></div>""",
        1,
    ),


    # v148: the ask call retries once on the plan model. The console shows some
    # GenerateContent calls returning 200 and others 403, and the two calls use
    # different models - so the model is the first thing to rule out.
    (
        """    const model = aiSdk.getGenerativeModel(svc.service, {
      model: AI_PLAN_CONFIG.askModel || AI_PLAN_CONFIG.model,
      generationConfig: { temperature: 0.6, maxOutputTokens: 400 }
    });
    const res = await model.generateContent(askPrompt(question));
    return String((res && res.response && res.response.text && res.response.text()) || '').trim().slice(0, ASK_MAX_A);""",
        """    const build = function (name) {
      return aiSdk.getGenerativeModel(svc.service, {
        model: name,
        generationConfig: { temperature: 0.6, maxOutputTokens: 400 }
      });
    };
    const first = AI_PLAN_CONFIG.askModel || AI_PLAN_CONFIG.model;
    let res;
    try {
      res = await build(first).generateContent(askPrompt(question));
    } catch (e1) {
      const info = aiLogFail('ask:' + first, e1);
      const alt = AI_PLAN_CONFIG.model;
      if (!alt || alt === first) throw e1;
      try { res = await build(alt).generateContent(askPrompt(question)); } catch (e2) {
        aiLogFail('ask:' + alt, e2);
        throw e2;
      }
    }
    return String((res && res.response && res.response.text && res.response.text()) || '').trim().slice(0, ASK_MAX_A);""",
        1,
    ),


    # v148: show the last few AI calls with their model and status, so the working
    # call and the refused one can be compared instead of guessed.
    (
        """  function ffAiErrorHtml() {
    try {
      const rec = JSON.parse(lsGet('ff.aiLastError') || 'null');
      if (!rec || !rec.at) return '';
      return '<div style="margin-top:6px;font-size:10px;color:#e0b06a;line-height:1.6;word-break:break-all" dir="ltr">IMO ' + fxEsc(String(rec.status || '')) + ' ' + fxEsc(String(rec.url || '')) + '<br>' + fxEsc(String(rec.body || '')) + '</div>';
    } catch (e) { return ''; }
  }""",
        """  function ffAiErrorHtml() {
    try {
      const log = JSON.parse(lsGet('ff.aiLog') || '[]');
      if (Array.isArray(log) && log.length) {
        const rows = log.slice(0, 4).map(function (r) {
          const ok = Number(r.status) === 200;
          return '<div style="color:' + (ok ? '#9fc7b3' : '#e0b06a') + '">' + (ok ? '✓' : '✗') + ' ' + fxEsc(String(r.status || '')) + ' · ' + fxEsc(String(r.model || '?')) + (r.body ? ' · ' + fxEsc(String(r.body).slice(0, 90)) : '') + '</div>';
        }).join('');
        return '<div style="margin-top:6px;font-size:10px;line-height:1.6;word-break:break-all" dir="ltr">IMO: ' + rows + '</div>';
      }
      const rec = JSON.parse(lsGet('ff.aiLastError') || 'null');
      if (!rec || !rec.at) return '';
      return '<div style="margin-top:6px;font-size:10px;color:#e0b06a;line-height:1.6;word-break:break-all" dir="ltr">IMO ' + fxEsc(String(rec.status || '')) + ' ' + fxEsc(String(rec.url || '')) + '<br>' + fxEsc(String(rec.body || '')) + '</div>';
    } catch (e) { return ''; }
  }""",
        1,
    ),


    # v149: the adhan card shows what the last arming attempt actually did, so the
    # numbers on screen stop contradicting each other.
    (
        """        + ffAdhanOk(s.armed > 0, (isAr() ? 'منبهات متظبطة دلوقتي: ' : 'Alarms armed now: ') + (s.armed || 0))""",
        """        + ffAdhanOk(s.armed > 0, (isAr() ? 'منبهات متظبطة دلوقتي: ' : 'Alarms armed now: ') + (s.armed || 0))
        + (function () {
          try {
            const a = window.__ffArm;
            if (!a) return '<div style="font-size:11px;color:#7fae95;margin:0 0 6px">' + (isAr() ? 'لسه ما حاولتش أظبط منبهات في الجلسة دي.' : 'No arming attempt yet this session.') + '</div>';
            return '<div style="font-size:11px;color:' + (a.armed > 0 ? '#9fc7b3' : '#e0b06a') + ';margin:0 0 6px;line-height:1.6">' + (isAr() ? 'آخر محاولة: بنيت ' : 'Last attempt: built ') + a.built + (isAr() ? ' · جاهز ' : ' · upcoming ') + a.future + (isAr() ? ' · بعتت ' : ' · sent ') + a.sent + (isAr() ? ' · أندرويد شايل ' : ' · Android holds ') + a.armed + (a.err ? ' · ' + fxEsc(a.err) : '') + '</div>';
          } catch (e) { return ''; }
        })()""",
        1,
    ),


    # v150: App Check is off inside the APK on purpose - a WebView cannot produce a
    # reCAPTCHA token, and asking for one is what turned every IMO call into a 403.
    # The debug-token line is gone, and the panel says the state plainly.
    (
        """  try {
    if (window.Capacitor && typeof window.Capacitor.nativePromise === 'function') {
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = FF_APPCHECK_DEBUG;
    }
  } catch (e) {}""",
        """  // v150: nothing App Check related runs in the APK. The site keeps its own setup.""",
        1,
    ),
    (
        """        + '<div style="margin-top:6px;font-size:10.5px;color:#7fae95;line-height:1.7;word-break:break-all">' + (isAr() ? 'لو إيمو بيرفض الطلبات: توكن App Check ' : 'If IMO refuses requests, App Check token ') + '<span dir="ltr">' + FF_APPCHECK_DEBUG + '</span></div>'""",
        """        + '<div style="margin-top:6px;font-size:10.5px;color:#7fae95;line-height:1.7">' + (isAr() ? 'App Check في التطبيق: مطفّي (المتصفح جوه التطبيق مش بيطلع توكن صالح)' : 'App Check in the app: off (a WebView cannot produce a valid token)') + '</div>'""",
        1,
    ),


    # v156: the phone library could show a row that never plays. The page handed the
    # plugin one thing - a numeric MediaStore id - and the plugin answered "missing id"
    # when that id was not a number, which is exactly what the row showed. Now the row
    # carries the file name as well, the plugin finds the file by name when the id is
    # gone, a row that really cannot play is not drawn as playable, and every failure
    # says in Arabic what happened instead of printing the plugin's English error.
    (
        "  let ffMediaItems = null, ffMediaBusy = false, ffMediaDiag = '';",
        """  let ffMediaItems = null, ffMediaBusy = false, ffMediaDiag = '', ffMediaBroken = {};
  function ffMediaKey(it) { return String((it && it.kind) || 'audio') + '|' + String((it && it.name) || '') + '|' + ((it && it.id == null) ? '' : String(it.id)); }""",
        1,
    ),
    (
        """    const row = function (it, i) {
      const mins = Math.round((Number(it.duration) || 0) / 60000);
      return `<div class="playlist-track"><span class="playlist-track-index">${i + 1}</span><div class="playlist-track-copy"><strong>${fxEsc(it.name || '')}</strong><small>${fxEsc(it.artist || '')}${mins ? ' · ' + mins + (isAr() ? ' د' : ' min') : ''}</small></div><div class="playlist-track-actions"><button class="playlist-play-button" type="button" data-ff-media="${fxEsc(String(it.id))}" data-ff-kind="${fxEsc(it.kind || 'audio')}">${icon('play')}</button></div></div>`;
    };""",
        """    const row = function (it, i) {
      const mins = Math.round((Number(it.duration) || 0) / 60000);
      // v156: a row is playable only if its file can be opened. The id is no longer the
      // only handle (the plugin can find the file by name), and a row that failed is
      // drawn as unavailable instead of offering the same dead button again.
      const why = ffMediaBroken[ffMediaKey(it)] || (it.playable === false ? 'format' : '');
      const note = why === 'format'
        ? (isAr() ? 'الصيغة دي مش بتشتغل جوه التطبيق' : 'This format does not play in the app')
        : (why ? (isAr() ? 'مش متاح — افحص المكتبة تاني' : 'Not available - scan again') : '');
      const btn = why
        ? `<button class="playlist-play-button" type="button" disabled aria-disabled="true" title="${fxEsc(note)}" style="opacity:.35">${icon('play')}</button>`
        : `<button class="playlist-play-button" type="button" data-ff-media="${fxEsc(it.id == null ? '' : String(it.id))}" data-ff-kind="${fxEsc(it.kind || 'audio')}" data-ff-name="${fxEsc(it.name || '')}">${icon('play')}</button>`;
      return `<div class="playlist-track"><span class="playlist-track-index">${i + 1}</span><div class="playlist-track-copy"><strong>${fxEsc(it.name || '')}</strong><small>${fxEsc(it.artist || '')}${mins ? ' · ' + mins + (isAr() ? ' د' : ' min') : ''}${note ? ' · ' + note : ''}</small></div><div class="playlist-track-actions">${btn}</div></div>`;
    };""",
        1,
    ),
    (
        """        ffMediaDiag = isAr()
          ? ('صلاحيات: صوت ' + (a ? 'ممنوح' : 'مرفوض') + ' · فيديو ' + (v ? 'ممنوح' : 'مرفوض') + (sdk ? ' · أندرويد ' + sdk : '') + ' · الملفات: ' + ffMediaItems.length + (err ? ' · ' + err : ''))
          : ('permissions: audio ' + (a ? 'granted' : 'denied') + ' · video ' + (v ? 'granted' : 'denied') + (sdk ? ' · Android ' + sdk : '') + ' · files: ' + ffMediaItems.length + (err ? ' · ' + err : ''));""",
        """        ffMediaBroken = {};
        const badId = ffMediaItems.filter(function (x) { return !(Number(x.id) > 0); }).length;
        const badFmt = ffMediaItems.filter(function (x) { return x.playable === false; }).length;
        ffMediaDiag = isAr()
          ? ('صلاحيات: صوت ' + (a ? 'ممنوح' : 'مرفوض') + ' · فيديو ' + (v ? 'ممنوح' : 'مرفوض') + (sdk ? ' · أندرويد ' + sdk : '') + ' · الملفات: ' + ffMediaItems.length + (badId ? ' · بدون id: ' + badId : '') + (badFmt ? ' · صيغة مش مدعومة: ' + badFmt : '') + (err ? ' · ' + err : ''))
          : ('permissions: audio ' + (a ? 'granted' : 'denied') + ' · video ' + (v ? 'granted' : 'denied') + (sdk ? ' · Android ' + sdk : '') + ' · files: ' + ffMediaItems.length + (badId ? ' · no id: ' + badId : '') + (badFmt ? ' · unsupported: ' + badFmt : '') + (err ? ' · ' + err : ''));""",
        1,
    ),
    (
        """  function ffMediaPlay(id, kind) {
    const plugin = ffMediaPlugin();
    if (!plugin || !plugin.open) return;
    plugin.open({ id: Number(id), kind: kind || 'audio' }).then(function (res) {
      const url = res && res.url;
      if (!url) return;
      if ((kind || 'audio') === 'video') { ffVideoOverlay(url); return; }
      try {
        if (ffShareAudio) { ffShareAudio.pause(); ffShareAudio = null; }
        ffShareAudio = new Audio(url);
        const p = ffShareAudio.play();
        if (p && p.catch) p.catch(function () { toast(isAr() ? 'مش قادر يشغّل الملف' : 'Could not play that file'); });
      } catch (e) {}
    }).catch(function (e) { toast((isAr() ? 'مش قادر أفتح الملف — ' : 'Could not open the file - ') + String((e && e.message) || e).slice(0, 90)); });
  }""",
        """  function ffMediaPlay(id, kind, name) {
    const plugin = ffMediaPlugin();
    if (!plugin || !plugin.open) { toast(isAr() ? 'التشغيل شغال في التطبيق بس' : 'Playback works in the app only'); return; }
    const k = kind || 'audio';
    const nm = String(name || '');
    const num = Number(id);
    const opts = { kind: k, name: nm };
    // v156: the id goes out only when it is a real MediaStore id. Number('') is 0 and
    // Number(undefined) is NaN, and both used to reach the plugin as null - that is
    // where "missing id" came from. With no id the plugin finds the file by its name.
    if (isFinite(num) && num > 0) opts.id = num;
    const fail = function (e) {
      const raw = String((e && e.message) || e || '').toLowerCase();
      let why;
      if (raw.indexOf('gone') >= 0) why = isAr() ? 'الملف ده مش موجود على التليفون خلاص' : 'That file is no longer on the phone';
      else if (raw.indexOf('missing id') >= 0) why = isAr() ? 'مش لاقي الملف — افحص مكتبة الموبايل تاني' : 'Could not find that file - scan the library again';
      else if (raw.indexOf('no server') >= 0) why = isAr() ? 'مش قادر أشغّل الملف — جرّب تاني' : 'Could not start playback - try again';
      else why = isAr() ? 'مش قادر أفتح الملف ده' : 'Could not open that file';
      ffMediaBroken[ffMediaKey({ id: id, kind: k, name: nm })] = raw.slice(0, 40) || 'fail';
      try { ffMediaRender(); } catch (e2) {}
      toast(why);
    };
    plugin.open(opts).then(function (res) {
      const url = res && res.url;
      if (!url) { fail(new Error('gone')); return; }
      if (k === 'video') { ffVideoOverlay(url); return; }
      try {
        if (ffShareAudio) { ffShareAudio.pause(); ffShareAudio = null; }
        ffShareAudio = new Audio(url);
        // the file can be reachable and still not decodable; silence looked like a
        // dead button, so the failure gets its own line.
        ffShareAudio.onerror = function () {
          ffMediaBroken[ffMediaKey({ id: id, kind: k, name: nm })] = 'format';
          try { ffMediaRender(); } catch (e2) {}
          toast(isAr() ? 'الصيغة دي مش بتشتغل جوه التطبيق' : 'This format does not play in the app');
        };
        const p = ffShareAudio.play();
        if (p && p.catch) p.catch(function () { toast(isAr() ? 'مش قادر يشغّل الملف' : 'Could not play that file'); });
      } catch (e) {}
    }).catch(fail);
  }""",
        1,
    ),
    (
        """      if (play) { ev.preventDefault(); ffMediaPlay(play.getAttribute('data-ff-media'), play.getAttribute('data-ff-kind')); return; }""",
        """      if (play) { ev.preventDefault(); ffMediaPlay(play.getAttribute('data-ff-media'), play.getAttribute('data-ff-kind'), play.getAttribute('data-ff-name')); return; }""",
        1,
    ),

]

def patch_v118(path):
    src = io.open(path, encoding='utf-8').read()
    for old, new, want in V118 + V119:
        n = src.count(old)
        if n != want:
            sys.exit('v11x patch anchor matched %d times (wanted %d) in %s: %r' % (n, want, path, old[:70]))
        src = src.replace(old, new)
    io.open(path, 'w', encoding='utf-8').write(src)
    print('v118 fixes applied to', path)


if len(sys.argv) > 2 and sys.argv[1] == '--patch-only':
    patch_v118(sys.argv[2])
    sys.exit(0)


root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
www = os.path.join(root, 'www')
os.makedirs(www, exist_ok=True)
for f in ('index.html', 'app.js', 'styles.css', 'prayer-live.js', 'emo.js', 'emo.css'):
    shutil.copyfile(os.path.join(root, 'web', f), os.path.join(www, f))
# v151: إيمو جوه التطبيق — رسمه وأصواته لازم تكون جوه الـAPK كمان، مش من نت
emo_src = os.path.join(root, 'web', 'emo')
if os.path.isdir(emo_src):
    shutil.copytree(emo_src, os.path.join(www, 'emo'), dirs_exist_ok=True)
    print('emo assets copied:', len(os.listdir(os.path.join(www, 'emo'))))
shutil.copyfile(os.path.join(root, 'native', 'native.js'), os.path.join(www, 'native.js'))

native = io.open(os.path.join(root, 'native', 'native.js'), encoding='utf-8').read()
native = native.replace('</script', '<\\/script')

guard = """<script>
(function(){
  try {
    if (navigator.serviceWorker) {
      try { navigator.serviceWorker.register = function(){ return Promise.resolve({ unregister: function(){ return Promise.resolve(true); } }); }; } catch(e) {}
      try { if (navigator.serviceWorker.getRegistrations) navigator.serviceWorker.getRegistrations().then(function(rs){ for (var i=0;i<rs.length;i++){ try { rs[i].unregister(); } catch(e){} } }).catch(function(){}); } catch(e) {}
    }
    try { if (window.caches && caches.keys) caches.keys().then(function(ks){ for (var i=0;i<ks.length;i++){ try { caches.delete(ks[i]); } catch(e){} } }).catch(function(){}); } catch(e) {}
  } catch(e){}
})();
</script>
"""

p = os.path.join(www, 'index.html')
html = io.open(p, encoding='utf-8').read()
if 'ff-native-inline' in html:
    sys.exit('index.html already injected')
# The shipped default look comes from the design studio (his own settings). It is
# written once, only when the device has no saved state, so anyone who already
# picked a theme keeps it.
seed = '''<script>
(function () {
  try {
    var key = 'focus-flow-data-v1';
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      settings: {
        theme: { accent: '#ffffff', accent2: '#696969', bg: '#0a0a0a', panel: '#141414', radius: 27 },
        fontScale: 100
      }
    }));
  } catch (e) {}
})();
</script>
'''
block = ('<!-- ff-native-inline -->\n' + guard + seed + '<script>\n' + native + '\n</script>\n')
if '</head>' in html:
    i = html.index('</head>')
    html = html[:i] + block + html[i:]
else:
    i = html.find('<body')
    if i < 0:
        sys.exit('no </head> and no <body> in index.html')
    html = html[:i] + block + html[i:]
if 'prayer-live.js' not in html:
    tag = '    <script src="./prayer-live.js?v=113" defer></script>\n'
    if '</body>' in html:
        html = html.replace('</body>', tag + '</body>', 1)
    else:
        html = html + tag

io.open(p, 'w', encoding='utf-8').write(html)
print('inlined native bridge; www has', len(os.listdir(www)), 'files; html', len(html), 'bytes')

# The APK has no web push: everything is scheduled through the native bridge.
# The shell used to read Notification.permission, which is always 'default' in a
# WebView, so the app claimed notifications were blocked while Android had
# already granted them. Only the copy that goes into the APK is patched; the
# site keeps web push and its files must not change.
APP_PATCHES = [
    (
        "    return { code: code || 'unknown', msg: msg.replace(/\\s+/g, ' ').slice(0, 240), kind, extra: extra.replace(/\\s+/g, ' ').slice(0, 200) };",
        "    try { window.__imoLastErr = { kind: kind, code: code || 'unknown', msg: msg.replace(/\\s+/g, ' ').slice(0, 160) }; } catch (err) {}\n    return { code: code || 'unknown', msg: msg.replace(/\\s+/g, ' ').slice(0, 240), kind, extra: extra.replace(/\\s+/g, ' ').slice(0, 200) };",
    ),
    (
        "    if (kind === 'capacity') return t('askErrBusy');",
        "    if (kind === 'capacity') return t('askErrBusy') + ((window.__imoLastErr && window.__imoLastErr.code) ? ' · ' + window.__imoLastErr.code : '');",
    ),
    (
        "    if (kind === 'model') return t('askErrModel');\n    return '';",
        "    if (kind === 'model') return t('askErrModel');\n    var ffd = '';\n    try { var li = window.__imoLastErr; if (li) ffd = ' · ' + li.kind + (li.code ? ' ' + li.code : ''); } catch (err) {}\n    return (isAr() ? 'تعذر الرد' : 'Failed') + ffd;",
    ),
    (
        # The APK's WebView cannot complete the reCAPTCHA attestation, so the App Check
        # token exchange answers 403 "App attestation failed." and the AI SDK gives up
        # before the generation request is ever sent. The site keeps App Check; inside
        # the app no token is requested at all, and the AI endpoint accepts the call
        # (verified: a request with no App Check token returns 200).
        "        acSdk.initializeAppCheck(app, {",
        "        if (!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) acSdk.initializeAppCheck(app, {",
    ),
    (
        "const AI_LIMIT_DEFAULT = 500,",
        "const AI_LIMIT_DEFAULT = 120,",
    ),
    (
        '    try { if (navigator.mediaSession) navigator.mediaSession.playbackState = stateText; } catch (e) {}\n',
        '    try { if (navigator.mediaSession) navigator.mediaSession.playbackState = stateText; } catch (e) {}\n    // The shade card sat there saying "not playing" with no title, because the app\n    // only ever set playbackState. Name what is playing and let play/pause from the\n    // shade drive the same toggle the page uses.\n    try {\n      var ms = navigator.mediaSession;\n      if (!ms) return;\n      if (stateText === \'playing\') {\n        var nm = \'\';\n        try {\n          var el = document.querySelector(\'.amb-now-title, [data-amb-title], .scene-label\');\n          if (el) nm = String(el.textContent || \'\').trim().slice(0, 60);\n        } catch (e) {}\n        try {\n          if (!nm) {\n            var key = state.settings.ambience;\n            var names = SCENE_NAME[state.settings.lang || \'ar\'] || {};\n            if (key && key !== \'none\' && names[key]) nm = names[key];\n          }\n        } catch (e) {}\n        try { ms.metadata = new MediaMetadata({ title: nm || \'FOCUS FLOW\', artist: \'FOCUS FLOW\', album: isAr() ? \'\\u0623\\u0645\\u0648\\u0627\\u062c\' : \'Atmospheres\' }); } catch (e) {}\n      }\n      if (!ms.__ffHooked) {\n        ms.__ffHooked = true;\n        var tap = function () { try { var b = document.querySelector(\'[data-action="ambience-toggle"]\'); if (b) b.click(); } catch (e) {} };\n        try { ms.setActionHandler(\'play\', tap); } catch (e) {}\n        try { ms.setActionHandler(\'pause\', tap); } catch (e) {}\n        try { ms.setActionHandler(\'stop\', tap); } catch (e) {}\n      }\n    } catch (e) {}\n',
    ),
    (
        '    await ambienceResumeSaved();\n',
        "    await ambienceResumeSaved();\n    // the built-in scenes play through Web Audio, which never reached ambMark, so\n    // Android had no session at all for them\n    ambMark(state.ambiencePlaying ? 'playing' : 'paused');\n",
    ),
    (
        "  const PUSH_URL_DEFAULT = 'https://focus-push.hesham0106937.workers.dev';\n",
        "  const PUSH_URL_DEFAULT = 'https://focus-push.hesham0106937.workers.dev';\n  // Inside the APK there is no web push: the native bridge schedules everything\n  // through Android. Reading Notification.permission here is what made the app\n  // claim notifications were blocked while Android had already granted them.\n  const FF_NATIVE = (function () { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } })();\n",
    ),
    (
        "  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }\n  function pushOn() { return pushSupported() && !!pushCfg().on && !!pushUrl() && Notification.permission === 'granted'; }\n",
        "  function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }\n  function pushOn() { if (FF_NATIVE) return false; return pushSupported() && !!pushCfg().on && !!pushUrl() && Notification.permission === 'granted'; }\n",
    ),
    (
        '  async function pushTellSw() {\n',
        '  async function pushTellSw() {\n    if (FF_NATIVE) return;\n',
    ),
    (
        "    } catch (e) { pushNote = (ar ? 'فشل: ' : 'Failed: ') + String(e && e.message || e).slice(0, 80); }\n    try { render(); } catch (e) {}\n  }\n",
        '    } catch (e) { pushNote = (ar ? \'فشل: \' : \'Failed: \') + String(e && e.message || e).slice(0, 80); }\n    try { render(); } catch (e) {}\n  }\n  function nativePushCardHtml() {\n    const ar = isAr();\n    return \'<section class="panel settings-card push-card"><div class="settings-heading"><span>\' + icon(\'timer\') + (ar ? \'إشعارات الموبايل\' : \'Phone notifications\') + \'</span><div class="card-subtitle">\' + (ar ? \'بقرأ حالة الإشعارات من أندرويد…\' : \'Reading the Android notification state…\') + \'</div></div><div class="push-actions"><button class="solid-button" type="button" data-action="ff-native-notif">\' + (ar ? \'فعّل إشعارات الموبايل\' : \'Turn on phone notifications\') + \'</button></div></section>\';\n  }\n',
    ),
    (
        '  function pushCardHtml() {\n',
        '  function pushCardHtml() {\n    if (FF_NATIVE) return nativePushCardHtml();\n',
    ),
    (
        "    try {\n      if (nfAskEl || authView !== 'app' || !currentAuthUser() || pushOn()) return;\n",
        "    try {\n      if (FF_NATIVE || nfAskEl || authView !== 'app' || !currentAuthUser() || pushOn()) return;\n",
    ),
]

def patch_app_js(path):
    src = io.open(path, encoding='utf-8').read()
    for a, b in APP_PATCHES:
        n = src.count(a)
        if n != 1:
            sys.exit('app.js patch anchor matched %d times (wanted 1): %r' % (n, a[-80:]))
        src = src.replace(a, b)
    io.open(path, 'w', encoding='utf-8').write(src)
    print('patched www/app.js for the native shell:', len(src), 'bytes')


patch_app_js(os.path.join(www, 'app.js'))
patch_v118(os.path.join(www, 'app.js'))
