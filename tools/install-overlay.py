import io, json, os, re, shutil, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(root, 'native-android', 'com', 'hesham', 'focusflow')
dst = os.path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'hesham', 'focusflow')
if not os.path.isdir(dst):
    sys.exit('missing generated java dir: ' + dst)
for name in ('MainActivity.java', 'FloatingTimerPlugin.java', 'FloatingTimerService.java', 'PrayerAlarmsPlugin.java', 'AdhanReceiver.java', 'AdhanService.java', 'BootReceiver.java', 'AmbiencePlugin.java', 'AmbienceService.java', 'MediaPlugin.java', 'UpdatePlugin.java', 'BackupPlugin.java', 'SoundChannelPlugin.java', 'SoundFileProvider.java', 'EmoSpeechPlugin.java'):
    shutil.copyfile(os.path.join(src, name), os.path.join(dst, name))

man = os.path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml')
s = io.open(man, encoding='utf-8').read()

perms = [
    'android.permission.SYSTEM_ALERT_WINDOW',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
    'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    # v151: أوامر إيمو الصوتية جوه الـWebView. الكاباسيتور بيسأل الإذن لما الصفحة
    # تطلب المايك، بس لازم الإذن يكون معلن في المانيفست الأول.
    'android.permission.RECORD_AUDIO',
]
add = []
for p in perms:
    line = '<uses-permission android:name="%s" />' % p
    if line not in s:
        add.append(line)
# the backup writer needs the public Downloads folder on Android 9 and older
legacy = '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />'
if legacy not in s:
    add.append(legacy)
if add:
    m = re.search(r'<manifest[^>]*>\n', s)
    if not m:
        sys.exit('cannot find <manifest>')
    s = s[:m.end()] + '\n'.join('    ' + a for a in add) + '\n' + s[m.end():]

if 'FloatingTimerService' not in s:
    service = (
        '        <service\n'
        '            android:name=".FloatingTimerService"\n'
        '            android:exported="false"\n'
        '            android:foregroundServiceType="specialUse">\n'
        '            <property\n'
        '                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"\n'
        '                android:value="floating focus timer overlay" />\n'
        '        </service>\n'
    )
    i = s.rfind('</application>')
    if i < 0:
        sys.exit('cannot find </application>')
    s = s[:i] + service + '    ' + s[i:]
# The adhan player: a foreground service started from an exact alarm, plus the
# receiver that wakes it and the boot receiver that puts the alarms back.
extra = []
if 'AdhanService' not in s:
    extra.append(
        '        <service\n'
        '            android:name=".AdhanService"\n'
        '            android:exported="false"\n'
        '            android:foregroundServiceType="mediaPlayback" />\n'
    )
if 'AmbienceService' not in s:
    extra.append(
        '        <service\n'
        '            android:name=".AmbienceService"\n'
        '            android:exported="false"\n'
        '            android:foregroundServiceType="mediaPlayback" />\n'
    )
if 'AdhanReceiver' not in s:
    extra.append(
        '        <receiver\n'
        '            android:name=".AdhanReceiver"\n'
        '            android:exported="false">\n'
        '            <intent-filter>\n'
        '                <action android:name="com.hesham.focusflow.ADHAN" />\n'
        '            </intent-filter>\n'
        '        </receiver>\n'
    )
if 'BootReceiver' not in s:
    extra.append(
        '        <receiver\n'
        '            android:name=".BootReceiver"\n'
        '            android:exported="false">\n'
        '            <intent-filter>\n'
        '                <action android:name="android.intent.action.BOOT_COMPLETED" />\n'
        '                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />\n'
        '                <action android:name="android.intent.action.TIME_SET" />\n'
        '                <action android:name="android.intent.action.TIMEZONE_CHANGED" />\n'
        '            </intent-filter>\n'
        '        </receiver>\n'
    )
# The read side of a custom notification sound: the system has to be able to open
# the file when it plays the notification, and it is a different process, so the
# sounds folder is exposed read-only through a provider of our own.
if 'SoundFileProvider' not in s:
    extra.append(
        '        <provider\n'
        '            android:name=".SoundFileProvider"\n'
        '            android:authorities="${applicationId}.sounds"\n'
        '            android:exported="true"\n'
        '            android:grantUriPermissions="true" />\n'
    )
