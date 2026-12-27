// Keeps the app on the newest version. sw.js fetches it in the background; this looks for it
// when the app opens, comes back on screen or gets internet, and switches when nobody is busy.
// It leans on no other file, so a fault in a screen can't stop the repair from arriving.
const sw = ['localhost', '127.0.0.1'].includes(location.hostname) ? null : navigator.serviceWorker;
const FLAG = 'dinners.updated';
let reg = null, last = 0;
let had = !!sw?.controller; // false on the very first visit: nothing older to replace
let touched = false; // tapped or typed since the app came on screen
let newer = false; // a new version is ready to be opened
let wanted = false, later = false, holding = () => false;

export let version = ''; // "2026-12-27-0930-1a2b3c4d"
export const fresh = (() => { try { const on = !!sessionStorage.getItem(FLAG); sessionStorage.removeItem(FLAG); return on; } catch { return false; } })(); // just switched
let tellVersion;
export const known = new Promise((r) => { tellVersion = r; });
export const holdWhen = (f) => { holding = f; };

const typing = () => [...document.querySelectorAll('input, textarea')].some((i) => i.value && /^(text|search|password|textarea)$/.test(i.type));
const busy = () => !!document.querySelector('dialog[open]') || typing() || holding();
const goodMoment = () => !busy() && (document.hidden || (!touched && scrollY < 10));

function switchOver() {
  wanted = true;
  try { sessionStorage.setItem(FLAG, '1'); } catch { /* only the "updated" message is lost */ }
  if (reg?.waiting) reg.waiting.postMessage('use'); else location.reload();
}
function ready() {
  newer = true;
  if (wanted || goodMoment()) switchOver(); else offer();
}
function offer() {
  if (later || document.hidden || document.getElementById('fresh')) return;
  const el = Object.assign(document.createElement('div'), { id: 'fresh' });
  el.setAttribute('role', 'status');
  el.innerHTML = '<div class="toast"><span>A new version is ready.</span><button>Update</button><button>Later</button></div>';
  const [now, wait] = el.querySelectorAll('button');
  now.onclick = () => { now.textContent = 'Updating…'; switchOver(); };
  wait.onclick = () => { later = true; el.remove(); };
  document.body.append(el);
}

// Asks for a newer version: 'newest', 'coming' or 'offline'.
async function look() {
  if (!reg) return 'offline';
  last = Date.now();
  try {
    await Promise.race([reg.update(), new Promise((_, no) => setTimeout(no, 20000))]);
  } catch { return 'offline'; }
  return newer || reg.installing || reg.waiting ? 'coming' : 'newest';
}
export async function lookNow() { // asked for by hand, so switch as soon as it's here
  const found = await look();
  if (found === 'coming') { wanted = true; if (reg.waiting) ready(); }
  return found;
}

function watch(worker) {
  worker?.addEventListener('statechange', () => {
    if (worker.state === 'installed' && had) ready();
    if (worker.state === 'redundant') wanted = false; // the download broke off; the next look tries again
  });
}
if (sw) {
  sw.addEventListener('message', (e) => { if (e.data?.version) { version = e.data.version; tellVersion(); } });
  sw.controller?.postMessage('version');
  sw.addEventListener('controllerchange', () => {
    if (!had) { had = true; sw.controller?.postMessage('version'); return; }
    if (wanted || goodMoment()) location.reload(); else { newer = true; offer(); }
  });
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { touched = true; }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (newer && !busy()) switchOver(); return; }
    touched = false; later = false;
    if (newer) ready(); else if (Date.now() - last > 60000) look();
  });
  addEventListener('online', look);
  setInterval(() => { if (!document.hidden && !newer) look(); }, 30 * 60000);
  sw.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    reg = r;
    watch(r.installing);
    r.addEventListener('updatefound', () => watch(r.installing));
    if (r.waiting && had) ready(); else look();
  }).catch(() => {});
}
