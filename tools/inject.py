import io, os, shutil, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
www = os.path.join(root, 'www')
os.makedirs(www, exist_ok=True)
for f in ('index.html', 'app.js', 'styles.css'):
    shutil.copyfile(os.path.join(root, 'web', f), os.path.join(www, f))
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
block = ('<!-- ff-native-inline -->\n' + guard + '<script>\n' + native + '\n</script>\n')
if '</head>' in html:
    i = html.index('</head>')
    html = html[:i] + block + html[i:]
else:
    i = html.find('<body')
    if i < 0:
        sys.exit('no </head> and no <body> in index.html')
    html = html[:i] + block + html[i:]
io.open(p, 'w', encoding='utf-8').write(html)
print('inlined native bridge; www has', len(os.listdir(www)), 'files; html', len(html), 'bytes')

# The APK has no web push: everything is scheduled through the native bridge.
# The shell used to read Notification.permission, which is always 'default' in a
# WebView, so the app claimed notifications were blocked while Android had
# already granted them. Only the copy that goes into the APK is patched; the
# site keeps web push and its files must not change.
FF_NATIVE_LINE = (
    "  // Inside the APK there is no web push: the native bridge schedules everything\n"
    "  // through Android. Reading Notification.permission here is what made the app\n"
    "  // claim notifications were blocked while Android had already granted them.\n"
    "  const FF_NATIVE = (function () { try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (e) { return false; } })();\n"
)

NATIVE_CARD = """  function nativePushCardHtml() {
    const ar = isAr();
    return '<section class="panel settings-card push-card"><div class="settings-heading"><span>' + icon('timer') + (ar ? '\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0627\u0644\u0645\u0648\u0628\u0627\u064a\u0644' : 'Phone notifications') + '</span><div class="card-subtitle">' + (ar ? '\u0628\u0642\u0631\u0623 \u062d\u0627\u0644\u0629 \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0645\u0646 \u0623\u0646\u062f\u0631\u0648\u064a\u062f\u2026' : 'Reading the Android notification state\u2026') + '</div></div><div class="push-actions"><button class="solid-button" type="button" data-action="ff-native-notif">' + (ar ? '\u0641\u0639\u0651\u0644 \u0625\u0634\u0639\u0627\u0631\u0627\u062a \u0627\u0644\u0645\u0648\u0628\u0627\u064a\u0644' : 'Turn on phone notifications') + '</button></div></section>';
  }
"""

APP_PATCHES = [
    (
        "  const PUSH_URL_DEFAULT = 'https://focus-push.hesham0106937.workers.dev';\n",
        "  const PUSH_URL_DEFAULT = 'https://focus-push.hesham0106937.workers.dev';\n" + FF_NATIVE_LINE,
    ),
    (
        "  function pushOn() { return pushSupported() && !!pushCfg().on",
        "  function pushOn() { if (FF_NATIVE) return false; return pushSupported() && !!pushCfg().on",
    ),
    (
        "  async function pushTellSw() {\n",
        "  async function pushTellSw() {\n    if (FF_NATIVE) return;\n",
    ),
    (
        "  function pushCardHtml() {\n",
        NATIVE_CARD + "  function pushCardHtml() {\n    if (FF_NATIVE) return nativePushCardHtml();\n",
    ),
    (
        "      if (nfAskEl || authView !== 'app'",
        "      if (FF_NATIVE || nfAskEl || authView !== 'app'",
    ),
]


def patch_app_js(path):
    src = io.open(path, encoding='utf-8').read()
    for a, b in APP_PATCHES:
        n = src.count(a)
        if n != 1:
            sys.exit('app.js patch anchor matched %d times (wanted 1): %r' % (n, a[:60]))
        src = src.replace(a, b)
    io.open(path, 'w', encoding='utf-8').write(src)
    print('patched www/app.js for the native shell:', len(src), 'bytes')


patch_app_js(os.path.join(www, 'app.js'))