if extra:
    k = s.rfind('</application>')
    if k < 0:
        sys.exit('cannot find </application>')
    s = s[:k] + ''.join(extra) + '    ' + s[k:]

io.open(man, 'w', encoding='utf-8').write(s)
print('adhan service/receivers added:', len(extra))

gradle = os.path.join(root, 'android', 'app', 'build.gradle')
g = io.open(gradle, encoding='utf-8').read()
g = re.sub(r'versionCode\s+\d+', 'versionCode 7', g, count=1)
g = re.sub(r'versionName\s+"[^"]*"', 'versionName "3.6"', g, count=1)
io.open(gradle, 'w', encoding='utf-8').write(g)

print('overlay installed; permissions added:', len(add))

# ---------------------------------------------------------------------------
# The backup bridge. In a WebView a blob download writes nothing, so "download a
# backup" produced no file at all. BackupPlugin writes it to Downloads for real
# and reads the newest one back, so an export is a real net across a reinstall.
# ---------------------------------------------------------------------------
pj = os.path.join(root, 'android', 'app', 'src', 'main', 'assets', 'capacitor.plugins.json')
backup_entry = {'pkg': 'com.hesham.focusflow', 'classpath': 'com.hesham.focusflow.BackupPlugin'}
sound_entry = {'pkg': 'com.hesham.focusflow', 'classpath': 'com.hesham.focusflow.SoundChannelPlugin'}
if os.path.exists(pj):
    data = json.loads(io.open(pj, encoding='utf-8').read() or '[]')
    if not any(isinstance(x, dict) and x.get('classpath') == backup_entry['classpath'] for x in data):
        data.append(backup_entry)
    if not any(isinstance(x, dict) and x.get('classpath') == sound_entry['classpath'] for x in data):
        data.append(sound_entry)
        io.open(pj, 'w', encoding='utf-8').write(json.dumps(data, indent=2) + '\n')
    print('capacitor.plugins.json entries:', len(data))
else:
    print('WARNING: capacitor.plugins.json missing, BackupPlugin will not load')

EXPORT_BTN = ('<button class="solid-button" type="button" data-action="export">'
              "${icon('download')}${t('exportData')}</button>")
IMPORT_BTN = ('<button class="solid-button" type="button" data-action="ff-import">'
              "${icon('download')}${isAr() ? 'استيراد نسخة' : 'Import a backup'}</button>")

EXPORT_JS = r'''  // ff-backup-native: a blob download does nothing inside the APK, so the backup
  // button used to look like it worked and wrote no file. The JSON goes through
  // BackupPlugin into Downloads/FOCUS FLOW instead.
  function ffBackupNative(method, opts) {
    try {
      const CAP = window.Capacitor;
      if (!CAP || typeof CAP.nativePromise !== 'function') return null;
      if (!CAP.isNativePlatform || !CAP.isNativePlatform()) return null;
      return CAP.nativePromise('Backup', method, opts || {});
    } catch (e) { return null; }
  }
  function exportData(){
    const payload = JSON.stringify({app:'FOCUS FLOW',exportedAt:new Date().toISOString(),...state},null,2);
    const fileName = `focus-flow-backup-${localDateKey()}.json`;
    const nativeSave = ffBackupNative('saveBackup', {name:fileName, json:payload});
    if (nativeSave) {
      nativeSave.then(res => {
        const where = (res && res.path) || fileName;
        toast(isAr() ? '\u0627\u0644\u0646\u0633\u062e\u0629 \u0627\u062a\u062d\u0641\u0638\u062a \u0641\u064a: ' + where : 'Backup saved to: ' + where);
      }).catch(err => {
        const why = String((err && (err.message || err.error)) || err).slice(0, 90);
        toast(isAr() ? '\u0645\u0642\u062f\u0631\u0646\u0627\u0634 \u0646\u062d\u0641\u0638 \u0627\u0644\u0646\u0633\u062e\u0629: ' + why : 'Could not save the backup: ' + why);
      });
      return;
    }
    const blob=new Blob([payload],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=fileName;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(t('exported'));
  }'''

