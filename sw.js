/* Liburan Seru — service worker (dukungan offline web)
   App shell (index.html + 2 logo) disajikan dari cache supaya situs
   tetap bisa dibuka tanpa internet setelah pertama kali dimuat.
   Navigasi: network-first dengan fallback cache — update index.html
   tetap sampai ke user saat online. Aset shell lain:
   stale-while-revalidate (cache dulu, perbarui di latar belakang).
   Request lintas origin (font Google, foto Unsplash, Nominatim/OSRM)
   tidak dicegat: tetap butuh internet dan tidak merusak halaman saat
   offline (font fallback ke sistem, foto boleh tidak tampil).
   Nama cache berversi; aktivasi menghapus cache lama, lalu
   skipWaiting + clients.claim supaya SW baru langsung mengambil alih. */
var CACHE = 'liburan-seru-v1';
var SHELL = ['./', './index.html', './logo-full.webp', './logo-icon.webp', './manifest.json'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // CDN/font/peta: lewat jaringan

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        return res;
      }).catch(function () { return caches.match('./index.html'); })
    );
    return;
  }

  var base = './' + url.pathname.split('/').pop();
  if (SHELL.indexOf(base) >= 0) {
    e.respondWith(
      caches.match(req).then(function (cached) {
        var net = fetch(req).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return res;
        }).catch(function () { return cached; });
        return cached || net;
      })
    );
    return;
  }
  // same-origin lain (mis. manifest.json): lewat jaringan apa adanya
});
