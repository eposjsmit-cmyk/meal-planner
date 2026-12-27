// The screens. Each one is drawn from the saved plan; every tap is handled in `acts` below.
import * as store from './store.js';
import * as L from './logic.js';
import * as update from './update.js';

const $ = (s, el = document) => el.querySelector(s);
const app = $('#app'), sheet = $('#sheet'), sheetBody = $('#sheet-body'), toastEl = $('#toast');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

let data = null, byKey = new Map(), checker = null;
let docs = store.all();
const today = () => L.todayIso();
const people = () => docs['p/people'] ?? L.PEOPLE; // what's usual; a week or a meal can have its own number
const weekPeople = () => L.weekPeople(docs, view.monday);
const upTo20 = (n) => Math.min(20, Math.max(1, n));
const levelName = (l) => data.levels[l].n;
const listed = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// The three meals. A slot like "l/2027-01-04" says which meal of which day.
const M = Object.fromEntries(L.MEALS.map((m) => [m.k, m]));
const mealName = (at) => M[L.mealOf(at)].n.toLowerCase();
const dayMeal = (at) => `${L.longDate(L.dateOf(at))}, ${mealName(at)}`;
const dayOf = (at) => L.DAYS[L.weekday(L.dateOf(at))];
const mealsSaid = (meals) => listed(L.MEALS.filter((m) => meals.includes(m.k)).map((m) => m.many));
function counted(slots) { // "7 breakfasts and 5 dinners"
  return listed(L.MEALS.map((m) => [slots.filter((s) => L.mealOf(s) === m.k).length, m]).filter(([n]) => n).map(([n, m]) => plural(n, m.n.toLowerCase(), m.many)));
}

// ---------------------------------------------------------------- pictures
const svg = (d, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  week: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  book: svg('<path d="M5 4.5h11.5A2.5 2.5 0 0 1 19 7v13H7.5A2.5 2.5 0 0 1 5 17.500zM5 17.500A2.500 2.500 0 0 1 7.500 15H19M9 8.500h6"/>'),
  bag: svg('<path d="M4.500 9h15l-1.400 9.200a2 2 0 0 1-2 1.800H7.900a2 2 0 0 1-2-1.800zM8 9l3-5.500M16 9l-3-5.500"/>'),
  rules: svg('<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.500" cy="7" r="2.500"/><circle cx="8.500" cy="17" r="2.500"/>'),
  left: svg('<path d="M14.500 5.500 8 12l6.500 6.500"/>'),
  right: svg('<path d="M9.500 5.500 16 12l-6.500 6.500"/>'),
  down: svg('<path d="m6 9.500 6 6 6-6"/>'),
  again: svg('<path d="M3.500 7.500h3.200c4.300 0 6.300 9 10.600 9h3.200M3.500 16.500h3.200c1.500 0 2.700-1.100 3.700-2.600M13.600 10.100c1-1.500 2.200-2.600 3.700-2.600h3.200M18 4.500l3 3-3 3M18 13.500l3 3-3 3"/>'),
  heart: svg('<path d="M12 20S4 15.200 4 9.300A4.300 4.300 0 0 1 12 7.200a4.300 4.300 0 0 1 8 2.100C20 15.200 12 20 12 20z"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  check: svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>'),
  search: svg('<circle cx="10.500" cy="10.500" r="6"/><path d="m15 15 5 5"/>'),
  people: svg('<circle cx="9" cy="8.5" r="3.5"/><path d="M2.8 19.5c.4-3.800 3-5.800 6.200-5.800s5.800 2 6.200 5.800M16 5.300a3.300 3.300 0 0 1 0 6.400M17.800 14.200c2 .7 3.200 2.500 3.400 5.300"/>'),
  out: svg('<path d="M7 3.500v6a2 2 0 0 0 4 0v-6M9 11.500v9M16.500 20.500v-7M16.500 13.500c-2 0-2.500-2-2.500-4.500s1-5.500 2.500-5.500z"/>'),
  swap: svg('<path d="M4 8.500h14M14.500 5l3.500 3.500-3.500 3.500M20 15.500H6M9.500 12 6 15.500 9.500 19"/>', 'swapmark'),
  link: svg('<path d="M14 5h5v5M19 5l-8 8M10 6H7a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-3"/>'),
};
const FOOD = {
  Chicken: ['chicken', '<path d="M14.800 4c3.400-.9 6.300 2 5.300 5.500-.9 3.300-4.300 5.100-7.700 5.300l-2.600 2.600a2.050 2.050 0 1 1-2.700 2 2.050 2.050 0 1 1-1.500-2.800l3-3C8.700 9.900 10.900 5 14.800 4z"/>'],
  Beef: ['beef', '<path d="M5.500 6.300C9 3 16 3.200 19 7c2.700 3.500 1.200 8.300-2.500 9.300-3 .8-4.200 0-6.200 2-1.900 1.900-5.300 1.500-6.300-1.500C2.900 13.500 3 8.700 5.500 6.300z"/><circle cx="9" cy="10" r="2"/>'],
  Seafood: ['fish', '<path d="M2.800 12c3-5 9.200-6.200 13.200-1.900l4.500-3.300v10.400L16 13.900C12 18.200 5.800 17 2.800 12z"/><path d="M7.600 11.200v.1"/>'],
  Eggs: ['eggs', '<path d="M12 3.200c3.600 0 6.700 5.700 6.700 10.200a6.700 6.700 0 0 1-13.400 0c0-4.500 3.100-10.200 6.700-10.200z"/>'],
  'Meat-free': ['green', '<path d="M5 19.500C3.500 10.500 8.500 4 20 4c.500 11.500-6 16.500-15 15.500zM5 19.500 13.500 11"/>'],
  Ostrich: ['ostrich', '<path d="M5.500 6.300C9 3 16 3.200 19 7c2.700 3.500 1.200 8.300-2.500 9.300-3 .8-4.200 0-6.200 2-1.900 1.900-5.300 1.500-6.300-1.500C2.900 13.500 3 8.700 5.500 6.300z"/><circle cx="9" cy="10" r="2"/>'],
  Bowl: ['ostrich', '<path d="M3.500 11.500h17a8.500 8.500 0 0 1-5.500 8h-6a8.500 8.500 0 0 1-5.500-8zM8 8c-1.300-1.300 1-2 0-3.500M12 8c-1.300-1.300 1-2 0-3.500M16 8c-1.300-1.300 1-2 0-3.500"/>'],
  'Bacon or ham': ['bacon', '<path d="M3.500 8.500c3-3.500 5.500 2 8.500 0s5.500-2.500 8.500 0M3.500 15.500c3-3.500 5.500 2 8.500 0s5.500-2.500 8.500 0"/>'],
};
// Oats, pancakes and the like get a bowl: an egg in the batter doesn't make them eggs.
const food = (r) => (r.t !== 'Main' && r.t !== 'Side' && r.y !== 'eggs' && ['Eggs', 'Meat-free'].includes(r.p) ? FOOD.Bowl : FOOD[r.p]) || FOOD.Beef;
const foodClass = (r) => food(r)[0];
const tile = (r) => `<span class="tile ${foodClass(r)}">${svg(food(r)[1])}</span>`;
const logo = `<svg class="logo" viewBox="0 0 64 64" aria-hidden="true"><circle class="plate" cx="32" cy="32" r="13"/>${Array.from({ length: 7 }, (_, n) => {
  const a = (n / 7) * 2 * Math.PI - Math.PI / 2;
  return `<circle class="d${n}" cx="${(32 + 23 * Math.cos(a)).toFixed(1)}" cy="${(32 + 23 * Math.sin(a)).toFixed(1)}" r="4.2"/>`;
}).join('')}</svg>`;

// ---------------------------------------------------------------- where we are
const TABS = [['week', 'Week', I.week], ['recipes', 'Recipes', I.book], ['shopping', 'Shopping', I.bag], ['rules', 'Exodus', I.rules]];
const view = { tab: 'week', monday: L.mondayOf(today()) };
const find = { q: '', type: 'Main', protein: '', fav: false, fits: true, more: 60, for: null };
let stack = []; // open sheets, newest last

function go(change, push = true) {
  Object.assign(view, change);
  const st = { ...view, depth: 0 };
  const url = view.tab === 'week' ? '#week' : `#${view.tab}`;
  if (push) history.pushState(st, '', url); else history.replaceState(st, '', url);
  draw();
  if (change.tab) scrollTo(0, 0);
}
addEventListener('popstate', (e) => {
  const st = e.state || { tab: TABS.some(([t]) => `#${t}` === location.hash) ? location.hash.slice(1) : 'week', monday: view.monday, depth: 0 };
  stack.length = Math.min(stack.length, st.depth || 0);
  const moved = st.tab !== view.tab;
  view.tab = st.tab; view.monday = st.monday;
  if (!stack.length) find.for = null;
  if (data) { draw(); drawSheet(); if (moved) scrollTo(0, 0); }
});
function open(render, cls = '') {
  stack.push({ render, cls });
  history.pushState({ ...view, depth: stack.length }, '', location.hash);
  drawSheet(true);
}
const back = () => stack.length && history.back();
const closeAll = () => stack.length && history.go(-stack.length);
sheet.addEventListener('cancel', (e) => { e.preventDefault(); back(); });
sheet.addEventListener('close', () => closeAll());
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeAll(); });

// Redraws without losing what someone is typing or where they've scrolled.
function put(el, html) {
  const a = document.activeElement;
  const keep = a && el.contains(a) && a.id ? { id: a.id, value: a.value, s: a.selectionStart, e: a.selectionEnd, text: /^(search|text|password|textarea)$/.test(a.type) } : null;
  const focusKey = !keep && a && el.contains(a) ? a.dataset?.key : null;
  el.innerHTML = html;
  if (keep) {
    const n = document.getElementById(keep.id);
    if (n) { n.focus({ preventScroll: true }); if (keep.text) { n.value = keep.value; n.setSelectionRange(keep.s, keep.e); } }
  } else if (focusKey) el.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
}
function drawSheet(fresh = false) {
  const top = stack[stack.length - 1];
  if (!top) { if (sheet.open) sheet.close(); sheetBody.innerHTML = ''; document.documentElement.classList.remove('locked'); return; }
  const y = top.y ?? 0;
  sheet.className = top.cls;
  put(sheetBody, top.render());
  if (!sheet.open) sheet.showModal();
  document.documentElement.classList.add('locked');
  sheetBody.scrollTop = fresh ? 0 : y;
  if (fresh) ($('[autofocus]', sheetBody) || $('h2', sheetBody))?.focus({ preventScroll: true });
}
sheetBody.addEventListener('scroll', () => { const t = stack[stack.length - 1]; if (t) t.y = sheetBody.scrollTop; }, { passive: true });

