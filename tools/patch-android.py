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

# v120: accept a share from other apps (a YouTube link, an audio link, plain text).
# Without this the app never appears in the Android share sheet.
import re as _re
s = io.open(man, encoding='utf-8').read()
if 'android.intent.action.SEND' not in s:
    m = _re.search(r'<activity[^>]*\.MainActivity[^>]*>.*?</activity>', s, _re.S)
    if m:
        block = m.group(0)
        if 'android:launchMode' not in block:
            block2 = block.replace('<activity', '<activity android:launchMode="singleTask"', 1)
        else:
            block2 = block
        filt = ('\n            <intent-filter>\n'
                '                <action android:name="android.intent.action.SEND" />\n'
                '                <category android:name="android.intent.category.DEFAULT" />\n'
                '                <data android:mimeType="text/plain" />\n'
                '            </intent-filter>\n'
                '        ')
        block3 = block2.replace('</activity>', filt + '</activity>', 1)
        s = s.replace(block, block3, 1)
        io.open(man, 'w', encoding='utf-8').write(s)
        print('share intent filter added; launchMode set:', 'launchMode' in block3)
    else:
        print('WARNING: MainActivity not found in the manifest, share filter NOT added')
else:
    print('share intent filter already present')
