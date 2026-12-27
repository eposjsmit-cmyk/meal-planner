// Keeps the whole app on the phone, so it opens at once and without signal.
// A new version is fetched in the background, all of it or nothing: every file must match its
// fingerprint below, so old and new files never mix. update.js then says when to switch.
// The next lines are written by dev/stamp.mjs. A version only reaches phones once they change.
const VERSION = '2026-12-27-1444-4eba407b';
const FILES = {
  './': 'sha256-kxi4wURBUF8vPOfB8qej+FdoYBXCsoCHDIm5UkF0z1M=',
  'styles.css': 'sha256-fQKfy6vFaWCLWXnjpiHjylppFrGN5lvitIBxMA3rgew=',
  'app.js': 'sha256-HQ5RCchgbSoxsFeBi2UzSXy539T+nNHjzGaRt40JDlE=',
  'update.js': 'sha256-NJeVSsQ2u7pL/vPYmjjOU/96k0TFhu6y547MQ+Lk+YI=',
  'store.js': 'sha256-ReSDhTKYBw4omzVPxDz5KYYJhbz+7NxaMyQa3XjEL98=',
  'logic.js': 'sha256-8GvzJaAJEIm+Zq/0kwj/gLnsdEQDFrS9KLsUsk+J3Cw=',
  'config.js': 'sha256-/lIhZ/SFNYiTnWi6trLugsBpbohDqSJU9Vbed7Pjx8o=',
  'recipes.bin': 'sha256-abkLVNqNQ2kjiOjaIpz5QtsECCIQsFHYh3sHPwhkWKU=',
  'icons/icon.svg': 'sha256-iemEzvBAka9I0Gnh4U/p6PDU5IE3Mwh3yO29WNPEkmA=',
};
const NAME = `dinners-${VERSION}`, FONTS = 'dinners-fonts';
const HOME = new URL('./', location).href;
const named = (f) => `${HOME}${f.replace('./', '')}?v=${FILES[f].slice(7, 23).replace(/[+/]/g, '-')}`;

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(NAME), names = Object.keys(FILES);
  await Promise.all(names.map(async (f) => {
    const res = await caches.match(named(f)) // unchanged since the last version, or here from an earlier try
      || await fetch(named(f), { cache: 'no-cache', integrity: FILES[f] });
    if (!res.ok) throw new Error(`${f}: ${res.status}`);
    await cache.put(named(f), res);
  }));
  if ((await (await caches.open(NAME)).keys()).length < names.length) throw new Error('not complete');
  if (await caches.has('dinners-1')) await self.skipWaiting(); // the first versions couldn't ask for this themselves
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  if (!self.registration.installing) for (const k of await caches.keys()) if (k.startsWith('dinners-') && ![NAME, FONTS].includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => {
  if (e.data === 'use') self.skipWaiting();
  if (e.data === 'version') e.source.postMessage({ version: VERSION });
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = e.request.url.split(/[?#]/)[0];
  if (/^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url)) return e.respondWith(font(e.request));
  if (!url.startsWith(HOME)) return;
  const f = url.slice(HOME.length).replace(/^(index\.html)?$/, './');
  if (Object.hasOwn(FILES, f)) e.respondWith(caches.open(NAME).then((c) => c.match(named(f))).then((kept) => kept || fetch(e.request)));
});
async function font(request) {
  const cache = await caches.open(FONTS), kept = await cache.match(request);
  if (kept) return kept;
  const res = await fetch(request, { signal: AbortSignal.timeout(8000) }); // a hanging font would hold up a new version
  if (res.ok || res.type === 'opaque') cache.put(request, res.clone());
  return res;
}