IMPORT_JS = r'''  // ff-backup-import: read a backup made by an older install and merge it in.
  // Nothing that is already here gets replaced; a key is only taken from the
  // backup when this install has never changed it.
  function ffImportMerge(data) {
    const base = defaultState();
    const added = { tasks: 0, sessions: 0, subjects: 0, settings: 0 };
    const arr = v => (Array.isArray(v) ? v : []);
    const sig = x => { try { return JSON.stringify(x); } catch (e) { return ''; } };
    const mergeById = (current, incoming, key) => {
      const cur = arr(current).slice();
      const seen = new Set(cur.map(x => (x && x[key] != null) ? String(x[key]) : sig(x)));
      let n = 0;
      arr(incoming).forEach(x => {
        if (!x || typeof x !== 'object') return;
        const k = (x[key] != null) ? String(x[key]) : sig(x);
        if (seen.has(k)) return;
        seen.add(k); cur.push(x); n++;
      });
      return [cur, n];
    };
    let r = mergeById(state.tasks, data.tasks, 'id'); state.tasks = r[0]; added.tasks = r[1];
    r = mergeById(state.sessions, data.sessions, 'id'); state.sessions = r[0]; added.sessions = r[1];
    r = mergeById(state.userSubjects, data.userSubjects, 'id'); state.userSubjects = r[0]; added.subjects = r[1];
    try {
      const hidden = new Set(arr(state.hiddenSubjects));
      arr(data.hiddenSubjects).forEach(x => hidden.add(x));
      state.hiddenSubjects = Array.from(hidden);
    } catch (e) {}
    try {
      const dflt = (base.settings || {});
      const inc = (data.settings && typeof data.settings === 'object') ? data.settings : {};
      Object.keys(inc).forEach(k => {
        const cur = state.settings ? state.settings[k] : undefined;
        if (cur === undefined) { state.settings[k] = inc[k]; added.settings++; return; }
        let untouched = false;
        try { untouched = sig(cur) === sig(dflt[k]); } catch (e) {}
        if (untouched) { state.settings[k] = inc[k]; added.settings++; }
      });
    } catch (e) {}
    try { if (!state.studyNotes && data.studyNotes) state.studyNotes = data.studyNotes; } catch (e) {}
    try { if (!state.prayerData && data.prayerData) state.prayerData = data.prayerData; } catch (e) {}
    try {
      const p = (data.profile && typeof data.profile === 'object') ? data.profile : null;
      if (p && state.profile) ['name','age','email','dob'].forEach(k => { if (!state.profile[k] && p[k]) state.profile[k] = p[k]; });
    } catch (e) {}
    persist();
    render();
    return added;
  }
  function ffImportText(text, sourceName) {
    let data = null;
    try { data = JSON.parse(String(text || '')); } catch (e) { data = null; }
    if (!data || typeof data !== 'object' || (!Array.isArray(data.tasks) && !Array.isArray(data.sessions) && !data.settings)) {
      toast(isAr() ? '\u0627\u0644\u0645\u0644\u0641 \u062f\u0647 \u0645\u0634 \u0646\u0633\u062e\u0629 \u0645\u0646 \u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u062a\u0637\u0628\u064a\u0642' : 'That file is not a FOCUS FLOW backup');
      return;
    }
    let n = null;
    try { n = ffImportMerge(data); } catch (e) { n = null; }
    if (!n) { toast(isAr() ? '\u062d\u0635\u0644\u062a \u0645\u0634\u0643\u0644\u0629 \u0648\u0627\u0644\u0646\u0633\u062e\u0629 \u0645\u0627 \u0627\u062a\u062d\u0645\u0651\u0644\u062a\u0634' : 'The import failed'); return; }
    const line = isAr()
      ? '\u0627\u062a\u062d\u0648\u0651\u0644: ' + n.tasks + ' \u0645\u0647\u0645\u0629\u060c ' + n.sessions + ' \u062c\u0644\u0633\u0629\u060c ' + n.subjects + ' \u0645\u0627\u062f\u0629\u060c ' + n.settings + ' \u0625\u0639\u062f\u0627\u062f'
      : 'Imported: ' + n.tasks + ' tasks, ' + n.sessions + ' sessions, ' + n.subjects + ' subjects, ' + n.settings + ' settings';
    toast(line + (sourceName ? ' - ' + sourceName : ''));
  }
  function ffPickBackupFile() {
    let input = document.getElementById('ff-backup-input');
    if (!input) {
      input = document.createElement('input');
      input.type = 'file';
      input.id = 'ff-backup-input';
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        input.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => ffImportText(reader.result, file.name);
        reader.onerror = () => toast(isAr() ? '\u0645\u0642\u062f\u0631\u0646\u0627\u0634 \u0646\u0642\u0631\u0627 \u0627\u0644\u0645\u0644\u0641' : 'Could not read that file');
        reader.readAsText(file);
      });
      document.body.appendChild(input);
    }
    input.click();
  }
  function ffImportBackup() {
    const nativeRead = ffBackupNative('latestBackup', {});
    if (nativeRead) {
      toast(isAr() ? '\u0628\u0646\u062f\u0648\u0651\u0631 \u0639\u0644\u0649 \u0622\u062e\u0631 \u0646\u0633\u062e\u0629 \u0641\u064a \u0627\u0644\u062a\u0646\u0632\u064a\u0644\u0627\u062a...' : 'Looking for the newest backup in Downloads...');
      nativeRead.then(res => {
        if (res && res.found && res.json) ffImportText(res.json, res.name || '');
        else ffPickBackupFile();
      }).catch(() => ffPickBackupFile());
      return;
    }
    ffPickBackupFile();
  }
  try {
    document.addEventListener('click', ev => {
      const hit = ev.target && ev.target.closest ? ev.target.closest('[data-action="ff-import"]') : null;
      if (!hit) return;
      ev.preventDefault();
      ffImportBackup();
    }, true);
  } catch (e) {}'''


