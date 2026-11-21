// Troque a versão a cada publicação para o iPhone baixar os arquivos novos
const CACHE = 'financas-v1.1.0';
const ARQUIVOS = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest',
  'vendor/xlsx.mini.min.js', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Só arquivos do próprio app; chamadas ao Google passam direto
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(r => r ||
      fetch(e.request).then(resp => {
        const copia = resp.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return resp;
      }).catch(() => caches.match('index.html')))
  );
});
