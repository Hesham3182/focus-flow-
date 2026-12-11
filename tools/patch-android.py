import io, os, re, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
man = os.path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml')
if not os.path.exists(man):
    sys.exit('AndroidManifest.xml not found: ' + man)
s = io.open(man, encoding='utf-8').read()
need = [
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />',
    '<uses-permission android:name="android.permission.USE_EXACT_ALARM" />',
    '<uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />',
    '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
]
add = [p for p in need if p not in s]
if add:
    m = re.search(r'<manifest[^>]*>\n', s)
    if not m:
        sys.exit('cannot find <manifest> tag')
    s = s[:m.end()] + '\n'.join('    ' + p for p in add) + '\n' + s[m.end():]
    io.open(man, 'w', encoding='utf-8').write(s)
print('permissions added:', len(add))
