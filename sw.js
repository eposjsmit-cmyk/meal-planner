// Keeps a copy of the page, so the plan and shopping list open without signal.
// Tries the internet first, so a new version shows up straight away. Once that fails or takes
// too long, the next half minute uses the kept copy, so weak signal costs one wait, not one per file.
const NAME = 'dinners-1';
let weakUntil = 0;
const FILES = ['./', 'styles.css', 'app.js', 'store.js', 'logic.js', 'config.js', 'recipes.bin', 'icons/icon.svg'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const ours = url.origin === location.origin, font = /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (e.request.method !== 'GET' || !(ours || font)) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME), kept = await cache.match(e.request, { ignoreSearch: ours });
    if (kept && (font || Date.now() < weakUntil)) return kept;
    try {
      const res = await fetch(e.request, { ...(ours ? { cache: 'no-cache' } : {}), ...(kept || font ? { signal: AbortSignal.timeout(3000) } : {}) });
      if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      if (ours) weakUntil = Date.now() + 30000;
      if (kept) return kept;
      throw err;
    }
  })());
});
