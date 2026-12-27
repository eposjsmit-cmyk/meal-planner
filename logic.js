// The planner's rules, with no screen or storage code: dates, meals, how strict, picking recipes, shopping.

// ---------------------------------------------------------------- dates ("2027-01-04", weeks start on Monday)
const DAY = 86400000;
const ms = (d) => Date.parse(d + 'T00:00:00Z');
const iso = (t) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d, n) => iso(ms(d) + n * DAY);
export const weekday = (d) => (new Date(ms(d)).getUTCDay() + 6) % 7; // 0 = Monday
export const mondayOf = (d) => addDays(d, -weekday(d));
export const weekOf = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
export const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
export const todayIso = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dayNum = (d) => Number(d.slice(8));
export const monthOf = (d) => MONTHS[Number(d.slice(5, 7)) - 1];
export const longDate = (d) => `${DAYS[weekday(d)]} ${dayNum(d)} ${monthOf(d)}`;
export function weekLabel(monday) {
  const end = addDays(monday, 6);
  const [a, b] = [monthOf(monday), monthOf(end)];
  return a === b ? `${dayNum(monday)} – ${dayNum(end)} ${b}` : `${dayNum(monday)} ${a.slice(0, 3)} – ${dayNum(end)} ${b.slice(0, 3)}`;
}

// ---------------------------------------------------------------- the meals of a day
// Every meal is saved under its own name, its "slot": b/2027-01-04, l/2027-01-04, d/2027-01-04.
export const MEALS = [{ k: 'b', n: 'Breakfast', many: 'breakfasts' }, { k: 'l', n: 'Lunch', many: 'lunches' }, { k: 'd', n: 'Dinner', many: 'dinners' }];
export const slot = (meal, date) => `${meal}/${date}`;
export const mealOf = (at) => at[0];
export const dateOf = (at) => at.slice(2);
export const isSlot = (k) => /^[bld]\/\d/.test(k);
export const slotsOf = (dates, meals = 'bld') => dates.flatMap((d) => MEALS.filter((m) => meals.includes(m.k)).map((m) => slot(m.k, d)));
// Which meals a suggestion fills.
export const autoMeals = (docs) => docs['p/auto'] || 'd';

// ---------------------------------------------------------------- how strict
// `docs` holds everything the household saved:
//   p/level 0-3 · p/people · p/auto meals to suggest, like 'bd' · p/night/{0-6} 'free' or 'off' (dinners) · p/rule/{group} an own choice
//   h/{monday} how many people just for that week
//   w/{monday} {l: level just for that week, m: {b: level just for its breakfasts}}
//   b/{date}, l/{date}, d/{date} {i:[dish], n: people just for this meal, s:'out'|'left', z: 1 suggested, not chosen}
//   a dish is {k: recipe, w: 1 as written, a: {ingredient: what we use instead}}
//   a/{ingredient} {s: name, n: what we always use instead}
//   n/{recipe} the household's own cooking steps
//   m/{recipe} 1 favourite, -1 hidden · s/{monday}/{item} ticked: 1, or how much was needed then · x/{monday}/{id} own item
// "What we use instead" is a name, '' to leave it out, or '=' to keep what the recipe says.
export const PEOPLE = 2;
export const weekPeople = (docs, monday) => docs[`h/${monday}`] ?? docs['p/people'] ?? PEOPLE;
export const peopleFor = (docs, at) => docs[at]?.n ?? weekPeople(docs, mondayOf(dateOf(at)));
export const levelNow = (docs) => docs['p/level'] ?? 2;
export const weekLevel = (docs, monday, meal) => docs[`w/${monday}`]?.m?.[meal] ?? docs[`w/${monday}`]?.l ?? levelNow(docs);
export const nightMode = (docs, at) => (mealOf(at) === 'd' ? docs[`p/night/${weekday(dateOf(at))}`] ?? '' : '');
export const levelFor = (docs, at) => (nightMode(docs, at) === 'free' ? 0 : weekLevel(docs, mondayOf(dateOf(at)), mealOf(at)));

