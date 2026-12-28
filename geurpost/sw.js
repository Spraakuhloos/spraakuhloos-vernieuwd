/* GEURPOST — zorgt dat de app ook zonder internet opent. Altijd eerst het
   netwerk, zodat een nieuwe versie meteen zichtbaar is; anders de kopie. */
const DOOS = 'geurpost-1';
const NODIG = ['index.html', 'stijl.css', 'app.js', 'hulp.js', 'post.js', 'protocol.js', 'geuren.js', 'instellingen.js',
  'vendor/mqtt-5.18.1.min.js', 'vendor/qrcode-2.0.4.mjs', 'logo.png', 'app.webmanifest', 'iconen/icoon-192.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(DOOS).then((d) => d.addAll(NODIG)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((n) => Promise.all(n.filter((x) => x.startsWith('geurpost-') && x !== DOOS).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('.bin')) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const kopie = r.clone(); caches.open(DOOS).then((d) => d.put(e.request, kopie)); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
