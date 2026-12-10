/* Service worker: guarda la app para usarla sin conexión. Los PDF y los pases no pasan por aquí:
   se importan con el JSON privado y viven en IndexedDB, solo en el dispositivo. */
const CACHE = 'viaje-edimburgo-v1';
const SHELL = ['./', 'index.html', 'apple.css', 'app.css', 'app.js', 'data.js', 'engine.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js', 'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(SHELL);
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// App: primero la red (para recibir cambios) y, sin conexión, la caché.
// Iconos, pdf.js y Leaflet: primero la caché. Los mosaicos del mapa no se guardan.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const put = res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; };
  const cacheFirst = /\.(png|svg)$/i.test(url.pathname) || url.pathname.includes('/vendor/');
  e.respondWith(cacheFirst
    ? caches.match(e.request).then(hit => hit || fetch(e.request).then(put))
    : fetch(e.request).then(put).catch(() =>
        caches.match(e.request, { ignoreSearch: true }).then(hit => hit || caches.match('index.html'))));
});