// The week's setting once `meals` go to `level`. Other meals already planned that week keep theirs.
export function weekAt(docs, monday, meals, level) {
  const w = docs[`w/${monday}`], base = w?.l ?? levelNow(docs), days = weekOf(monday);
  const others = MEALS.filter((m) => !meals.includes(m.k) && days.some((d) => docs[slot(m.k, d)]?.i));
  if (others.every((m) => weekLevel(docs, monday, m.k) === level)) return level === levelNow(docs) ? null : { l: level };
  const own = { ...w?.m, ...Object.fromEntries([...meals].map((k) => [k, level])) };
  const m = Object.fromEntries(Object.entries(own).filter(([, l]) => l !== base));
  return { ...(w?.l != null ? { l: w.l } : {}), m };
}

export function rulesFor(data, docs, level) {
  const out = {};
  for (const g of data.groups) out[g.k] = level === 0 ? 'eat' : docs[`p/rule/${g.k}`] ?? g.r[level];
  return out;
}

export const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'x';

// Something chosen by hand for ingredient x: its aisle, food groups and how much.
function chosen(lib, x, name) {
  if (name === x.w) return { w: name, wa: x.wa, t: [], we: x.we, wg: x.wg };
  const [i, amt] = (lib.of[x.s] || []).find(([n]) => lib.items[n].n === name) || [lib.items.findIndex((a) => a.n === name), 0];
  const it = lib.items[i] || { n: name, g: x.g, t: [] };
  return { w: name, wa: it.g, t: it.t, we: amt === '=', wg: typeof amt === 'number' ? amt : 0 };
}

// What a recipe needs under these rules. fit: 'yes' as written, 'swap' with stand-ins, 'no' leave it.
// `own` gives the household's own choice for an ingredient, if there is one.
export function check(r, rules, groups, lib, own = () => undefined) {
  const lines = [];
  const why = [];
  let swaps = 0;
  if (r.p === 'Meat-free' && r.t === 'Main' && rules.meat_free !== 'eat' && rules.meat_free !== 'little') why.push('no meat, fish or eggs');
  r.i.forEach((x) => {
    const line = { x };
    lines.push(line);
    const mine = own(x);
    if (mine === '=') { line.own = true; return; }
    if (mine === '') { line.do = 'drop'; line.own = true; if (!x.o) swaps++; return; }
    if (mine != null) {
      Object.assign(line, { do: 'swap', own: true, by: chosen(lib, x, mine) });
      line.off = line.by.t.some((t) => rules[t] === 'swap' || rules[t] === 'avoid');
      swaps++;
      return;
    }
    const tags = x.t || [];
    const bad = tags.filter((t) => rules[t] === 'avoid');
    const swap = tags.filter((t) => rules[t] === 'swap');
    if (bad.length || swap.length) {
      if (x.o) { line.do = 'drop'; return; } // optional anyway
      if (bad.length) { why.push(x.s.toLowerCase()); line.do = 'bad'; return; }
      if (x.x && swap.includes(x.x === 1 ? 'grains' : x.x)) { why.push(`it's built on ${x.s.toLowerCase()}`); line.do = 'bad'; return; }
      line.do = x.w ? 'swap' : 'drop';
      line.by = x;
      if (swap.some((t) => !groups[t]?.m)) swaps++;
    } else {
      const small = tags.find((t) => rules[t] === 'little');
      if (small && !x.o) line.small = groups[small]?.s || 'a little';
    }
  });
  return { fit: why.length ? 'no' : swaps ? 'swap' : 'yes', swaps, why: [...new Set(why)], lines };
}

export function makeChecker(data) {
  const groups = Object.fromEntries(data.groups.map((g) => [g.k, g]));
  const seen = new WeakMap(); // answers for one state of `docs`, which is a new object after every change
  const known = (docs) => {
    let s = seen.get(docs);
    if (!s) {
      const always = {};
      for (const k in docs) if (k.startsWith('a/')) always[k.slice(2)] = docs[k].n;
      seen.set(docs, (s = { always, rules: [], done: new Map() }));
    }
    return s;
  };
  // `dish` is the planned dish, when it matters how this one is being cooked.
  return (r, docs, level, dish) => {
    const s = known(docs), l = dish?.w ? 0 : level;
    const rules = (s.rules[l] ??= rulesFor(data, docs, l));
    const find = (x) => dish?.a?.[slug(x.s)] ?? (dish?.w ? undefined : s.always[slug(x.s)]);
    if (dish?.a) return check(r, rules, groups, data.alts, find);
    const key = `${l}${dish?.w ? 'w' : ''}/${r.k}`;
    if (!s.done.has(key)) s.done.set(key, check(r, rules, groups, data.alts, find));
    return s.done.get(key);
  };
}

