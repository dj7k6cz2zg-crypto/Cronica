// Service worker do Crônica: guarda o app para uso offline depois do primeiro carregamento.
// Ao publicar uma nova versão, altere VERSION para renovar o cache.
const VERSION = 'cronica-3.0.3';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/engine.js',
  'js/cards.js',
  'js/util.js',
  'js/store.js',
  'js/anim.js',
  'icons/icon.svg',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'fonts/cinzel-latin-600-normal.woff2',
  'fonts/cinzel-latin-700-normal.woff2',
  'fonts/eb-garamond-latin-400-normal.woff2',
  'fonts/eb-garamond-latin-600-normal.woff2',
  'fonts/eb-garamond-latin-400-italic.woff2',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' busca direto do servidor — nunca guarda um arquivo antigo do cache do navegador
  // junto com a versão nova.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('cronica-3.0.0') && k !== VERSION);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // Havia versão anterior: recarrega as telas abertas para ninguém ficar preso no app antigo.
    if (old.length) {
      const wins = await self.clients.matchAll({ type: 'window' });
      for (const c of wins) { try { await c.navigate(c.url); } catch {} }
    }
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Navegação: tenta a rede rapidinho para pegar atualizações; sem rede, usa o cache.
    e.respondWith(
      caches.match('index.html').then((cached) => {
        const net = fetch(req).then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put('index.html', res.clone()));
          return res;
        }).catch(() => cached);
        return cached ? Promise.race([net, new Promise((r) => setTimeout(() => r(cached), 1500))]) : net;
      }),
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => cached || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') caches.open(VERSION).then((c) => c.put(req, res.clone()));
      return res;
    })),
  );
});
