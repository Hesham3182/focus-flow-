import io, os, re, shutil, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = os.path.join(root, 'native-android', 'com', 'hesham', 'focusflow')
dst = os.path.join(root, 'android', 'app', 'src', 'main', 'java', 'com', 'hesham', 'focusflow')
if not os.path.isdir(dst):
    sys.exit('missing generated java dir: ' + dst)
for name in ('MainActivity.java', 'FloatingTimerPlugin.java', 'FloatingTimerService.java', 'PrayerAlarmsPlugin.java', 'AdhanReceiver.java', 'AdhanService.java', 'BootReceiver.java', 'AmbiencePlugin.java', 'AmbienceService.java'):
    shutil.copyfile(os.path.join(src, name), os.path.join(dst, name))

man = os.path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml')
s = io.open(man, encoding='utf-8').read()

perms = [
    'android.permission.SYSTEM_ALERT_WINDOW',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
    'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
]
add = []
for p in perms:
    line = '<uses-permission android:name="%s" />' % p
    if line not in s:
        add.append(line)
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