// What else could go in for ingredient x: those that fit the rules first.
export function alternatives(data, docs, level, x) {
  const rules = rulesFor(data, docs, level);
  const list = (data.alts.of[x.s] || []).map(([i, amt]) => ({ ...data.alts.items[i], amt }));
  if (x.w && !list.some((a) => a.n === x.w)) list.unshift({ n: x.w, g: x.wa, t: [], amt: x.we ? '=' : x.wg || 0 });
  return list.map((a) => {
    const off = a.t.some((t) => rules[t] === 'swap' || rules[t] === 'avoid');
    return { ...a, off, small: !off && data.groups.find((g) => a.t.includes(g.k) && rules[g.k] === 'little')?.s };
  }).sort((a, b) => a.off - b.off);
}

// ---------------------------------------------------------------- choosing recipes
const RED = new Set(['Beef', 'Ostrich', 'Lamb', 'Pork']);
export const TOO_MANY = 4; // more swaps than this and it's hardly her recipe any more
export const suits = { // what can be suggested for a meal
  b: (r) => r.t === 'Breakfast' && (r.c ?? 0) >= 200,
  l: (r) => r.l === 1 && (r.c ?? 0) >= 200,
  d: (r) => r.t === 'Main' && (r.c ?? 0) >= 200,
};
const GAPS = { b: [14, 6, 3, 1, 0], l: [21, 10, 5, 1, 0], d: [28, 14, 6, 1, 0] }; // days before a recipe comes back, while there's enough to choose from
const order = (at) => dateOf(at) + MEALS.findIndex((m) => m.k === mealOf(at));

// Picks a recipe for every slot in `slots`, looking at what's already planned around them.
export function pickMeals({ data, docs, checker, slots, rand = Math.random, not = [] }) {
  const byKey = new Map(data.recipes.map((r) => [r.k, r]));
  const pool = Object.fromEntries(MEALS.map((m) => [m.k, data.recipes.filter((r) => suits[m.k](r) && docs[`m/${r.k}`] !== -1)]));
  const plan = new Map(); // slot -> recipe
  const used = new Map(); // recipe key -> dates
  const note = (at, r) => {
    plan.set(at, r);
    if (!used.has(r.k)) used.set(r.k, []);
    used.get(r.k).push(dateOf(at));
  };
  const open = new Set(slots);
  for (const [k, v] of Object.entries(docs)) {
    if (isSlot(k) && v?.i?.length && !open.has(k)) {
      const r = byKey.get(v.i[0].k);
      if (r) note(k, r);
    }
  }
  const out = {};
  for (const at of [...slots].sort((a, b) => (order(a) < order(b) ? -1 : 1))) {
    const meal = mealOf(at), date = dateOf(at), level = levelFor(docs, at), cap = data.caps[level];
    const planned = (list) => list.filter((s) => s !== at && plan.has(s)).map((s) => plan.get(s));
    const days = weekOf(mondayOf(date));
    const week = planned(days.map((d) => slot(meal, d))), all = cap ? planned(slotsOf(days)) : [];
    const next = planned([slot(meal, addDays(date, -1)), slot(meal, addDays(date, 1)), ...(meal === 'b' ? [] : [slot('l', date), slot('d', date)])]);
    const count = (list, f) => list.filter(f).length;
    let best = null;
    for (const gap of GAPS[meal]) {
      for (const r of pool[meal]) {
        if (not.includes(r.k)) continue;
        const c = checker(r, docs, level);
        if (c.fit === 'no') continue;
        const near = Math.min(...(used.get(r.k) || []).map((d) => Math.abs(daysBetween(d, date))), 9999);
        if (near < gap) continue;
        if (gap && c.swaps > TOO_MANY) continue;
        if (gap && cap?.red && RED.has(r.p) && count(all, (w) => RED.has(w.p)) >= cap.red) continue;
        if (gap && cap?.oily && r.f && count(all, (w) => w.f) >= cap.oily) continue;
        let score = rand() * 5 - c.swaps * 0.9;
        if (docs[`m/${r.k}`] === 1) score += 3;
        if (near < 90) score -= 2;
        if (meal === 'd' && r.l) score -= 1.5; // salads and lunchboxes are lunch first
        if (meal !== 'b') score -= next.filter((n) => n.p === r.p).length * 3 + Math.max(0, count(week, (w) => w.p === r.p) - 1) * 2.5;
        score -= next.filter((n) => n.y === r.y).length * 2 + Math.max(0, count(week, (w) => w.y === r.y) - 1) * 1.5;
        if (!best || score > best.score) best = { r, score };
      }
      if (best) break;
    }
    if (best) {
      note(at, best.r);
      out[at] = best.r;
    }
  }
  return out;
}