let toastTimer;
let undoWith = null;
function toast(text, undo) {
  undoWith = undo && Object.keys(undo).length ? undo : null;
  const html = `<div class="toast"><span>${esc(text)}</span>${undoWith ? '<button data-act="undo">Undo</button>' : ''}</div>`;
  toastEl.innerHTML = html;
  if (stack.length) sheet.append(toastEl); else document.body.append(toastEl); // stay on top of an open sheet
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.innerHTML = ''; }, undoWith ? 7000 : 3500);
}

// ---------------------------------------------------------------- shared bits
const syncText = { saved: 'Saved', saving: 'Saving…', offline: 'Offline. Will save later' };
const nav = () => `<nav class="tabs" aria-label="Main">${TABS.map(([t, name, icon]) =>
  `<button data-act="tab" data-tab="${t}" data-key="tab-${t}" ${view.tab === t ? 'aria-current="page"' : ''}>${icon}<span>${t === 'rules' ? esc(data.plan) : name}</span></button>`).join('')}</nav>`;

function weekBar() {
  const now = L.mondayOf(today());
  const off = L.daysBetween(now, view.monday) / 7;
  const when = off === 0 ? 'This week' : off === 1 ? 'Next week' : off === -1 ? 'Last week' : view.monday.slice(0, 4);
  return `<div class="weekbar">
    <button class="round" data-act="shift" data-by="-7" data-key="prev" aria-label="Week before">${I.left}</button>
    <button class="which" data-act="calendar" data-key="which"><small>${when}</small><b>${L.weekLabel(view.monday)}${I.down}</b></button>
    <button class="round" data-act="shift" data-by="7" data-key="next" aria-label="Week after">${I.right}</button>
  </div>`;
}
const peoplePill = () => `<button class="strict" data-act="people-sheet" data-key="people-sheet" aria-label="Cooking for ${plural(weekPeople(), 'person', 'people')}, change">${I.people}<span>${plural(weekPeople(), 'person', 'people')}${weekPeople() !== people() ? ' this week' : ''}</span>${I.down}</button>`;
const band = (inner) => `<header class="band"><div class="wrap"><div class="top"><span class="brand">${logo}Our Dinners</span><span class="sync ${store.status()}" id="sync">${syncText[store.status()]}</span>${nav()}</div>${inner}</div></header>`;

function fitText(c, level) {
  if (!level) return '';
  if (c.fit === 'no') return `doesn't fit ${levelName(level)}`;
  return c.swaps ? plural(c.swaps, 'swap') : 'no swaps';
}
const meta = (parts) => parts.filter(Boolean).join(' · ');
const mainOf = (d) => byKey.get(d?.i?.[0]?.k);

function stepper(label, value, act, extra = '') {
  return `<div class="stepper"><span>${label}</span><div>
    <button class="round soft" data-act="${act}" data-by="-1" data-key="${act}-less" ${extra} aria-label="Fewer people" ${value <= 1 ? 'disabled' : ''}>${I.minus}</button>
    <output>${value}</output>
    <button class="round soft" data-act="${act}" data-by="1" data-key="${act}-more" ${extra} aria-label="More people" ${value >= 20 ? 'disabled' : ''}>${I.plus}</button></div></div>`;
}

// The four choices: Off, Light, Medium, Strict
function levelCards(current, act) {
  const all = data.recipes.filter((r) => r.t === 'Main' || r.t === 'Breakfast');
  return `<div class="levels" role="radiogroup" aria-label="How strict">${data.levels.map((l, i) => {
    const fit = all.map((r) => [r, checker(r, docs, i)]).filter(([, c]) => c.fit !== 'no'), n = (t) => fit.filter(([r]) => r.t === t).length;
    const each = fit.reduce((s, [, c]) => s + c.swaps, 0) / (fit.length || 1);
    return `<button role="radio" aria-checked="${current === i}" class="level" data-act="${act}" data-level="${i}" data-key="${act}-${i}">
      <span class="meter m${i}" aria-hidden="true"><i></i><i></i><i></i></span>
      <span><b>${esc(l.n)}</b><small>${esc(l.d)}</small><em>${n('Main')} dinners and lunches, ${n('Breakfast')} breakfasts${i ? `, ${each < 0.75 ? 'most with no swaps' : `about ${plural(Math.round(each), 'swap')} each`}` : ''}</em></span></button>`;
  }).join('')}</div>`;
}

// ---------------------------------------------------------------- Week
function mealRow(at) {
  const date = L.dateOf(at), d = docs[at], mode = L.nightMode(docs, at), level = L.levelFor(docs, at), past = date < today();
  const r = mainOf(d), name = `<em>${M[L.mealOf(at)].n}</em>`, nightOff = mode === 'free' && L.weekLevel(docs, L.mondayOf(date), 'd') > 0;
  let what, side = '';
  if (r) {
    const c = checker(r, docs, level, d.i[0]);
    const extra = d.i.slice(1).map((x) => byKey.get(x.k)?.n).filter(Boolean);
    const n = L.peopleFor(docs, at);
    const bits = [r.c && `${Math.round(r.c)} kcal`, d.i[0].w && level ? 'as written' : c.fit === 'no' ? '' : level && c.swaps ? plural(c.swaps, 'swap') : '', nightOff ? 'night off' : '', n !== L.weekPeople(docs, L.mondayOf(date)) && `for ${n}`];
    what = `${tile(r)}<span class="what"><b>${esc(r.n)}</b><small>${[name, ...bits.filter(Boolean).map(esc)].join(' · ')}</small>${extra.length ? `<small class="with">with ${esc(extra.join(', '))}</small>` : ''}${c.fit === 'no' ? `<small class="warn">Doesn't fit ${esc(levelName(level))}</small>` : ''}</span>`;
  } else if (d?.s || mode === 'off') {
    const label = d?.s === 'out' ? 'Eating out' : d?.s === 'left' ? 'Leftovers' : 'Not cooking';
    what = `<span class="tile plain">${d?.s === 'left' ? I.again : I.out}</span><span class="what quiet"><b>${label}</b><small>${name}</small></span>`;
  } else {
    what = `<span class="tile empty">${past ? '' : I.plus}</span><span class="what quiet"><b>${past ? 'Nothing planned' : `Choose a ${mealName(at)}`}</b>${nightOff ? '<small>night off, anything goes</small>' : ''}</span>`;
  }
  if (!past && !d?.s && !(mode === 'off' && !r)) {
    side = `<button class="round soft" data-act="shuffle" data-at="${at}" data-key="sh-${at}" aria-label="${r ? 'Pick something else' : 'Pick something'} for ${dayOf(at)}, ${mealName(at)}" title="${r ? 'Something else' : 'Pick for me'}">${I.again}</button>`;
  }
  return `<div class="meal"><button class="row" data-act="meal" data-at="${at}" data-key="n-${at}" aria-label="${esc(`${dayMeal(at)}: ${r ? r.n : 'open'}`)}">${what}</button>${side}</div>`;
}
// Breakfast and lunch only take up a row once there's something in them.
function dayCard(date) {
  const past = date < today(), now = date === today(), slots = L.slotsOf([date]), planned = slots.filter((s) => docs[s]);
  const rows = slots.filter((s) => docs[s] || (L.mealOf(s) === 'd' && !(past && planned.length)));
  const add = past ? [] : slots.filter((s) => !rows.includes(s));
  return `<li class="day ${now ? 'now' : ''} ${past ? 'past' : ''}"><span class="when"><b>${now ? 'Today' : L.DAYS[L.weekday(date)].slice(0, 3)}</b><i>${L.dayNum(date)}</i></span>
    <div class="meals">${rows.map(mealRow).join('')}${add.length ? `<div class="add">${add.map((s) => `<button data-act="meal" data-at="${s}" data-key="n-${s}" aria-label="Add ${mealName(s)} on ${dayOf(s)}">${I.plus}${M[L.mealOf(s)].n}</button>`).join('')}</div>` : ''}</div></li>`;
}
const mealPicks = () => { const on = L.autoMeals(docs); return `<div class="picks" role="group" aria-label="Which meals to suggest">${L.MEALS.map((m) => `<button class="pickmeal" data-act="auto-meal" data-meal="${m.k}" data-key="auto-${m.k}" aria-pressed="${on.includes(m.k)}"><span class="box">${I.check}</span>${cap(m.many)}</button>`).join('')}</div>`; };
const plannedIn = (dates) => L.slotsOf(dates).filter((s) => mainOf(docs[s]));
const misfits = () => L.slotsOf(L.weekOf(view.monday).filter((d) => d >= today())).filter((s) => { const it = docs[s]?.i?.[0], r = byKey.get(it?.k); return r && checker(r, docs, L.levelFor(docs, s), it).fit === 'no'; });
// "Medium", or "Medium, breakfasts Off" when one meal has its own setting that week
function levelSaid(monday) {
  const base = L.weekLevel(docs, monday), other = L.MEALS.filter((m) => L.weekLevel(docs, monday, m.k) !== base);
  const by = new Map(); for (const m of other) { const l = L.weekLevel(docs, monday, m.k); by.set(l, (by.get(l) || '') + m.k); }
  return [levelName(base), ...[...by].map(([l, meals]) => `${mealsSaid(meals)} ${levelName(l)}`)].join(', ');
}

