// Hangeul PWA. Scope-specific names protect other projects on github.io.
const SCOPE = self.registration.scope;
const PREFIX = `hangeul:${SCOPE}:`;
const CACHE = `${PREFIX}v14`;
const url = path => new URL(path, SCOPE).href;
const HOME = url('./');
const INDEX = url('./index.html');
const ASSETS = [
  './index.html', './style.css', './app.js', './engine.js',
  './revision.js', './data/revision.json', './data/vocabulary.json', './data/conjugations.json', './conjugation.js', './conjugation-training.js', './manifest.webmanifest',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-1024.png'
].map(url);
const KNOWN = new Set(ASSETS);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(asset => new Request(asset, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const requested = new URL(request.url);
  requested.search = '';
  const path = requested.href;
  const navigation = request.mode === 'navigate' && (path === HOME || path === INDEX);
  if (!navigation && !KNOWN.has(path)) return;
  const key = navigation ? INDEX : path;
  // Network first: vocabulary and code updates are picked up when online.
  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: 'no-store' });
      if (response.ok && response.type === 'basic') {
        try {
          const cache = await caches.open(CACHE);
          await cache.put(key, response.clone());
        } catch (error) {
          console.warn('Hangeul cache update:', error);
        }
        return response;
      }
      if (response.ok) return response;
      const cached = await caches.match(key, { cacheName: CACHE });
      return cached || response;
    } catch (error) {
      const cached = await caches.match(key, { cacheName: CACHE });
      if (cached) return cached;
      throw error;
    }
  })());
});
