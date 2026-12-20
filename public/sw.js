/* DownHub service worker (PWA).
   Estratégia simples e segura:
   - /api/* : sempre rede (nunca cachear resolução/download).
   - resto (HTML/CSS/JS/ícones): cache-first com fallback para a rede.
   Não toca em nada do YouTube: só acelera o carregamento do app. */
const CACHE = 'downhub-v2';
const CORE = ['/', '/index.html', '/manifest.webmanifest', '/icons/bear.svg', '/icons/bear-192.png', '/icons/bear-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(CORE)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // API nunca vai para o cache.
  if (url.pathname.startsWith('/api/')) return;
  // Navegação (HTML): rede primeiro, pra nunca servir versão velha do app.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('/index.html', copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((res) => {
          if (res.ok && url.origin === self.location.origin) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