function weekScreen() {
  const dates = L.weekOf(view.monday), ahead = dates.filter((d) => d >= today()), auto = L.autoMeals(docs);
  const slots = L.slotsOf(ahead, auto), empty = slots.filter((s) => L.isEmpty(docs, s)), only = auto.length === 1 ? M[auto] : null;
  const planned = plannedIn(dates);
  const level = L.weekLevel(docs, view.monday), own = docs[`w/${view.monday}`]?.l != null && level !== L.levelNow(docs);
  const wrong = misfits(), wrongLevels = new Set(wrong.map((s) => L.levelFor(docs, s)));
  const open7 = slots.filter((s) => L.canSuggest(docs, s)), strict = L.strictLevel(docs, view.monday);
  const main = `
    ${ahead.length ? `<div class="suggest"><h2>Suggest ${ahead.length < 7 ? 'the rest of this week' : 'a week'}</h2>${mealPicks()}<div class="two-up">
      <button class="btn main" data-act="suggest" data-level="${strict}" data-key="with"><span>With ${esc(data.plan)}<small>${esc(levelName(strict))}</small></span></button>
      <button class="btn butter" data-act="suggest" data-level="0" data-key="without"><span>Without ${esc(data.plan)}<small>any recipe</small></span></button></div>
      ${slots.some((s) => docs[s]?.i) ? `<p class="soft-text">${open7.length ? 'Tap again for other ideas. What you chose yourself stays.' : `You've chosen all the ${mealsSaid(auto)} yourself. Clear the week for new ideas.`}</p>` : ''}</div>` : ''}
    ${wrong.length ? `<div class="notice"><span>${plural(wrong.length, 'meal')} this week ${wrong.length === 1 ? "doesn't" : "don't"} fit ${esc(wrongLevels.size === 1 ? levelName([...wrongLevels][0]) : data.plan)}.</span><button class="btn small" data-act="replace">Replace ${wrong.length === 1 ? 'it' : 'them'}</button></div>` : ''}
    <ol class="days">${(view.monday === L.mondayOf(today()) ? dates.filter((d) => d >= today() || L.slotsOf([d]).some((s) => docs[s])) : dates).map(dayCard).join('')}</ol>
    <div class="actions">
      ${empty.length && empty.length < slots.length ? `<button class="btn" data-act="fill">${I.again}Fill ${empty.length === 1 ? 'the' : empty.length} empty ${only ? (empty.length === 1 ? only.n.toLowerCase() : only.many) : empty.length === 1 ? 'meal' : 'meals'}</button>` : ''}
      ${planned.length ? `<button class="btn narrow-only" data-act="tab" data-tab="shopping">${I.bag}Shopping list</button>` : ''}
      <button class="btn" data-act="calendar">${I.week}Plan further ahead</button>
      ${L.slotsOf(ahead).some((s) => docs[s]) ? '<button class="btn quiet" data-act="clear">Clear this week</button>' : ''}
    </div>`;
  return `${band(`${weekBar()}<div class="pills"><button class="strict" data-act="strict" data-key="strict"><span class="meter m${level}" aria-hidden="true"><i></i><i></i><i></i></span><span>${esc(data.plan)}: ${esc(levelSaid(view.monday))}${own ? ', just this week' : ''}</span>${I.down}</button>${peoplePill()}</div>`)}
    <main class="wrap two"><section aria-label="Meals">${main}</section><aside class="wide-only card" aria-label="Shopping list">${planned.length ? shoppingBody() : '<h2>Shopping</h2><p class="soft-text">Pick some meals and the list writes itself.</p>'}</aside></main>`;
}

// ---------------------------------------------------------------- a recipe, with today's rules
// Every line can be tapped for alternatives. `at` says which planned dish it belongs to.
function lineHtml(l, i, scale, n, at) {
  const { x, by } = l;
  const amt = x.a ? L.amount(x.a * scale, x.u) : '';
  const name = esc(x.n);
  let kind = '', left = amt, text = `${name}${l.small ? `<small>go easy: ${esc(l.small)}</small>` : ''}`;
  if (l.do === 'swap') {
    kind = 'swap';
    left = by.we ? amt : by.wg ? L.amount(by.wg * n, 'g') : '';
    text = `<b>${esc(by.w)}</b><small>instead of <s>${amt ? amt + ' ' : ''}${name}</s>${l.off ? `, not on ${esc(levelName(at.level))}` : ''}</small>`;
  } else if (l.do === 'drop') { kind = 'drop'; left = ''; text = `<s>${name}</s><small>leave it out</small>`; }
  else if (l.do === 'bad') { kind = 'bad'; text = `${name}<small>not on the plan</small>`; }
  return `<li class="${kind}"><button data-act="ingredient" data-k="${at.k}" data-x="${i}" data-at="${at.at || ''}" data-i="${at.i ?? ''}" data-key="ing-${at.i ?? ''}-${i}"><span class="amt">${left}</span><span>${text}</span>${I.swap}</button></li>`;
}
const kcLink = (r, cls = '', small = '') => `<a class="btn wide ${cls}" href="${esc(data.link + r.id)}" target="_blank" rel="noopener">${I.link}<span>Open the full recipe${small}</span></a>`;
const topButtons = (r, cls = '') => (r.d ? `<div class="pair"><button class="btn ${cls}" data-act="howto" data-key="howto">How to cook it</button><a class="btn" href="${esc(data.link + r.id)}" target="_blank" rel="noopener">${I.link}Kitchen Coach</a></div>` : kcLink(r, cls, '<small>in Kitchen Coach</small>'));
// The original text and photos stay on Kitchen Coach. These are the household's own words.
const STEPS_MAX = 3500, drafts = {};
function stepsSheet(k) {
  const r = byKey.get(k);
  return `${sheetHead(r.d ? 'Our notes' : 'Our steps', esc(r.n))}
    <form data-submit="steps" data-k="${k}"><textarea id="steps" data-input="steps" data-k="${k}" maxlength="${STEPS_MAX}" rows="9" aria-label="${r.d ? 'Our notes' : 'Our steps'} for ${esc(r.n)}" placeholder="${r.d ? 'What we do differently, what worked' : 'How we make it, one step per line'}">${esc(drafts[k] ?? docs[`n/${k}`] ?? '')}</textarea>
      <button class="btn main wide">Save</button></form>
    <p class="soft-text">Everyone with the password sees these.</p>`;
}
// The amounts follow how many you cook for. The steps can't, so say it when that matters.
const batchNote = (r, n) => (r.s > 1 && n !== r.s ? `Her recipe makes ${r.s}. The amounts above are for ${n}.`
  : r.t === 'Breakfast' && r.s === 1 && n > 1 && /(oven|microwave) (bowl|dish)|omelette|air fryer basket/.test(r.d?.join(' ')) ? 'The steps are for one person. Make one each, side by side or in turns.' : '');
function howTo(r, c, n) {
  const own = docs[`n/${r.k}`];
  const swaps = [...new Set(c.lines.filter((l) => l.do === 'swap').map((l) => l.by.w))].map((w) =>
    `<li><b>${esc(w)}</b> instead of ${esc(listed([...new Set(c.lines.filter((l) => l.do === 'swap' && l.by.w === w).map((l) => low(l.x.s)))]))}. ${esc(data.tips?.[w] || '')}</li>`);
  const out = [...new Set(c.lines.filter((l) => l.do === 'drop').map((l) => low(l.x.s)))];
  if (out.length) swaps.push(`<li>Leave out the ${esc(listed(out))}.</li>`);
  return `<section class="howto"><h3 tabindex="-1">How to cook it</h3>
    ${r.d ? `${swaps.length ? `<div class="steps swapnote"><p>Your swaps, wherever the steps name these:</p><ul>${swaps.join('')}</ul></div>` : ''}
    ${batchNote(r, n) ? `<p class="soft-text">${batchNote(r, n)}</p>` : ''}
    <ol class="method">${r.d.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>` : ''}
    ${own ? `${r.d ? '<h4>Our notes</h4>' : ''}<div class="steps">${esc(own).split(/\n+/).filter((x) => x.trim()).map((x) => `<p>${x}</p>`).join('')}</div>` : ''}
    <div class="stackv">${kcLink(r, '', '<small>steps and photos, in Kitchen Coach</small>')}
    <button class="btn quiet wide" data-act="steps" data-k="${r.k}" data-key="steps-${r.k}">${own ? 'Change' : r.d ? 'Add' : 'Write'} our ${r.d ? 'notes' : 'own steps'}</button></div></section>`;
}
function recipeBody(r, level, n, dish, at = {}) {
  const c = checker(r, docs, level, dish);
  const [p, carbs, fat, fibre] = r.m;
  const facts = [[r.c, 'kcal'], [p, 'g protein'], [carbs, 'g carbs'], [fat, 'g fat'], [fibre, 'g fibre']].filter(([v]) => v != null);
  let section = '';
  const lines = c.lines.map((l, i) => {
    const head = (l.x.h || '') !== section ? ((section = l.x.h || ''), section ? `</ul><h3>${esc(cap(section.toLowerCase()))}</h3><ul class="lines">` : '') : '';
    return head + lineHtml(l, i, n / (r.s || 1), n, { ...at, k: r.k, level });
  }).join('');
  return `<dl class="facts">${facts.map(([v, k]) => `<div><dt>${k}</dt><dd>${Math.round(v)}</dd></div>`).join('')}</dl>
    <p class="soft-text">Per person${c.swaps ? ', before any swaps' : ''}.</p>
    ${c.fit === 'no' ? `<div class="notice"><span>Doesn't fit ${esc(levelName(level))}: ${esc(c.why.join(', '))}.</span></div>` : ''}
    <p class="soft-text tip">Tap an ingredient to use something else.</p>
    <ul class="lines">${lines}</ul>
    ${howTo(r, c, n)}`;
}
const markButtons = (r) => {
  const m = docs[`m/${r.k}`];
  return `<button class="chip ${m === 1 ? 'on' : ''}" data-act="fav" data-k="${r.k}" data-key="fav" aria-pressed="${m === 1}">${I.heart}Favourite</button>
    <button class="chip ${m === -1 ? 'on' : ''}" data-act="hide" data-k="${r.k}" data-key="hide" aria-pressed="${m === -1}">Don't suggest</button>`;
};
const sheetHead = (title, small = '') => `<div class="sheet-head"><div>${small ? `<small>${small}</small>` : ''}<h2 tabindex="-1">${esc(title)}</h2></div><button class="round soft" data-act="back" aria-label="Close">${I.close}</button></div>`;

function mealSheet(at) {
  const d = docs[at], r = mainOf(d), level = L.levelFor(docs, at), n = L.peopleFor(docs, at), meal = mealName(at), breakfast = L.mealOf(at) === 'b';
  if (!r) {
    const what = d?.s === 'out' ? 'Eating out' : d?.s === 'left' ? 'Leftovers' : L.nightMode(docs, at) === 'off' ? 'Not cooking' : `No ${meal} planned yet`;
    return `${sheetHead(what, dayMeal(at))}<div class="stackv">
      <button class="btn main wide" data-act="choose" data-at="${at}">${I.search}Choose a ${meal}</button>
      <button class="btn wide" data-act="shuffle" data-at="${at}">${I.again}Pick for us</button>
      ${d?.s !== 'left' ? `<button class="btn wide" data-act="status" data-at="${at}" data-s="left">Leftovers</button>` : ''}
      ${d?.s !== 'out' ? `<button class="btn wide" data-act="status" data-at="${at}" data-s="out">Eating out</button>` : ''}
      ${d ? `<button class="btn quiet wide" data-act="remove" data-at="${at}">Leave it open</button>` : ''}</div>`;
  }
  const w = !!d.i[0].w, needs = checker(r, docs, level).fit !== 'yes';
  const extras = d.i.slice(1).map((it, i) => [byKey.get(it.k), i + 1]).filter(([x]) => x);
  return `${sheetHead(r.n, dayMeal(at))}
    ${topButtons(r, 'main')}
    <div class="btnrow">
      <button class="btn" data-act="choose" data-at="${at}">Choose another</button>
      <button class="btn" data-act="shuffle" data-at="${at}" data-key="again">${I.again}Surprise us</button>
      <button class="btn" data-act="move" data-at="${at}">Move</button>
      <button class="btn quiet" data-act="remove" data-at="${at}">Remove</button>
    </div>
    <div class="card flat">${stepper('Cooking for<small>just this meal</small>', n, 'night-people', `data-at="${at}"`)}
      ${needs || w ? `<label class="switch"><span>Cook it as written, no swaps</span><input type="checkbox" role="switch" id="aswritten" data-act="aswritten" data-at="${at}" ${w ? 'checked' : ''}><i></i></label>` : ''}</div>
    ${recipeBody(r, level, n, d.i[0], { at, i: 0 })}
    ${extras.map(([x, i]) => `<section class="extra"><div class="sheet-head"><h3>${esc(x.n)}</h3><button class="round soft" data-act="drop-extra" data-at="${at}" data-i="${i}" aria-label="Remove ${esc(x.n)}">${I.close}</button></div>${recipeBody(x, level, n, d.i[i], { at, i })}</section>`).join('')}
    <div class="btnrow">${markButtons(r)}<button class="chip" data-act="extra" data-at="${at}">${I.plus}${breakfast ? 'Smoothie or side' : 'Side or dessert'}</button></div>
    <div class="btnrow"><button class="btn quiet" data-act="status" data-at="${at}" data-s="left">Leftovers instead</button><button class="btn quiet" data-act="status" data-at="${at}" data-s="out">Eating out instead</button></div>`;
}

// ---------------------------------------------------------------- something else instead of an ingredient
let every = false; // the choice counts for every recipe, not just this one
function ingredientSheet({ k, x: xi, at, i }) {
  const r = byKey.get(k), x = r.i[Number(xi)], d = at ? docs[at] : null, dish = d?.i?.[Number(i)];
  const level = at ? L.levelFor(docs, at) : findLevel(), n = at ? L.peopleFor(docs, at) : lookedAt(k);
  const id = L.slug(x.s), always = docs[`a/${id}`]?.n, all = every || !dish;
  const mine = all ? always : dish.a?.[id] ?? (dish.w ? undefined : always);
  const line = checker(r, docs, level, dish).lines[Number(xi)];
  const scale = n / (r.s || 1);
  const now = mine ?? (all ? undefined : line.do === 'swap' ? line.by.w : line.do === 'drop' ? '' : '=');
  const row = (v, name, amt, note, cls = '') => `<li><button role="radio" aria-checked="${now === v}" class="${cls}" data-act="instead" data-v="${esc(v)}" data-key="alt-${esc(v)}"><span class="box">${I.check}</span><span class="what"><b>${esc(name)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span><span class="amt">${amt}</span></button></li>`;
  const original = x.a ? L.amount(x.a * scale, x.u) : '';
  const alts = L.alternatives(data, docs, level, x);
  const custom = now && now !== '=' && !alts.some((a) => a.n === now) ? row(now, now, '', 'your own choice') : '';
  const alt = (a) => row(a.n, a.n, a.amt === '=' ? original : a.amt ? `about ${L.amount(a.amt * n, 'g')}` : '', a.off ? `not on ${levelName(level)}` : a.small ? `go easy: ${a.small}` : '', a.off ? 'offplan' : '');
  return `${sheetHead(`Instead of ${low(x.s)}`, esc(at ? `${r.n}, ${dayMeal(at)}` : r.n))}
    ${dish ? `<div class="seg full" role="radiogroup" aria-label="For when">${[['', `Just this ${at ? mealName(at) : 'meal'}`], ['1', 'In every recipe']].map(([v, t]) => `<button role="radio" aria-checked="${!!v === every}" data-act="every" data-v="${v}" data-key="every-${v}">${t}</button>`).join('')}</div>` : `<p class="soft-text">Counts for every recipe with ${esc(x.s.toLowerCase())}.</p>`}
    <ul class="alts" role="radiogroup" aria-label="What to use" data-k="${k}" data-x="${xi}" data-at="${at || ''}" data-i="${i}">
      ${custom}${alts.map(alt).join('')}
      ${row('=', `Keep ${low(x.s)}`, original, 'as in the recipe')}
      ${row('', 'Leave it out', '', '')}
    </ul>
    <form class="own" data-submit="instead"><input id="other" type="text" maxlength="60" placeholder="Something else we have" aria-label="Something else" autocomplete="off"><button class="round" aria-label="Use this">${I.check}</button></form>
    ${mine != null ? '<button class="btn quiet wide" data-act="instead-reset">Back to the usual</button>' : ''}`;
}
// v: a name, '' to leave out, '=' to keep, or null to forget the choice
function useInstead(v) {
  const { k, x: xi, at, i } = $('.alts', sheetBody).dataset, x = byKey.get(k).i[Number(xi)], id = L.slug(x.s), change = {};
  const d = at ? docs[at] : null, dish = d?.i?.[Number(i)];
  const withA = (a) => ({ ...ours(d), i: d.i.map((it, n) => { if (n !== Number(i)) return it; const { a: _, ...rest } = it; return Object.keys(a).length ? { ...rest, a } : rest; }) });
  const { [id]: _, ...rest } = dish?.a || {};
  if (dish && !every) change[at] = withA(v === null ? rest : { ...rest, [id]: v });
  else {
    change[`a/${id}`] = v === null ? null : { s: x.s, n: v };
    if (dish?.a) change[at] = withA(rest);
  }
  const before = store.save(change);
  back();
  setTimeout(() => toast(v === null ? 'Back to the usual' : v === '' ? `${x.s} left out` : v === '=' ? `Keeping ${x.s.toLowerCase()}` : `${v} instead of ${x.s.toLowerCase()}`, before), 60);
}

function moveSheet(at) {
  const date = L.dateOf(at), meal = L.mealOf(at), monday = L.mondayOf(date);
  const list = [...L.weekOf(monday), ...L.weekOf(L.addDays(monday, 7))].filter((d) => d !== date && d >= today()).map((d) => L.slot(meal, d));
  return `${sheetHead('Move it to', mainOf(docs[at])?.n)}<p class="soft-text">If that day already has a ${mealName(at)}, the two trade places.</p>
    <ul class="plainlist">${list.map((s) => `<li><button data-act="moveto" data-at="${at}" data-to="${s}"><b>${L.longDate(L.dateOf(s))}</b><small>${esc(mainOf(docs[s])?.n || 'open')}</small></button></li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------- Recipes
const TYPES = [['Breakfast', 'Breakfasts'], ['Lunch', 'Lunches'], ['Main', 'Dinners'], ['Side', 'Sides'], ['Dessert', 'Desserts'], ['Snack', 'Snacks'], ['Smoothie', 'Smoothies'], ['Cocktail', 'Cocktails']];
// Lunches are the dinners that travel well or are quick to put together.
const isType = (r, t) => (t === 'Lunch' ? r.l === 1 : r.t === t);
const findLevel = () => (find.for ? L.levelFor(docs, find.for.at) : L.levelNow(docs));
function findRecipes() {
  const words = find.q.toLowerCase().split(/\s+/).filter(Boolean), level = findLevel();
  return data.recipes.filter((r) => {
    if (!isType(r, find.type) || (find.protein && r.p !== find.protein) || (find.fav && docs[`m/${r.k}`] !== 1)) return false;
    if (find.fits && level && checker(r, docs, level).fit === 'no') return false;
    if (!words.length) return docs[`m/${r.k}`] !== -1;
    r.text ??= `${r.n} ${r.i.map((x) => x.n).join(' ')} ${r.p}`.toLowerCase();
    return words.every((w) => r.text.includes(w));
  }).map((r) => ({ r, score: (docs[`m/${r.k}`] === 1 ? -100 : 0) + (words.length && !words.every((w) => r.n.toLowerCase().includes(w)) ? 50 : 0) + (level ? checker(r, docs, level).swaps : 0) }))
    .sort((a, b) => a.score - b.score).map((x) => x.r);
}
function finder() {
  const level = findLevel(), list = findRecipes(), shown = list.slice(0, find.more);
  const proteins = [...new Set(data.recipes.filter((r) => isType(r, find.type)).map((r) => r.p))].sort();
  return `<div class="finder">
    <label class="search">${I.search}<input id="q" type="search" placeholder="Name or ingredient" value="${esc(find.q)}" data-input="q" autocomplete="off" aria-label="Search recipes"></label>
    <div class="chips">
      <label class="chip pick"><select id="f-type" data-change="type" aria-label="Kind of recipe">${TYPES.map(([t, n]) => `<option value="${t}" ${find.type === t ? 'selected' : ''}>${n}</option>`).join('')}</select>${I.down}</label>
      ${find.type === 'Main' || find.type === 'Lunch' ? `<label class="chip pick"><select id="f-protein" data-change="protein" aria-label="Protein"><option value="">Any protein</option>${proteins.map((p) => `<option ${find.protein === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>${I.down}</label>` : ''}
      <button class="chip ${find.fav ? 'on' : ''}" data-act="f-fav" data-key="f-fav" aria-pressed="${find.fav}">${I.heart}Favourites</button>
      ${level ? `<button class="chip ${find.fits ? 'on' : ''}" data-act="f-fits" data-key="f-fits" aria-pressed="${find.fits}">Fits ${esc(levelName(level))}</button>` : ''}
    </div>
    <p class="soft-text">${plural(list.length, 'recipe')}</p>
    ${list.length ? `<ul class="found">${shown.map((r) => {
      const c = checker(r, docs, level), m = docs[`m/${r.k}`];
      return `<li><button class="row" data-act="found" data-k="${r.k}" data-key="r-${r.k}">${tile(r)}<span class="what"><b>${esc(r.n)}</b><small>${esc(meta([r.c && `${Math.round(r.c)} kcal`, r.m[0] && `${Math.round(r.m[0])} g protein`, fitText(c, level), m === -1 && 'not suggested']))}</small></span>${m === 1 ? `<span class="fav">${I.heart}</span>` : ''}</button>${find.for ? `<button class="round soft" data-act="recipe" data-k="${r.k}" aria-label="Look at ${esc(r.n)}">${I.book}</button>` : ''}</li>`;
    }).join('')}</ul>${list.length > shown.length ? '<button class="btn wide" data-act="more">Show more</button>' : ''}`
    : `<div class="nothing"><b>Nothing matches.</b><p class="soft-text">Try fewer words${level && find.fits ? `, or switch off "Fits ${esc(levelName(level))}"` : ''}.</p></div>`}</div>`;
}
const recipesScreen = () => `${band('<h1>Recipes</h1>')}<main class="wrap one">${finder()}</main>`;
const chooseSheet = () => `${sheetHead(find.for.side ? 'Add something to it' : `Choose a ${mealName(find.for.at)}`, dayMeal(find.for.at))}${finder()}`;

// Looking at a recipe for another number of people. It goes along when the recipe is planned.
let look = null;
const lookedAt = (k) => (look?.k === k ? look.n : find.for ? L.peopleFor(docs, find.for.at) : people());
function recipeSheet(k) {
  const r = byKey.get(k), level = findLevel();
  return `${sheetHead(r.n, r.l ? 'Lunch or dinner' : r.t === 'Main' ? 'Dinner' : esc(r.t))}
    <div class="btnrow">${find.for ? `<button class="btn main" data-act="use" data-k="${k}" data-at="${find.for.at}">Use for ${dayOf(find.for.at)}'s ${mealName(find.for.at)}</button>` : `<button class="btn main" data-act="addto" data-k="${k}">Add to a day</button>`}${markButtons(r)}</div>
    ${topButtons(r)}
    ${find.for?.side ? '' : `<div class="card flat">${stepper('Amounts for', lookedAt(k), 'look-people', `data-k="${k}"`)}</div>`}
    ${recipeBody(r, level, lookedAt(k))}`;
}
let addMeal = 'd';
function addToSheet(k) {
  const r = byKey.get(k), slots = L.slotsOf(Array.from({ length: 21 }, (_, i) => L.addDays(today(), i)), addMeal);
  return `${sheetHead('Which day?', esc(r.n))}
    <div class="seg full" role="radiogroup" aria-label="Which meal">${L.MEALS.map((m) => `<button role="radio" aria-checked="${addMeal === m.k}" data-act="add-meal" data-meal="${m.k}" data-key="add-${m.k}">${m.n}</button>`).join('')}</div>
    <ul class="plainlist">${slots.map((s) => `<li><button data-act="use" data-k="${k}" data-at="${s}"><b>${L.longDate(L.dateOf(s))}</b><small>${esc(mainOf(docs[s])?.n || 'open')}</small></button></li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------- Shopping
function shopping() {
  const dates = L.weekOf(view.monday), left = dates.filter((d) => d >= today());
  const use = left.length ? left : dates;
  const own = Object.entries(docs).filter(([k]) => k.startsWith(`x/${view.monday}/`)).map(([k, v]) => ({ id: `x-${k.split('/')[2]}`, key: k, name: v, amount: '', days: [] })).sort((a, b) => a.key.localeCompare(b.key));
  const aisles = L.shoppingList({ data, docs, checker, dates: use });
  return { aisles, own, forWho: peopleSaid(use), skipped: left.length && left.length < 7 && plannedIn(dates.filter((d) => d < today())).length > 0 };
}
// "2 people, Friday's dinner for 6"
function peopleSaid(dates) {
  const own = ownPeople(dates);
  return [plural(weekPeople(), 'person', 'people'), ...(own.length > 2 ? [`${own.length} meals with their own number`] : own.map((s) => `${mealOn(s)} for ${docs[s].n}`))].join(', ');
}
// Ticking keeps how much was needed, so a line comes back when more people ask for more.
const had = (it) => docs[`s/${view.monday}/${it.id}`];
const ticked = (it) => L.enough(it.need, had(it));
function itemRow(it) {
  const days = it.days.map((d) => L.DAYS[L.weekday(d)].slice(0, 3)).join(', ');
  const got = ticked(it), more = !got && had(it) ? L.needText(had(it)) : '';
  return `<li class="${got ? 'got' : ''}"><button data-act="tick" data-id="${it.id}" data-key="t-${it.id}" role="checkbox" aria-checked="${got}"><span class="box">${I.check}</span><span class="what"><b>${esc(it.name)}</b>${days ? `<small>${days}</small>` : ''}${had(it) && !got ? `<small class="warn">Need more now${more ? `, you have ${esc(more)}` : ''}</small>` : ''}</span><span class="amt">${esc(it.amount)}</span></button>${it.key ? `<button class="round soft" data-act="unown" data-k="${it.key}" aria-label="Remove ${esc(it.name)}">${I.close}</button>` : ''}</li>`;
}
function shoppingBody() {
  const { aisles, own, forWho, skipped } = shopping();
  const list = aisles.filter((a) => a.name !== 'Cupboard basics'), basics = aisles.find((a) => a.name === 'Cupboard basics');
  const all = [...own, ...list.flatMap((a) => a.items)], done = all.filter(ticked).length;
  const sort = (xs) => [...xs].sort((a, b) => ticked(a) - ticked(b));
  return `<div class="shop-head"><h2>Shopping</h2><span class="soft-text">${done} of ${all.length} done</span>
      <button class="btn small" data-act="copy">${navigator.share ? 'Send' : 'Copy'} list</button></div>
    <div class="bar"><i class="w${all.length ? Math.round((done / all.length) * 20) : 0}"></i></div>
    ${aisles.length ? `<p class="soft-text">For ${esc(forWho)}.${skipped ? ' Days that have passed are left out.' : ''}</p>` : ''}
    <form class="own" data-submit="own"><input id="own" type="text" maxlength="80" placeholder="Add something else, like milk" aria-label="Add something else" autocomplete="off"><button class="round" aria-label="Add">${I.plus}</button></form>
    ${own.length ? `<section class="aisle"><h3>Ours</h3><ul>${sort(own).map(itemRow).join('')}</ul></section>` : ''}
    ${list.map((a) => `<section class="aisle"><h3>${esc(a.name)}</h3><ul>${sort(a.items).map(itemRow).join('')}</ul></section>`).join('')}
    ${basics ? `<details class="aisle" id="basics" ${basicsOpen ? 'open' : ''}><summary><h3>Cupboard basics</h3><span class="soft-text">${basics.items.length} to check at home</span></summary><ul>${sort(basics.items).map(itemRow).join('')}</ul></details>` : ''}`;
}
let basicsOpen = false;
document.addEventListener('toggle', (e) => { if (e.target.id === 'basics') basicsOpen = e.target.open; }, true);
function shoppingScreen() {
  const any = plannedIn(L.weekOf(view.monday)).length || shopping().own.length;
  return `${band(`${weekBar()}<div class="pills">${peoplePill()}</div>`)}<main class="wrap one">${any ? shoppingBody() : `<div class="nothing"><b>Nothing planned for this week yet.</b><p class="soft-text">Fill the week and the list writes itself.</p><button class="btn main" data-act="tab" data-tab="week">${I.week}Go to the week</button></div>`}</main>`;
}
function listText() {
  const { aisles, own, forWho } = shopping();
  const line = (i) => `${ticked(i) ? '✓' : '-'} ${i.name}${i.amount ? `, ${i.amount}` : ''}`;
  return [`Shopping for ${L.weekLabel(view.monday)}${aisles.length ? `, for ${forWho}` : ''}`, ...(own.length ? ['', 'Ours', ...own.map(line)] : []), ...aisles.flatMap((a) => ['', a.name === 'Cupboard basics' ? 'Check at home' : a.name, ...a.items.map(line)])].join('\n');
}

// ---------------------------------------------------------------- Exodus rules
const ACTIONS = [['eat', 'Eat it'], ['little', 'A little'], ['swap', 'Swap it'], ['avoid', 'Skip the recipe']];
function rulesScreen() {
  const level = L.levelNow(docs), changed = data.groups.filter((g) => docs[`p/rule/${g.k}`] != null);
  const hidden = data.recipes.filter((r) => docs[`m/${r.k}`] === -1);
  const swaps = Object.entries(docs).filter(([k]) => k.startsWith('a/')).sort((a, b) => a[1].s.localeCompare(b[1].s));
  return `${band(`<h1>${esc(data.plan)}</h1>`)}<main class="wrap one">
    <section><h2>How strict are we?</h2>${levelCards(level, 'level')}
      <p class="soft-text">For one looser or stricter week, tap "${esc(data.plan)}: ${esc(levelName(level))}" above that week.</p></section>
    <section><h2>Which nights?</h2><p class="soft-text">Only for dinners. Breakfasts and lunches follow the setting above.</p><ul class="modes">${L.DAYS.map((day, i) => {
      const m = docs[`p/night/${i}`] ?? '';
      return `<li><span>${day}</span><div class="seg" role="radiogroup" aria-label="${day}">${[['', level ? 'On plan' : 'Cook'], ...(level ? [['free', 'Anything']] : []), ['off', 'No cooking']].map(([v, n]) => `<button role="radio" aria-checked="${m === v || (!level && !v && m === 'free')}" data-act="mode" data-day="${i}" data-v="${v}" data-key="mode-${i}-${v}">${n}</button>`).join('')}</div></li>`;
    }).join('')}</ul></section>
    ${level ? `<section><div class="shop-head"><h2>Your own rules</h2>${changed.length ? '<button class="btn small" data-act="reset">Back to the standard</button>' : ''}</div>
      <p class="soft-text">${esc(levelName(level))} is already filled in. Change any food you see differently; it then counts at every level except Off.</p>
      <ul class="rules">${data.groups.map((g) => {
        const own = docs[`p/rule/${g.k}`], now = own ?? g.r[level];
        const choices = g.k === 'meat_free' ? [['eat', 'Eat it'], ['avoid', 'Skip the recipe']] : ACTIONS;
        return `<li class="${own != null ? 'own' : ''}"><label for="g-${g.k}"><b>${esc(g.l)}</b><small>${esc(now === 'little' && g.s ? cap(g.s) : g.c)}</small></label><span class="chip pick a-${now}"><select id="g-${g.k}" data-change="rule" data-g="${g.k}">${choices.map(([v, n]) => `<option value="${v}" ${now === v ? 'selected' : ''}>${n}</option>`).join('')}</select>${I.down}</span></li>`;
      }).join('')}</ul></section>` : ''}
    ${swaps.length ? `<section><h2>What we always use instead</h2><ul class="plainlist">${swaps.map(([k, v]) => `<li class="split"><span>${esc(v.s)} → <b>${v.n === '' ? 'left out' : v.n === '=' ? 'always kept' : esc(v.n)}</b></span><button class="btn small" data-act="forget-swap" data-k="${esc(k)}">Stop</button></li>`).join('')}</ul></section>` : ''}
    <section><h2>At home</h2><div class="card flat">${stepper('We usually cook for', people(), 'people')}</div>
      ${hidden.length ? `<h3>Recipes we don't want suggested</h3><ul class="plainlist">${hidden.map((r) => `<li class="split"><span>${esc(r.n)}</span><button class="btn small" data-act="hide" data-k="${r.k}">Bring back</button></li>`).join('')}</ul>` : ''}
      <button class="btn quiet" data-act="signout">Lock this device</button></section>
    ${update.version ? `<section><h2>This app</h2><p class="soft-text">Version of ${esc(versionSaid(update.version))}. New versions come in by themselves when there's internet.</p>
      <div class="looknew"><button class="btn small" data-act="newest" data-key="newest">Check for a new version</button><span id="looked" class="soft-text" role="status"></span></div></section>` : ''}
  </main>`;
}
function versionSaid(v) { // "2026-12-27-0930-1a2b3c4d" -> "27 December 2026, 09:30"
  const [y, m, d, t] = v.split('-');
  return `${new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, ${t.slice(0, 2)}:${t.slice(2)}`;
}
let scope = 'week';
function strictSheet() {
  const level = scope === 'week' ? L.weekLevel(docs, view.monday) : L.levelNow(docs);
  return `${sheetHead(`${data.plan}: how strict?`)}
    <div class="seg full" role="radiogroup" aria-label="For when">${[['week', `Only ${L.weekLabel(view.monday)}`], ['all', 'Every week']].map(([v, n]) => `<button role="radio" aria-checked="${scope === v}" data-act="scope" data-v="${v}" data-key="scope-${v}">${n}</button>`).join('')}</div>
    ${scope === 'week' && docs[`w/${view.monday}`]?.m ? `<p class="soft-text">Now: ${esc(levelSaid(view.monday))}. What you pick here counts for every meal.</p>` : ''}
    ${levelCards(level, scope === 'week' ? 'weeklevel' : 'level')}
    <button class="btn main wide" data-act="back">Done</button>
    <button class="btn quiet wide" data-act="to-rules">Nights off and your own rules</button>`;
}
// Meals that week with a number of their own, like the evening the family comes over
const ownPeople = (dates) => plannedIn(dates).filter((s) => L.peopleFor(docs, s) !== weekPeople());
const mealOn = (s) => `${dayOf(s)}'s ${mealName(s)}`;
function peopleSheet() {
  const week = scope === 'week', own = ownPeople(L.weekOf(view.monday)), label = L.weekLabel(view.monday);
  return `${sheetHead('How many people?')}
    <div class="seg full" role="radiogroup" aria-label="For when">${[['week', `Only ${label}`], ['all', 'Every week']].map(([v, n]) => `<button role="radio" aria-checked="${scope === v}" data-act="scope" data-v="${v}" data-key="scope-${v}">${n}</button>`).join('')}</div>
    <div class="card flat">${week ? stepper('Cooking for', weekPeople(), 'week-people') : stepper('We usually cook for', people(), 'people', 'data-all="1"')}</div>
    <p class="soft-text">The amounts in the recipes and the shopping list change with it. Guests for one meal? Tap that meal in the week and change it there.</p>
    ${own.length ? `<section class="ownpeople"><h3>With their own number</h3><ul class="plainlist">${own.map((s) => `<li class="split"><span>${mealOn(s)}, for <b>${docs[s].n}</b></span><button class="btn small" data-act="same-people" data-at="${s}" data-key="same-${s}">Same as the rest</button></li>`).join('')}</ul></section>` : ''}
    <div class="stackv">${view.tab !== 'shopping' && plannedIn(L.weekOf(view.monday)).length ? `<button class="btn main wide" data-act="to-shopping">${I.bag}Shopping list</button><button class="btn wide" data-act="back">Done</button>` : '<button class="btn main wide" data-act="back">Done</button>'}</div>`;
}
function welcomeSheet() {
  return `<div class="sheet-head"><div><h2 tabindex="-1">Are you doing ${esc(data.plan)}?</h2></div></div>
    <p class="soft-text">Pick how strict. You can change it any time, for every week or just one.</p>
    ${levelCards(L.levelNow(docs), 'level')}
    <div class="card flat">${stepper('We usually cook for', people(), 'people')}</div>
    <button class="btn main wide" data-act="welcomed">Start planning</button>`;
}

// ---------------------------------------------------------------- the months ahead
let aheadWith = true;
function calendarSheet() {
  const first = today().slice(0, 7), out = [];
  const last = Math.max(12, (2027 - Number(first.slice(0, 4))) * 12 + 12 - Number(first.slice(5)));
  for (let i = 0; i <= last; i++) {
    const m = Number(first.slice(5)) - 1 + i, y = Number(first.slice(0, 4)) + Math.floor(m / 12), ym = `${y}-${String((m % 12) + 1).padStart(2, '0')}`;
    let d = L.mondayOf(`${ym}-01`), weeks = '';
    do {
      const label = L.weekLabel(d);
      weeks += `<button class="wk ${d === view.monday ? 'on' : ''}" data-act="gotoweek" data-monday="${d}" aria-label="Week of ${label}, ${esc(data.plan)} ${esc(levelName(L.weekLevel(docs, d)).toLowerCase())}">${L.weekOf(d).map((x) => {
        if (x.slice(0, 7) !== ym) return '<span></span>';
        const day = L.slotsOf([x]), r = mainOf(docs[L.slot('d', x)]) || day.map((s) => mainOf(docs[s])).find(Boolean);
        return `<span class="${r ? foodClass(r) : day.some((s) => docs[s]?.s) ? 'plain' : ''} ${x === today() ? 'now' : ''}">${L.dayNum(x)}</span>`;
      }).join('')}<span class="meter m${L.weekLevel(docs, d)}"><i></i><i></i><i></i></span></button>`;
      d = L.addDays(d, 7);
    } while (d.slice(0, 7) === ym);
    out.push(`<section class="month"><h3>${L.MONTHS[m % 12]} ${y}</h3>${weeks}</section>`);
  }
  const end = '2027-12-31', later = L.addDays(today(), 7 * 13);
  return `${sheetHead('Plan further ahead')}
    <div class="seg full" role="radiogroup" aria-label="With or without ${esc(data.plan)}">${[['1', `With ${data.plan}, ${levelName(L.levelNow(docs) || 2)}`], ['', `Without ${data.plan}`]].map(([v, t]) => `<button role="radio" aria-checked="${aheadWith === !!v}" data-act="ahead-with" data-v="${v}" data-key="aw-${v}">${esc(t)}</button>`).join('')}</div>
    ${mealPicks()}
    <p class="soft-text">Suggests ${esc(mealsSaid(L.autoMeals(docs)))} where there's nothing yet, for the next:</p>
    <div class="btnrow"><button class="btn" data-act="ahead" data-to="${L.addDays(L.mondayOf(today()), 27)}">4 weeks</button><button class="btn" data-act="ahead" data-to="${L.addDays(L.mondayOf(later), 6)}">3 months</button>${today() <= end ? `<button class="btn" data-act="ahead" data-to="${end}">All of 2027</button>` : ''}
    ${Object.keys(docs).some((k) => L.isSlot(k) && L.dateOf(k) > L.addDays(view.monday, 6)) ? `<button class="btn quiet" data-act="clear-after">Clear everything after ${L.weekLabel(view.monday)}</button>` : ''}</div>
    <p class="soft-text">Meals you've already started in a week keep their own setting. The colours are the dinners, and the little bars show how strict each week is.</p>
    <div class="months">${out.join('')}</div>`;
}

// ---------------------------------------------------------------- doing things
// Anything set by hand is ours from then on, so a new suggestion leaves it alone.
const ours = (v) => { if (!v) return null; const { z: _, ...rest } = v; return rest; };
const setMeal = (at, v) => store.save({ [at]: ours(v) });
function pickFor(slots, not = []) {
  const picks = L.pickMeals({ data, docs, checker, slots, not });
  return Object.fromEntries(Object.entries(picks).map(([s, r]) => [s, { ...(docs[s]?.n ? { n: docs[s].n } : {}), i: [{ k: r.k }] }]));
}
function use(k, at) {
  const r = byKey.get(k), d = docs[at], whole = ['Main', 'Breakfast', ...(L.mealOf(at) === 'b' ? ['Smoothie'] : [])].includes(r.t);
  if (d?.i?.length && (find.for?.side || !whole)) return setMeal(at, { ...d, i: [...d.i, { k }].slice(0, 6) });
  const n = look?.k === k ? look.n : d?.n;
  look = null;
  return setMeal(at, { ...(n && n !== L.weekPeople(docs, L.mondayOf(L.dateOf(at))) ? { n } : {}), i: [{ k }, ...(d?.i?.slice(1) || [])] });
}
const clearSlots = (slots) => store.save(Object.fromEntries(slots.filter((s) => docs[s]).map((s) => [s, null])));
// Everything saved from `from` on, up to `to` if there is one
const savedFrom = (from, to = '9999') => Object.keys(docs).filter((k) => L.isSlot(k) && L.dateOf(k) >= from && L.dateOf(k) <= to);
function clearSheet(from, to) {
  const saved = savedFrom(from, to), kinds = L.MEALS.filter((m) => saved.some((s) => L.mealOf(s) === m.k));
  return `${sheetHead('What should go?', to ? L.weekLabel(view.monday) : `Everything after ${L.weekLabel(view.monday)}`)}<div class="stackv">
    ${kinds.map((m) => `<button class="btn wide" data-act="clear-yes" data-meals="${m.k}" data-from="${from}" data-to="${to || ''}">Only the ${m.many}</button>`).join('')}
    <button class="btn main wide" data-act="clear-yes" data-meals="${kinds.map((m) => m.k).join('')}" data-from="${from}" data-to="${to || ''}">${kinds.length === 2 ? 'Both' : 'All of it'}</button></div>`;
}
function clearFrom(from, to) {
  const saved = savedFrom(from, to);
  if (new Set(saved.map(L.mealOf)).size > 1) return open(() => clearSheet(from, to));
  toast(`${cap(counted(saved))} cleared`, clearSlots(saved));
}
let seen = [];
let ideas = []; // what the last few suggestions were, so the next one is different

const acts = {
  tab: (e) => (e.tab === view.tab && !stack.length ? scrollTo({ top: 0, behavior: 'smooth' }) : go({ tab: e.tab })),
  shift: (e) => go({ monday: L.addDays(view.monday, Number(e.by)) }, false),
  back, calendar: () => { aheadWith = L.levelNow(docs) > 0; open(calendarSheet, 'big'); },
  'ahead-with': (e) => { aheadWith = !!e.v; drawSheet(); },
  gotoweek(e) { view.monday = e.monday; const n = stack.length; addEventListener('popstate', () => go({ tab: 'week', monday: e.monday }, false), { once: true }); history.go(-n); },
  strict: () => { scope = 'week'; open(strictSheet); },
  scope: (e) => { scope = e.v; drawSheet(); },
  level(e) {
    const l = Number(e.level), change = { 'p/level': l };
    if (stack.length && scope === 'all') change[`w/${view.monday}`] = null;
    store.save(change);
  },
  weeklevel(e) { const l = Number(e.level); store.save({ [`w/${view.monday}`]: l === L.levelNow(docs) ? null : { l } }); },
  howto() { const h = $('.howto h3', sheetBody); h.style.scrollMarginTop = `${$('.sheet-head', sheetBody).offsetHeight + 8}px`; h.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); h.focus({ preventScroll: true }); },
  steps: (e) => open(() => stepsSheet(e.k)),
  'to-rules'() { addEventListener('popstate', () => go({ tab: 'rules' }), { once: true }); closeAll(); },
  welcomed: () => { if (docs['p/level'] == null) store.save({ 'p/level': L.levelNow(docs) }); closeAll(); },
  meal: (e) => open(() => mealSheet(e.at)),
  'auto-meal'(e) {
    const on = L.autoMeals(docs), next = L.MEALS.map((m) => m.k).filter((k) => (k === e.meal ? !on.includes(k) : on.includes(k))).join('');
    if (!next) return toast('Keep at least one meal.');
    store.save({ 'p/auto': next });
  },
  'add-meal': (e) => { addMeal = e.meal; drawSheet(); },
  fill() {
    const slots = L.slotsOf(L.weekOf(view.monday).filter((d) => d >= today()), L.autoMeals(docs)).filter((s) => L.isEmpty(docs, s));
    const change = L.suggest({ data, docs, checker, slots });
    toast(`${cap(counted(Object.keys(change)))} suggested`, store.save(change));
  },
  // One tap: with or without the plan, the whole week, for the meals that are ticked. Tap again for other ideas.
  suggest(e) {
    const level = Number(e.level), auto = L.autoMeals(docs);
    const slots = L.slotsOf(L.weekOf(view.monday).filter((d) => d >= today()), auto).filter((s) => L.canSuggest(docs, s));
    if (!slots.length) return toast(`You've chosen all the ${mealsSaid(auto)} yourself. Clear the week for new ideas.`);
    ideas = [...ideas, ...slots.map((s) => docs[s]?.i?.[0].k)].filter(Boolean).slice(-63);
    const meals = [...new Set(slots.map(L.mealOf))].join('');
    const change = L.suggest({ data, docs, checker, slots, level, weeks: { [view.monday]: meals }, not: ideas });
    const said = counted(Object.keys(change).filter(L.isSlot));
    toast(`${cap(said)} suggested, ${level ? `with ${data.plan}: ${levelName(level)}` : `without ${data.plan}`}`, store.save(change));
  },
  replace() {
    const bad = misfits();
    toast(`${cap(counted(bad))} replaced`, store.save(Object.fromEntries(Object.entries(pickFor(bad)).map(([k, v]) => [k, { ...v, z: 1 }]))));
  },
  shuffle(e) {
    const now = mainOf(docs[e.at]);
    seen = [...(seen.at === e.at ? seen : []), now?.k].filter(Boolean).slice(-15);
    seen.at = e.at;
    const change = pickFor([e.at], seen);
    if (!Object.keys(change).length) return toast('Nothing else fits. Try a looser setting.');
    const before = store.save(change);
    toast(`${dayOf(e.at)}, ${mealName(e.at)}: ${mainOf(docs[e.at]).n}`, before);
  },
  clear: () => clearFrom([today(), view.monday].sort()[1], L.addDays(view.monday, 6)),
  'clear-after': () => clearFrom([today(), L.addDays(view.monday, 7)].sort()[1]),
  'clear-yes'(e) {
    const saved = savedFrom(e.from, e.to || undefined).filter((s) => e.meals.includes(L.mealOf(s))), before = clearSlots(saved);
    back(); setTimeout(() => toast(`${cap(counted(saved))} cleared`, before), 60);
  },
  ahead(e) {
    const dates = [], auto = L.autoMeals(docs);
    for (let d = today(); d <= e.to; d = L.addDays(d, 1)) dates.push(d);
    const slots = L.slotsOf(dates, auto).filter((s) => L.isEmpty(docs, s));
    if (!slots.length) return toast(`Those ${mealsSaid(auto)} are all planned already.`);
    const level = aheadWith ? L.levelNow(docs) || 2 : 0;
    const change = L.suggest({ data, docs, checker, slots, level, weeks: L.freeWeeks(docs, slots) });
    toast(`${cap(counted(Object.keys(change).filter(L.isSlot)))} suggested, ${aheadWith ? 'with' : 'without'} ${data.plan}`, store.save(change));
  },
  undo() { const u = undoWith; toastEl.innerHTML = ''; undoWith = null; if (u) store.save(u); },
  choose(e) { find.for = { at: e.at }; Object.assign(find, { type: { b: 'Breakfast', l: 'Lunch', d: 'Main' }[L.mealOf(e.at)], q: '', protein: '', fav: false, more: 60 }); open(chooseSheet, 'big'); },
  extra(e) { find.for = { at: e.at, side: true }; Object.assign(find, { type: L.mealOf(e.at) === 'b' ? 'Smoothie' : 'Side', q: '', protein: '', fav: false, more: 60 }); open(chooseSheet, 'big'); },
  'drop-extra'(e) { const d = docs[e.at]; toast('Removed', setMeal(e.at, { ...d, i: d.i.filter((_, i) => i !== Number(e.i)) })); },
  found(e) {
    look = null;
    if (!find.for) return open(() => recipeSheet(e.k));
    acts.use({ k: e.k, at: find.for.at });
  },
  recipe: (e) => { look = null; open(() => recipeSheet(e.k)); },
  'look-people': (e) => { look = { k: e.k, n: upTo20(lookedAt(e.k) + Number(e.by)) }; drawSheet(); },
  addto(e) { const t = byKey.get(e.k).t; addMeal = t === 'Breakfast' || t === 'Smoothie' ? 'b' : 'd'; open(() => addToSheet(e.k)); },
  use(e) { const before = use(e.k, e.at); closeAll(); setTimeout(() => toast(`${byKey.get(e.k).n}: ${dayMeal(e.at)}`, before), 60); },
  move: (e) => open(() => moveSheet(e.at)),
  moveto(e) {
    const before = store.save({ [e.at]: ours(docs[e.to]), [e.to]: ours(docs[e.at]) });
    closeAll(); setTimeout(() => toast(`Moved to ${L.longDate(L.dateOf(e.to))}`, before), 60);
  },
  remove(e) { const before = setMeal(e.at, null); closeAll(); setTimeout(() => toast(`${dayOf(e.at)}'s ${mealName(e.at)} is open again`, before), 60); },
  status(e) { const before = setMeal(e.at, { s: e.s }); closeAll(); setTimeout(() => toast(`${dayOf(e.at)}, ${mealName(e.at)}: ${e.s === 'out' ? 'eating out' : 'leftovers'}`, before), 60); },
  aswritten(e, el) { const d = docs[e.at]; setMeal(e.at, { ...d, i: d.i.map(({ w: _, ...x }) => (el.checked ? { ...x, w: 1 } : x)) }); },
  'people-sheet': () => { scope = 'week'; open(peopleSheet); },
  'night-people'(e) { const n = upTo20(L.peopleFor(docs, e.at) + Number(e.by)), v = { ...docs[e.at], n }; if (n === L.weekPeople(docs, L.mondayOf(L.dateOf(e.at)))) delete v.n; setMeal(e.at, v); },
  'week-people'(e) { const n = upTo20(weekPeople() + Number(e.by)); store.save({ [`h/${view.monday}`]: n === people() ? null : n }); },
  people: (e) => store.save({ 'p/people': upTo20(people() + Number(e.by)), ...(e.all ? { [`h/${view.monday}`]: null } : {}) }),
  'same-people'(e) { const { n: _, ...v } = docs[e.at]; setMeal(e.at, v); },
  'to-shopping'() { addEventListener('popstate', () => go({ tab: 'shopping' }), { once: true }); closeAll(); },
  fav: (e) => store.save({ [`m/${e.k}`]: docs[`m/${e.k}`] === 1 ? null : 1 }),
  ingredient(e) { every = false; const at = { ...e }; open(() => ingredientSheet(at)); },
  every: (e) => { every = !!e.v; drawSheet(); },
  instead: (e) => useInstead(e.v),
  'instead-reset': () => useInstead(null),
  'forget-swap': (e) => toast('Back to the usual', store.save({ [e.k]: null })),
  hide(e) { const on = docs[`m/${e.k}`] === -1; toast(on ? 'Back on the list' : "Won't be suggested again", store.save({ [`m/${e.k}`]: on ? null : -1 })); },
  'f-fav': () => { find.fav = !find.fav; redraw(); },
  'f-fits': () => { find.fits = !find.fits; redraw(); },
  more: () => { find.more += 100; redraw(); },
  tick(e) {
    const { aisles, own } = shopping(), it = [...own, ...aisles.flatMap((a) => a.items)].find((i) => i.id === e.id);
    if (it) store.save({ [`s/${view.monday}/${it.id}`]: ticked(it) ? null : Object.keys(it.need || {}).length ? it.need : 1 });
  },
  unown: (e) => toast('Removed', store.save({ [e.k]: null, [`s/${view.monday}/x-${e.k.split('/')[2]}`]: null })),
  async copy() {
    const text = listText();
    try {
      if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('List copied'); }
    } catch (err) { if (err.name !== 'AbortError') toast("Couldn't copy the list on this device."); }
  },
  mode: (e) => store.save({ [`p/night/${e.day}`]: e.v || null }),
  reset: () => toast('Back to the standard rules', store.save(Object.fromEntries(data.groups.map((g) => [`p/rule/${g.k}`, null])))),
  async newest(e, el) {
    el.disabled = true; el.textContent = 'Checking…'; $('#looked').textContent = '';
    const found = await update.lookNow();
    el.disabled = false; el.textContent = 'Check for a new version';
    const said = $('#looked');
    if (said) said.textContent = { newest: 'You have the newest version.', coming: 'A new version is coming in. The app opens it by itself.', offline: "Can't check right now. The app tries again by itself." }[found];
  },
  signout: () => open(() => `${sheetHead('Lock this device?')}<p class="soft-text">Your plans stay safe for everyone else. You'll need the password to open them here again.</p><div class="stackv"><button class="btn main wide" data-act="signout-yes">Lock it</button><button class="btn quiet wide" data-act="back">Cancel</button></div>`),
  'signout-yes'() { stack = []; drawSheet(); store.signOut(); },
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && el.type !== 'checkbox' && acts[el.dataset.act]) acts[el.dataset.act](el.dataset, el);
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.act) return acts[el.dataset.act]?.(el.dataset, el);
  if (el.dataset.change === 'type') { find.type = el.value; find.protein = ''; redraw(); }
  if (el.dataset.change === 'protein') { find.protein = el.value; redraw(); }
  if (el.dataset.change === 'rule') {
    const g = data.groups.find((x) => x.k === el.dataset.g);
    store.save({ [`p/rule/${g.k}`]: el.value === g.r[L.levelNow(docs)] ? null : el.value });
  }
});
document.addEventListener('input', (e) => { if (e.target.dataset.input === 'steps') drafts[e.target.dataset.k] = e.target.value; if (e.target.dataset.input === 'q') { find.q = e.target.value; find.more = 60; redraw(); } });
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.dataset.submit === 'own') {
    const input = $('#own'), name = input.value.trim();
    if (!name) return;
    input.value = '';
    store.save({ [`x/${view.monday}/${Date.now().toString(36)}`]: name });
  }
  if (e.target.dataset.submit === 'instead') { const v = $('#other').value.trim(); if (v) useInstead(cap(v)); }
  if (e.target.dataset.submit === 'steps') {
    const k = e.target.dataset.k, v = $('#steps').value.trim().slice(0, STEPS_MAX), before = store.save({ [`n/${k}`]: v || null });
    delete drafts[k];
    back(); setTimeout(() => toast(v ? 'Saved' : 'Removed', before), 60);
  }
  if (e.target.dataset.submit === 'unlock') tryUnlock();
});

