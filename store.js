// Password, recipes and the shared plan. Everything the household saves is a small named
// value ("d/2027-01-04"). Changes show at once, are kept on the phone, and go to the
// database as soon as there's a connection. Every phone asks for news every few seconds.
import { API, KEY } from './config.js';

const LS = 'dinners.';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(LS + k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { v == null ? localStorage.removeItem(LS + k) : localStorage.setItem(LS + k, JSON.stringify(v)); } catch { /* private mode or full: carry on in memory */ } };

let auth = read('auth', null); // {token, key}
let docs = read('docs', {});
let ver = read('ver', 0);
let queue = read('queue', {}); // changes not yet in the database: name -> value or null
let sending = false;
let state = 'saved'; // saved · saving · offline
let timer = 0;
const listeners = new Set();
const tell = (what) => listeners.forEach((f) => f(what));
export const onChange = (f) => listeners.add(f);

async function rpc(fn, args) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(`${API}/rest/v1/rpc/${fn}`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', apikey: KEY },
      body: JSON.stringify(args),
    });
    if (res.status === 404) return { error: 'setup' };
    if (!res.ok) throw new Error(`http ${res.status}`);
    return await res.json();
  } finally { clearTimeout(t); }
}

// ---------------------------------------------------------------- signing in
export const signedIn = () => !!auth;

export async function unlock(password) {
  let r;
  try { r = await rpc('meals_unlock', { p_password: password }); } catch { return { error: 'offline' }; }
  if (r.error) return r;
  auth = { token: r.token, key: r.key };
  write('auth', auth);
  return {};
}

export function signOut() {
  clearTimeout(timer);
  auth = null; docs = {}; ver = 0; queue = {};
  for (const k of ['auth', 'docs', 'ver', 'queue']) write(k, null);
  tell('signed-out');
}

export async function loadRecipes() {
  const res = await fetch('recipes.bin');
  if (!res.ok) throw new Error('recipes');
  const buf = await res.arrayBuffer();
  const raw = Uint8Array.from(atob(auth.key), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const zipped = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(0, 12) }, key, buf.slice(12));
  return new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

// ---------------------------------------------------------------- the shared plan
export const all = () => docs;
export const status = () => state;
const setState = (s) => { if (s !== state) { state = s; tell('status'); } };
const persist = () => { write('docs', docs); write('ver', ver); write('queue', queue); };
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Saves {name: value or null}. Returns what was there before, so it can be undone.
export function save(changes) {
  const before = {};
  for (const [k, v] of Object.entries(changes)) {
    if (same(docs[k], v)) continue;
    before[k] = docs[k] ?? null;
    queue[k] = v ?? null;
    if (v == null) delete docs[k]; else docs[k] = v;
  }
  if (Object.keys(before).length) {
    docs = { ...docs };
    persist();
    setState('saving');
    tell('docs');
    schedule(250);
  }
  return before;
}

function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(sync, delay);
}

export async function sync() {
  if (!auth || sending) return;
  sending = true;
  clearTimeout(timer);
  const token = auth.token;
  const batch = Object.entries(queue).slice(0, 400);
  let next = document.hidden ? 0 : 12000;
  try {
    const r = await rpc('meals_sync', { p_token: token, p_since: ver, p_items: batch.map(([k, v]) => ({ k, v })) });
    if (auth?.token !== token) return;
    if (r.error === 'signed-out') { signOut(); return; }
    if (r.error) throw new Error(r.error);
    for (const [k, v] of batch) if (same(queue[k], v)) delete queue[k];
    let changed = false;
    if (ver === 0) { // first news on this phone: take the database's word for everything
      const fresh = { ...r.docs };
      for (const [k, v] of Object.entries(queue)) if (v == null) delete fresh[k]; else fresh[k] = v;
      changed = !same(fresh, docs);
      docs = fresh;
    } else {
      for (const [k, v] of Object.entries(r.docs)) {
        if (k in queue || same(docs[k], v)) continue; // our own newer change is still on its way
        changed = true;
        if (v == null) delete docs[k]; else docs[k] = v;
      }
      if (changed) docs = { ...docs };
    }
    ver = r.ver;
    persist();
    if (Object.keys(queue).length) next = 50; else setState('saved');
    if (changed) tell('docs');
  } catch {
    setState(Object.keys(queue).length ? 'offline' : 'saved');
    next = 8000;
  } finally {
    sending = false;
    if (auth && next) schedule(next);
  }
}

addEventListener('online', () => sync());
addEventListener('focus', () => sync());
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
