// Service worker do Crônica: guarda o Crônica para uso offline depois do primeiro carregamento.
// Ao publicar uma nova versão, `npm run versao` muda VERSION e renova o cache.
const VERSION = 'cronica-3.1.1';
// Núcleo: sem qualquer um destes, a versão nova não é instalada (a anterior continua inteira).
const CORE = [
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
];
// Extras: ícones e fontes. Se algum falhar, o Crônica funciona com o ícone vetorial e fontes do sistema.
const EXTRAS = [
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
// cache: 'reload' busca direto do servidor — nunca mistura arquivo antigo do cache do navegador com a versão nova.
const fresh = (f) => new Request(f, { cache: 'reload' });

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    try {
      await c.addAll(CORE.map(fresh)); // tudo ou nada
    } catch (err) {
      await caches.delete(VERSION); // instalação incompleta não substitui a versão íntegra
      throw err;
    }
    await Promise.all(EXTRAS.map((f) => c.add(fresh(f)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const old = (await caches.keys()).filter((k) => k.startsWith('cronica-3.1.0') && k !== VERSION);
    await Promise.all(old.map((k) => caches.delete(k)));
    await self.clients.claim();
    // As telas abertas recarregam sozinhas quando for seguro (sem painel aberto ou texto sendo digitado).
    if (old.length) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'cronica-atualizado', version: VERSION });
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    // Página e scripts sempre da mesma versão: o HTML vem do cache desta versão; sem cache, da rede.
    e.respondWith(caches.open(VERSION).then((c) => c.match('index.html')).then((cached) => cached || fetch(req)));
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => cached || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
