import io, os, sys, zipfile

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
apk = os.path.join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')
if not os.path.exists(apk):
    sys.exit('APK not found: ' + apk)

z = zipfile.ZipFile(apk)
names = z.namelist()
dex = [n for n in names if n.startswith('classes') and n.endswith('.dex')]
plugin = False
for n in dex:
    if b'FloatingTimerPlugin' in z.read(n):
        plugin = True
html = ''
for n in names:
    if n.endswith('assets/public/index.html'):
        html = z.read(n).decode('utf-8', 'replace')
print('APK:', apk, os.path.getsize(apk), 'bytes,', len(names), 'entries')
print('dex files:', dex)
print('FloatingTimerPlugin in dex:', 'FOUND' if plugin else 'MISSING')
print('inline bridge in index.html:', 'FOUND' if 'ff-native-inline' in html else 'MISSING')
print('service worker registration guard:', 'FOUND' if 'navigator.serviceWorker.register = function' in html else 'MISSING')
res = [n for n in names if n.startswith('res/mipmap')]
print('mipmap entries in APK:', len(res))
print('adaptive icon xml:', 'FOUND' if any('mipmap-anydpi-v26/ic_launcher' in n for n in res) else 'MISSING')
print('raw sounds:', [n for n in names if n.startswith('res/raw')])
if not plugin:
    print('::error::the overlay plugin is NOT inside this APK - the floating window cannot work')
    sys.exit(1)
if 'ff-native-inline' not in html:
    print('::error::the native bridge was not inlined into index.html')
    sys.exit(1)
print('OK: this APK carries the overlay plugin and the inline bridge')
