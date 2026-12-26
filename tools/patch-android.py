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
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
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
                '                <data android:mimeType="audio/*" />\n'
                '                <data android:mimeType="video/*" />\n'
                '                <data android:mimeType="image/*" />\n'
                '                <data android:mimeType="application/*" />\n'
                '            </intent-filter>\n'
                '            <intent-filter>\n'
                '                <action android:name="android.intent.action.SEND_MULTIPLE" />\n'
                '                <category android:name="android.intent.category.DEFAULT" />\n'
                '                <data android:mimeType="text/plain" />\n'
                '                <data android:mimeType="audio/*" />\n'
                '                <data android:mimeType="video/*" />\n'
                '                <data android:mimeType="image/*" />\n'
                '                <data android:mimeType="application/*" />\n'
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

# v121: the downloaded APK is handed to the installer through a FileProvider, which
# has to exist in the manifest and needs its paths file on disk.
s = io.open(man, encoding='utf-8').read()
if 'com.hesham.focusflow.fileprovider' not in s:
    provider = ('        <provider\n'
                '            android:name="androidx.core.content.FileProvider"\n'
                '            android:authorities="com.hesham.focusflow.fileprovider"\n'
                '            android:exported="false"\n'
                '            android:grantUriPermissions="true">\n'
                '            <meta-data\n'
                '                android:name="android.support.FILE_PROVIDER_PATHS"\n'
                '                android:resource="@xml/ff_paths" />\n'
                '        </provider>\n')
    s = s.replace('</application>', provider + '    </application>', 1)
    io.open(man, 'w', encoding='utf-8').write(s)
    print('fileprovider added')
else:
    print('fileprovider already present')

xml_dir = os.path.join(root, 'android', 'app', 'src', 'main', 'res', 'xml')
os.makedirs(xml_dir, exist_ok=True)
io.open(os.path.join(xml_dir, 'ff_paths.xml'), 'w', encoding='utf-8').write(
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<paths xmlns:android="http://schemas.android.com/apk/res/android">\n'
    '    <cache-path name="ff_cache" path="." />\n'
    '</paths>\n')
print('ff_paths.xml written')

# v132: the WebView refused the loopback player (http://127.0.0.1) because cleartext
# is off by default on targetSdk 28+, which is why a library item showed but tapping
# it did nothing. Cleartext stays allowed for the loopback hosts only.
io.open(os.path.join(xml_dir, 'ff_network.xml'), 'w', encoding='utf-8').write(
    '<?xml version="1.0" encoding="utf-8"?>\n'
    '<network-security-config>\n'
    '    <domain-config cleartextTrafficPermitted="true">\n'
    '        <domain includeSubdomains="false">127.0.0.1</domain>\n'
    '        <domain includeSubdomains="false">localhost</domain>\n'
    '    </domain-config>\n'
    '</network-security-config>\n')
print('ff_network.xml written')

s = io.open(man, encoding='utf-8').read()
if 'networkSecurityConfig' not in s:
    m = re.search(r'<application(\s)', s)
    if not m:
        sys.exit('cannot find <application> tag')
    s = s[:m.start()] + '<application android:networkSecurityConfig="@xml/ff_network"' + m.group(1) + s[m.end():]
    io.open(man, 'w', encoding='utf-8').write(s)
    print('networkSecurityConfig added')
else:
    print('networkSecurityConfig already present')