def patch_app_js(path):
    src = io.open(path, encoding='utf-8').read()
    if 'ff-backup-native' in src:
        print('app.js already carries the backup bridge')
        return
    lines = src.split('\n')
    idx = None
    for i, ln in enumerate(lines):
        if ln.startswith('  function exportData(){'):
            idx = i
            break
    if idx is None:
        sys.exit('cannot find exportData() in app.js')
    lines[idx] = EXPORT_JS
    lines.insert(idx + 1, IMPORT_JS)
    src = '\n'.join(lines)
    if src.count(EXPORT_BTN) != 1:
        sys.exit('export button matched %d times in app.js' % src.count(EXPORT_BTN))
    src = src.replace(EXPORT_BTN, EXPORT_BTN + IMPORT_BTN)
    io.open(path, 'w', encoding='utf-8').write(src)
    print('app.js: native backup save + import added,', len(src), 'bytes')


patch_app_js(os.path.join(root, 'www', 'app.js'))

# ---------------------------------------------------------------------------
# The study assistant inside the APK. App Check needs a reCAPTCHA token for the
# page origin, and the APK's page origin is https://localhost, which the site key
# does not trust. So the APK does not use App Check at all: it asks his worker,
# which verifies his Firebase sign-in and holds the Gemini key. Site unchanged.
# ---------------------------------------------------------------------------
AI_NATIVE_BLOCK = r'''  // ff-native-ai: the APK's page origin is https://localhost, which the reCAPTCHA
  // key does not trust, so App Check could never mint a token and every model call
  // failed. Inside the APK the call goes to his worker instead: the worker checks
  // his Firebase sign-in, keeps the Gemini key server side and caps each account.
  function ffIsNative() {
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; }
  }
  const FF_EMO_URL = 'https://focus-push.hesham0106937.workers.dev/emo';
  async function ffPostJson(url, body) {
    const CAP = window.Capacitor;
    if (CAP && typeof CAP.nativePromise === 'function' && ffIsNative()) {
      try {
        const r = await CAP.nativePromise('CapacitorHttp', 'request', { url: url, method: 'POST', headers: { 'Content-Type': 'application/json' }, data: body, connectTimeout: 30000, readTimeout: 60000 });
        const data = r && r.data;
        return { status: Number(r && r.status) || 0, text: typeof data === 'string' ? data : JSON.stringify(data == null ? '' : data) };
      } catch (e) {
        const r2 = await CAP.nativePromise('Backup', 'postJson', { url: url, body: body });
        return { status: Number(r2 && r2.status) || 0, text: String((r2 && r2.text) || '') };
      }
    }
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body });
    return { status: res.status, text: await res.text() };
  }
  function ffNativeAi() {
    function make(opts) {
      const o = opts || {};
      const cfg = Object.assign({}, o.generationConfig || {});
      // the SDK's schema object is not the REST shape; the app parses the JSON itself
      delete cfg.responseSchema;
      const model = String(o.model || AI_PLAN_CONFIG.model || '');
      return {
        generateContent: async function (prompt) {
          const token = await nfToken(false);
          if (!token) { const e = new Error('not signed in'); e.code = 'signin'; throw e; }
          const payload = { contents: [{ role: 'user', parts: [{ text: String(prompt || '') }] }] };
          if (Object.keys(cfg).length) payload.generationConfig = cfg;
          const res = await ffPostJson(FF_EMO_URL, JSON.stringify({ token: token, model: model, payload: payload }));
          let out = null;
          try { out = JSON.parse(res.text); } catch (e) { out = null; }
          if (!out || out.ok !== true) {
            const why = (out && (out.error || out.detail)) || ('http ' + res.status);
            const e = new Error('emo ' + why);
            e.code = (out && out.error === 'cap') ? '429' : String(why);
            throw e;
          }
          const cand = (out.result && out.result.candidates && out.result.candidates[0]) || null;
          const parts = (cand && cand.content && cand.content.parts) || [];
          let text = '';
          for (let i = 0; i < parts.length; i++) text += String((parts[i] && parts[i].text) || '');
          return { response: { text: function () { return text; } } };
        }
      };
    }
    return { aiSdk: { getGenerativeModel: function (svc, opts) { return make(opts); }, Schema: {} }, service: null };
  }

'''