export const isEmpty = (docs, at) => !docs[at] && nightMode(docs, at) !== 'off';

// ---------------------------------------------------------------- suggesting whole weeks
// How strict "with" means: what the week or the household already uses, else Medium.
export const strictLevel = (docs, monday) => weekLevel(docs, monday) || levelNow(docs) || 2;
// Meals a new suggestion may fill: open ones, and earlier suggestions nobody has touched.
export const canSuggest = (docs, at) => nightMode(docs, at) !== 'off' && (!docs[at] || docs[at].z === 1);

// Recipes for `slots`, as changes to save. `weeks` says which meals of which weeks go to `level`: {monday: 'bd'}.
export function suggest({ data, docs, checker, slots, level, weeks = {}, not = [], rand }) {
  const change = {}, next = { ...docs };
  for (const [monday, meals] of Object.entries(weeks)) {
    const k = `w/${monday}`, w = weekAt(docs, monday, meals, level);
    if (w) change[k] = next[k] = w; else { if (docs[k]) change[k] = null; delete next[k]; }
  }
  const picks = pickMeals({ data, docs: next, checker, slots, not, rand });
  const missing = slots.filter((s) => !picks[s]);
  if (missing.length && not.length) { // too much left out: allow the earlier ideas again
    for (const [s, r] of Object.entries(picks)) next[s] = { i: [{ k: r.k }] };
    Object.assign(picks, pickMeals({ data, docs: { ...next }, checker, slots: missing, rand }));
  }
  for (const [s, r] of Object.entries(picks)) change[s] = { i: [{ k: r.k }], z: 1 };
  return change;
}

// When planning ahead, the weeks where a meal may still change how strict it is, as {monday: 'bd'}.
// A meal that's already started keeps its setting, and so does a week set by hand that is still open.
export function freeWeeks(docs, slots) {
  const started = {};
  for (const k in docs) if (isSlot(k) && docs[k]?.i) (started[mondayOf(dateOf(k))] ??= new Set()).add(mealOf(k));
  const out = {};
  for (const s of slots) {
    const monday = mondayOf(dateOf(s)), meal = mealOf(s), busy = started[monday];
    if (busy ? busy.has(meal) : docs[`w/${monday}`]) continue;
    if (!out[monday]?.includes(meal)) out[monday] = (out[monday] || '') + meal;
  }
  return out;
}

// ---------------------------------------------------------------- amounts
const FRACTIONS = [[0.25, '¼'], [0.333, '⅓'], [0.5, '½'], [0.667, '⅔'], [0.75, '¾']];
export function niceNumber(n) {
  if (n >= 20) return String(Math.round(n / 5) * 5);
  if (n >= 10) return String(Math.round(n));
  const whole = Math.floor(n + 0.04);
  const rest = n - whole;
  if (rest < 0.12) return String(whole || Math.max(0.1, Math.round(n * 10) / 10));
  const f = FRACTIONS.reduce((a, b) => (Math.abs(b[0] - rest) < Math.abs(a[0] - rest) ? b : a));
  if (rest > 0.87) return String(whole + 1);
  return (whole || '') + f[1];
}
export function amount(n, unit) {
  if (n == null) return '';
  if ((unit === 'g' || unit === 'ml') && n >= 1000) return `${Math.round(n / 50) / 20} ${unit === 'g' ? 'kg' : 'l'}`;
  const s = niceNumber(n);
  if (!unit) return s;
  if (unit === 'cup' || unit === 'slice') return `${s} ${unit}${n > 1 ? 's' : ''}`;
  return `${s} ${unit}`;
}