// ---------------------------------------------------------------- drawing
const SCREENS = { week: weekScreen, recipes: recipesScreen, shopping: shoppingScreen, rules: rulesScreen };
function draw() {
  docs = store.all();
  app.className = '';
  put(app, SCREENS[view.tab]());
  document.title = `${view.tab === 'rules' ? data.plan : TABS.find(([t]) => t === view.tab)[1]} · Our Dinners`;
}
function redraw() { if (stack.length) drawSheet(); else draw(); }
store.onChange((what) => {
  if (what === 'signed-out') return lockScreen();
  if (!data) return;
  if (what === 'status') { const s = $('#sync'); if (s) { s.textContent = syncText[store.status()]; s.className = `sync ${store.status()}`; } return; }
  docs = store.all();
  draw();
  if (stack.length) drawSheet();
});

function lockScreen(message = '') {
  document.title = 'Our Dinners';
  data = null; stack = [];
  if (sheet.open) sheet.close();
  document.documentElement.classList.remove('locked');
  app.className = 'locked-screen';
  app.innerHTML = `<main class="lock">${logo}<h1>Our Dinners</h1>
    <form data-submit="unlock"><label for="pw">Password</label>
      <div class="pw"><input id="pw" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required><button type="button" id="show" aria-pressed="false">Show</button></div>
      <p class="error" role="alert">${esc(message)}</p><button class="btn main wide" id="unlock">Open</button></form></main>`;
  $('#show').onclick = (e) => { const p = $('#pw'), on = p.type === 'password'; p.type = on ? 'text' : 'password'; e.target.textContent = on ? 'Hide' : 'Show'; e.target.setAttribute('aria-pressed', on); p.focus(); };
  $('#pw').focus();
}
async function tryUnlock() {
  const b = $('#unlock'), err = $('.error'), pw = $('#pw');
  if (!pw.value.trim()) return;
  b.disabled = true; b.textContent = 'Opening…'; err.textContent = '';
  const r = await store.unlock(pw.value);
  if (!r.error) return start();
  b.disabled = false; b.textContent = 'Open';
  err.textContent = { password: "That's not the password. Check capitals and try again.", wait: `Too many wrong tries. Wait ${plural(r.minutes || 10, 'minute')} and try again.`, offline: "Can't reach the planner. Check your internet and try again.", setup: "The planner's database isn't set up yet." }[r.error] || 'Something went wrong. Try again.';
  pw.select();
}

