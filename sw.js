/* Service worker: deixa o app abrir rápido e funcionar sem internet */
const VERSAO = 'su-v3';
const ARQUIVOS = ['./', 'index.html', 'app.js', 'config.js', 'pdf-lib.min.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png', 'icons/logo-pdf.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  /* Bibliotecas do Firebase (versão fixa): guarda e reutiliza */
  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(caches.open(VERSAO).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res;
    }));
    return;
  }
  if (url.origin !== location.origin) return;   /* banco de dados e login: direto na internet */
  /* Arquivos do app: tenta a internet (para pegar atualizações) e usa a cópia se estiver sem rede */
  e.respondWith(fetch(req).then(res => {
    if (res.ok) caches.open(VERSAO).then(c => c.put(req, res.clone()));
    return res;
  }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
});
