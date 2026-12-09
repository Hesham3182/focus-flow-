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