async function start() {
  app.className = 'locked-screen';
  app.innerHTML = `<main class="lock">${logo}<p>Getting your recipes…</p></main>`;
  let d;
  try { d = await store.loadRecipes(); } catch (e) {
    console.error(e);
    app.innerHTML = `<main class="lock">${logo}<h1>Couldn't open the recipes</h1><p>Check your internet, then try again.</p><button class="btn main" id="retry">Try again</button><button class="btn quiet" id="relock">Type the password again</button></main>`;
    $('#retry').onclick = start; $('#relock').onclick = () => store.signOut();
    return;
  }
  data = d;
  byKey = new Map(data.recipes.map((r) => [r.k, r]));
  checker = L.makeChecker(data);
  docs = store.all();
  // Late in the week with nothing left to cook, next week is what matters.
  const left = L.weekOf(view.monday).filter((x) => x >= today());
  if (left.length <= 2 && !L.slotsOf(left).some((s) => docs[s])) view.monday = L.addDays(view.monday, 7);
  const tab = location.hash.slice(1);
  if (TABS.some(([t]) => t === tab)) view.tab = tab;
  if (update.fresh && history.state?.monday >= L.mondayOf(today())) view.monday = history.state.monday; // the same week as before the update
  go({}, false);
  if (update.fresh) toast('The app is updated');
  await store.sync();
  if (data && docs['p/level'] == null && !stack.length) { scope = 'first'; open(welcomeSheet, 'big'); }
}

update.holdWhen(() => Object.keys(drafts).length > 0); // steps being written are only in memory
update.known.then(() => { if (data && view.tab === 'rules' && !stack.length) draw(); });
if (store.signedIn()) start(); else lockScreen();

// The fonts come last: on a slow connection the planner shouldn't wait for them.
document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Gabarito:wght@500;700&display=swap' }));