// ---------------------------------------------------------------- shopping
export const AISLES = ['Fruit & veg', 'Meat & fish', 'Dairy & eggs', 'Bread, rice & pasta', 'Tins & sauces', 'Baking & snacks', 'Cupboard basics'];

const JUICE = { tbsp: 1 / 3, tsp: 1 / 9, ml: 1 / 45 }; // of one lemon or lime

// What a line needs, per unit ('g', 'tbsp', '' for whole ones, 'fruit' for lemons, 'g|cooked'), as it's bought.
const toBuy = (u, n) => { const [unit] = u.split('|'); return unit === 'fruit' ? Math.ceil(n - 0.05) : unit ? Math.round(n * 1000) / 1000 : Math.ceil(n * 2 - 0.05) / 2; };
export const needText = (need) => Object.entries(need).map(([u, n]) => {
  const [unit, cooked] = u.split('|');
  return (unit === 'fruit' ? String(n) : amount(n, unit)) + (cooked ? ' cooked' : '');
}).join(' + ');
// Is what was ticked off still enough? More people or more meals can ask for more. `had` is 1 when no amount was kept.
export const enough = (need, had) => had === 1 || (!!had && Object.entries(need || {}).every(([u, n]) => n <= (had[u] || 0) * 1.01));

// Everything to buy for these dates, added together and sorted by aisle.
export function shoppingList({ data, docs, checker, dates }) {
  const byKey = new Map(data.recipes.map((r) => [r.k, r]));
  const items = new Map();
  const add = (name, aisle, n, unit, date, cooked) => {
    if (JUICE[unit] && /^(lemons|limes)$/i.test(name)) { n *= JUICE[unit]; unit = 'fruit'; }
    if (!unit && name === 'Egg whites') { n *= 30; unit = 'g'; }
    const id = slug(name);
    if (!items.has(id)) items.set(id, { id, name, aisle, sums: new Map(), days: new Set() });
    const it = items.get(id);
    it.days.add(date);
    if (n) {
      const u = (unit || '') + (cooked ? '|cooked' : '');
      it.sums.set(u, (it.sums.get(u) || 0) + n);
    }
  };
  for (const at of slotsOf(dates)) {
    const d = docs[at], date = dateOf(at);
    if (!d?.i) continue;
    const people = peopleFor(docs, at);
    for (const it of d.i) {
      const r = byKey.get(it.k);
      if (!r) continue;
      const scale = people / (r.s || 1);
      for (const l of checker(r, docs, levelFor(docs, at), it).lines) {
        const { x, by } = l;
        if (l.do === 'drop') continue;
        if (l.do === 'swap') {
          const n = by.we ? (x.a || 0) * scale : (by.wg || 0) * people;
          (data.buy[by.w] || [[by.w, by.wa || AISLES[6]]]).forEach(([name, aisle, grams], i) => {
            if (i) add(name, aisle, 0, '', date);
            else if (grams && !by.we) add(name, aisle, n / grams, '', date);
            else add(name, aisle, n, by.we ? x.u : 'g', date, by.we && x.ck);
          });
        }
        else add(x.s, x.g, x.a ? x.a * scale : 0, x.u, date, x.ck);
      }
    }
  }
  const out = AISLES.map((name) => ({ name, items: [] }));
  for (const it of items.values()) {
    const need = Object.fromEntries([...it.sums].map(([u, n]) => [u, toBuy(u, n)]));
    (out.find((a) => a.name === it.aisle) || out[6]).items.push({ id: it.id, name: it.name, need, amount: needText(need), days: [...it.days].sort() });
  }
  for (const a of out) a.items.sort((p, q) => p.name.localeCompare(q.name));
  return out.filter((a) => a.items.length);
}
