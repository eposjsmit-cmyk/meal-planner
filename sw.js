// Keeps a copy of the page, so the plan and shopping list open without signal.
// Always tries the internet first, so a new version shows up straight away.
const NAME = 'dinners-1';
const FILES = ['./', 'styles.css', 'app.js', 'store.js', 'logic.js', 'config.js', 'recipes.bin', 'icons/icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const ours = url.origin === location.origin, font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (e.request.method !== 'GET' || !(ours || font)) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME), kept = await cache.match(e.request, { ignoreSearch: ours });
    if (font && kept) return kept;
    try {
      const res = await fetch(e.request, { ...(ours ? { cache: 'no-cache' } : {}), ...(kept ? { signal: AbortSignal.timeout(4000) } : {}) });
      if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      if (kept) return kept;
      throw err;
    }
  })());
});
