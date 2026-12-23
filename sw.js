/* Service Worker: hält alle App-Dateien offline vor.
   Nach jeder Änderung an den App-Dateien VERSION erhöhen, damit die Geräte die neue Fassung laden. */
const VERSION = 'v11';
const CACHE = 'baustellen-protokoll-' + VERSION;
const DATEIEN = [
  './',
  './index.html',
  './app.js',
  './export.js',
  './style.css',
  './manifest.webmanifest',
  './vendor/pico.min.css',
  './vendor/alpine.min.js',
  './vendor/dexie.min.js',
  './vendor/jspdf.umd.min.js',
  './vendor/exceljs.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', ev => {
  // cache: 'reload' holt die Dateien wirklich vom Server. Ohne das kämen sie bis zu 10 Minuten lang aus dem
  // Browser-Zwischenspeicher (GitHub Pages: max-age=600), und die alte Fassung landete dauerhaft im neuen Cache.
  const frisch = DATEIEN.map(d => new Request(d, { cache: 'reload' }));
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(frisch)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', ev => {
  ev.waitUntil(
    caches.keys()
      .then(namen => Promise.all(namen.filter(n => n.startsWith('baustellen-protokoll-') && n !== CACHE).map(n => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Seitenaufrufe (auch mit #/… oder ?…): immer die App-Seite aus dem Cache
  if (req.mode === 'navigate') {
    ev.respondWith(
      caches.match('./index.html').then(r => r || fetch(req))
    );
    return;
  }
  ev.respondWith(
    caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req).then(antwort => {
      if (antwort.ok) {
        const kopie = antwort.clone();
        caches.open(CACHE).then(c => c.put(req, kopie));
      }
      return antwort;
    }))
  );
});
