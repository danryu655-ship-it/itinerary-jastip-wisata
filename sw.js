/* Liburan Seru — service worker (dukungan offline web)
   App shell (index.html + manifest + pustaka PDF.js + foto Mode
   Photowalk) disajikan dari cache supaya situs tetap bisa dibuka tanpa
   internet setelah pertama kali dimuat — termasuk melihat dokumen PDF
   (PDF.js ikut dibundel di repo, bukan dari CDN, jadi penampil PDF
   jalan offline) dan membuka Mode Photowalk (foto spot di
   photowalk-photos.js ikut di-precache). Logo tidak masuk daftar:
   logo sudah ter-embed sebagai data URI di index.html dan file
   logo-*.webp tidak ada di repo — memasukkannya membuat cache.addAll
   gagal total (404) dan service worker tidak pernah terpasang.
   Navigasi: network-first dengan fallback cache — update index.html
   tetap sampai ke user saat online. Aset shell lain:
   stale-while-revalidate (cache dulu, perbarui di latar belakang).
   Tile peta Mode Photowalk (tile.openstreetmap.org) di-cache
   runtime cache-first di cache terpisah yang tidak ikut terhapus saat
   versi shell naik, supaya peta yang pernah dimuat tetap tampil
   offline. Request lintas origin lain (font Google, foto Unsplash,
   Nominatim/OSRM) tidak dicegat: tetap butuh internet dan tidak
   merusak halaman saat offline (font fallback ke sistem, foto boleh
   tidak tampil; tile yang belum pernah dimuat menampilkan latar
   gelap dan rute/pin tetap jalan).
   Nama cache berversi; aktivasi menghapus cache lama, lalu
   skipWaiting + clients.claim supaya SW baru langsung mengambil alih. */
var CACHE = 'liburan-seru-v10';
var TILE_CACHE = 'liburan-seru-tiles-v1';
var SHELL = ['./', './index.html', './manifest.json', './pdfjs/pdf.min.js', './pdfjs/pdf.worker.min.js', './photowalk-photos.js'];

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
        return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== TILE_CACHE; })
          .map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.hostname === 'tile.openstreetmap.org') {
    // Tile peta Mode Photowalk: cache-first, simpan yang baru dimuat.
    e.respondWith(
      caches.open(TILE_CACHE).then(function (c) {
        return c.match(req).then(function (cached) {
          if (cached) return cached;
          return fetch(req).then(function (res) {
            if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
            return res;
          });
        });
      })
    );
    return;
  }
  if (url.origin !== self.location.origin) return; // CDN/font lain: lewat jaringan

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

  // Aset shell dicocokkan dengan path relatif dari direktori SW
  // (bukan hanya nama file) supaya sub-path seperti pdfjs/ ikut cocok.
  var dir = new URL('./', self.location.href).pathname;
  var rel = './' + url.pathname.substring(dir.length);
  if (SHELL.indexOf(rel) >= 0) {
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