AI_SERVICE_OLD = ('  function aiService() {\n'
                  '    if (aiServicePromise) return aiServicePromise;\n')
AI_SERVICE_NEW = ('  function aiService() {\n'
                  '    if (aiServicePromise) return aiServicePromise;\n'
                  '    if (ffIsNative()) { aiServicePromise = Promise.resolve(ffNativeAi()); return aiServicePromise; }\n')
AI_ANCHOR = '  const aiWeeksText = n => isAr()'


def patch_app_js_ai(path):
    src = io.open(path, encoding='utf-8').read()
    if 'ff-native-ai' in src:
        print('app.js already carries the worker AI path')
        return
    if src.count(AI_SERVICE_OLD) != 1:
        sys.exit('aiService anchor matched %d times' % src.count(AI_SERVICE_OLD))
    src = src.replace(AI_SERVICE_OLD, AI_SERVICE_NEW, 1)
    if src.count(AI_ANCHOR) != 1:
        sys.exit('aiWeeksText anchor matched %d times' % src.count(AI_ANCHOR))
    src = src.replace(AI_ANCHOR, AI_NATIVE_BLOCK + AI_ANCHOR, 1)
    io.open(path, 'w', encoding='utf-8').write(src)
    print('app.js: native worker AI path added,', len(src), 'bytes')


patch_app_js_ai(os.path.join(root, 'www', 'app.js'))

# ---------------------------------------------------------------------------
# The salawat test in the panel fires through the alarm path, so it needs his
# salawat recording as a real file. It lives in the page's own storage, so the
# page hands it over as base64 and the plugin writes it out.
# ---------------------------------------------------------------------------
SALAWAT_OLD = '  function stopAdhanPlayback() {'
SALAWAT_NEW = r'''  // ff-salawat-file: the alarm service cannot read the page's storage, so the
  // recording is handed over as base64 and written to a real file for the test.
  window.ffSalawatAudio = async function () {
    try {
      const url = customEffectObjectUrl('salawat');
      if (!url) return null;
      const blob = await (await fetch(url)).blob();
      if (!blob || !blob.size || blob.size > 8 * 1024 * 1024) return null;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      return { base64: btoa(bin), name: 'salawat-' + bytes.length + (/mpeg|mp3/i.test(blob.type || '') ? '.mp3' : '.m4a') };
    } catch (e) { return null; }
  };
  function stopAdhanPlayback() {'''


def patch_app_js_salawat(path):
    src = io.open(path, encoding='utf-8').read()
    if 'ff-salawat-file' in src:
        print('app.js already exposes the salawat recording')
        return
    if src.count(SALAWAT_OLD) != 1:
        sys.exit('stopAdhanPlayback anchor matched %d times' % src.count(SALAWAT_OLD))
    src = src.replace(SALAWAT_OLD, SALAWAT_NEW, 1)
    io.open(path, 'w', encoding='utf-8').write(src)
    print('app.js: salawat recording exposed,', len(src), 'bytes')


patch_app_js_salawat(os.path.join(root, 'www', 'app.js'))
