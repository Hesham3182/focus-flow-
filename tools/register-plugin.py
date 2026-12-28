import io, json, os, shutil, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(root, 'native-android', 'com', 'hesham', 'focusflow')
dst = os.path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'hesham', 'focusflow')

if not os.path.isdir(dst):
    sys.exit('MISSING generated java dir: ' + dst)

for name in ('MainActivity.java', 'FloatingTimerPlugin.java', 'FloatingTimerService.java', 'PrayerAlarmsPlugin.java', 'AdhanReceiver.java', 'AdhanService.java', 'BootReceiver.java', 'AmbiencePlugin.java', 'AmbienceService.java', 'MediaPlugin.java', 'UpdatePlugin.java', 'EmoSpeechPlugin.java'):
    shutil.copyfile(os.path.join(src, name), os.path.join(dst, name))
    print('copied', name, os.path.getsize(os.path.join(dst, name)), 'bytes ->', dst)

man = io.open(os.path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), encoding='utf-8').read()
print('manifest has overlay service:', 'FloatingTimerService' in man)
print('manifest has USE_EXACT_ALARM:', 'USE_EXACT_ALARM' in man)

# Capacitor builds its plugin list from this file. Registering here as well as in
# MainActivity means the overlay survives even if a later step rewrites MainActivity.
pj = os.path.join(root, 'android', 'app', 'src', 'main', 'assets', 'capacitor.plugins.json')
# Capacitor reads this file as {"pkg": ..., "classpath": <fully qualified class>}.
# An entry written with "class" instead has no classpath, and the whole list fails
# to load, which is why LocalNotifications and Geolocation were missing at runtime
# while the two plugins registered by hand in MainActivity still worked.
entries = [
    {"pkg": "com.hesham.focusflow", "classpath": "com.hesham.focusflow.FloatingTimerPlugin"},
    {"pkg": "com.hesham.focusflow", "classpath": "com.hesham.focusflow.PrayerAlarmsPlugin"},
    {"pkg": "com.hesham.focusflow", "classpath": "com.hesham.focusflow.AmbiencePlugin"},
    {"pkg": "com.hesham.focusflow", "classpath": "com.hesham.focusflow.MediaPlugin"},
    {"pkg": "com.hesham.focusflow", "classpath": "com.hesham.focusflow.UpdatePlugin"},
    {"pkg": "com.hesham.focusflow", "classpath": "com.hesham.focusflow.EmoSpeechPlugin"},
]
if os.path.exists(pj):
    data = json.loads(io.open(pj, encoding='utf-8').read() or '[]')
    changed = False
    # normalise anything an older build wrote with "class"
    for x in data:
        if isinstance(x, dict) and 'classpath' not in x and x.get('class'):
            x['classpath'] = x['pkg'] + '.' + x['class']
            x.pop('class', None)
            changed = True
    for entry in entries:
        if not any(isinstance(x, dict) and x.get('classpath') == entry['classpath'] for x in data):
            data.append(entry)
            changed = True
    if changed:
        io.open(pj, 'w', encoding='utf-8').write(json.dumps(data, indent=2) + '\n')
    print('capacitor.plugins.json:', json.dumps(data))
else:
    print('WARNING: capacitor.plugins.json not found at', pj, '- relying on MainActivity.registerPlugin only')
