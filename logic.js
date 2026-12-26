// The planner's rules, with no screen or storage code: dates, how strict, picking dinners, shopping.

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

// ---------------------------------------------------------------- how strict
// `docs` holds everything the household saved:
//   p/level 0-3 · p/people · p/night/{0-6} 'free' or 'off' · p/rule/{group} an own choice
//   w/{monday} {l: level just for that week} · d/{date} {i:[dish], n: people, s:'out'|'left', z: 1 suggested, not chosen}
//   a dish is {k: recipe, w: 1 as written, a: {ingredient: what we use instead}}
//   a/{ingredient} {s: name, n: what we always use instead}
//   n/{recipe} the household's own cooking steps
//   m/{recipe} 1 favourite, -1 hidden · s/{monday}/{item} 1 ticked · x/{monday}/{id} own item
// "What we use instead" is a name, '' to leave it out, or '=' to keep what the recipe says.
export const PEOPLE = 2;
export const levelNow = (docs) => docs['p/level'] ?? 2;
export const weekLevel = (docs, monday) => docs[`w/${monday}`]?.l ?? levelNow(docs);
export const nightMode = (docs, date) => docs[`p/night/${weekday(date)}`] ?? '';
export const levelFor = (docs, date) => (nightMode(docs, date) === 'free' ? 0 : weekLevel(docs, mondayOf(date)));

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
      if (x.x && swap.includes('grains')) { why.push(`it's built on ${x.s.toLowerCase()}`); line.do = 'bad'; return; }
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

// ---------------------------------------------------------------- choosing dinners
const RED = new Set(['Beef', 'Ostrich', 'Lamb', 'Pork']);
export const TOO_MANY = 4; // more swaps than this and it's hardly her recipe any more

// Picks a dinner for every date in `dates`, looking at what's already planned around them.
export function pickDinners({ data, docs, checker, dates, rand = Math.random, not = [] }) {
  const byKey = new Map(data.recipes.map((r) => [r.k, r]));
  const mains = data.recipes.filter((r) => r.t === 'Main' && (r.c ?? 0) >= 200 && docs[`m/${r.k}`] !== -1);
  const plan = new Map(); // date -> recipe
  const used = new Map(); // recipe key -> dates
  const note = (date, r) => {
    plan.set(date, r);
    if (!used.has(r.k)) used.set(r.k, []);
    used.get(r.k).push(date);
  };
  for (const [k, v] of Object.entries(docs)) {
    if (k.startsWith('d/') && v?.i?.length && !dates.includes(k.slice(2))) {
      const r = byKey.get(v.i[0].k);
      if (r) note(k.slice(2), r);
    }
  }
  const out = {};
  for (const date of [...dates].sort()) {
    const level = levelFor(docs, date);
    const cap = data.caps[level];
    const week = weekOf(mondayOf(date)).filter((d) => d !== date && plan.has(d)).map((d) => plan.get(d));
    const next = [plan.get(addDays(date, -1)), plan.get(addDays(date, 1))].filter(Boolean);
    const count = (f) => week.filter(f).length;
    let best = null;
    for (const gap of [28, 14, 6, 0]) {
      for (const r of mains) {
        if (not.includes(r.k)) continue;
        const c = checker(r, docs, level);
        if (c.fit === 'no') continue;
        const near = Math.min(...(used.get(r.k) || []).map((d) => Math.abs(daysBetween(d, date))), 9999);
        if (near < gap) continue;
        if (gap && c.swaps > TOO_MANY) continue;
        if (gap && cap?.red && RED.has(r.p) && count((w) => RED.has(w.p)) >= cap.red) continue;
        if (gap && cap?.oily && r.f && count((w) => w.f) >= cap.oily) continue;
        let score = rand() * 5 - c.swaps * 0.9;
        if (docs[`m/${r.k}`] === 1) score += 3;
        if (near < 90) score -= 2;
        score -= next.filter((n) => n.p === r.p).length * 3 + next.filter((n) => n.y === r.y).length * 2;
        score -= Math.max(0, count((w) => w.p === r.p) - 1) * 2.5 + Math.max(0, count((w) => w.y === r.y) - 1) * 1.5;
        if (!best || score > best.score) best = { r, score };
      }
      if (best) break;
    }
    if (best) {
      note(date, best.r);
      out[date] = best.r;
    }
  }
  return out;
}

export const isEmpty = (docs, date) => !docs[`d/${date}`] && nightMode(docs, date) !== 'off';

// ---------------------------------------------------------------- suggesting whole weeks
// How strict "with" means: what the week or the household already uses, else Medium.
export const strictLevel = (docs, monday) => weekLevel(docs, monday) || levelNow(docs) || 2;
// Nights a new suggestion may fill: open ones, and earlier suggestions nobody has touched.
export const canSuggest = (docs, date) => nightMode(docs, date) !== 'off' && (!docs[`d/${date}`] || docs[`d/${date}`].z === 1);

// Dinners for `dates`, as changes to save. `levels` sets how strict some weeks are: {monday: level}.
export function suggest({ data, docs, checker, dates, levels = {}, not = [], rand }) {
  const change = {}, next = { ...docs };
  for (const [monday, l] of Object.entries(levels)) {
    const k = `w/${monday}`;
    if (l === levelNow(docs)) { if (docs[k]) change[k] = null; delete next[k]; } else change[k] = next[k] = { l };
  }
  const picks = pickDinners({ data, docs: next, checker, dates, not, rand });
  const missing = dates.filter((d) => !picks[d]);
  if (missing.length && not.length) { // too much left out: allow the earlier ideas again
    for (const [d, r] of Object.entries(picks)) next[`d/${d}`] = { i: [{ k: r.k }] };
    Object.assign(picks, pickDinners({ data, docs: { ...next }, checker, dates: missing, rand }));
  }
  for (const [d, r] of Object.entries(picks)) change[`d/${d}`] = { i: [{ k: r.k }], z: 1 };
  return change;
}

// Which weeks may change how strict they are when planning ahead: those with nothing decided yet.
export function freeWeeks(docs, dates) {
  const busy = new Set(Object.keys(docs).filter((k) => k.startsWith('d/') && docs[k]?.i).map((k) => mondayOf(k.slice(2))));
  return [...new Set(dates.map(mondayOf))].filter((m) => !busy.has(m) && !docs[`w/${m}`]);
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

// Everything to buy for these dates, added together and sorted by aisle.
export function shoppingList({ data, docs, checker, dates }) {
  const byKey = new Map(data.recipes.map((r) => [r.k, r]));
  const items = new Map();
  const add = (name, aisle, n, unit, date, cooked) => {
    if (JUICE[unit] && /^(lemons|limes)$/i.test(name)) { n *= JUICE[unit]; unit = 'fruit'; }
    const id = slug(name);
    if (!items.has(id)) items.set(id, { id, name, aisle, sums: new Map(), days: new Set() });
    const it = items.get(id);
    it.days.add(date);
    if (n) {
      const u = (unit || '') + (cooked ? '|cooked' : '');
      it.sums.set(u, (it.sums.get(u) || 0) + n);
    }
  };
  for (const date of dates) {
    const d = docs[`d/${date}`];
    if (!d?.i) continue;
    const people = d.n ?? docs['p/people'] ?? PEOPLE;
    for (const it of d.i) {
      const r = byKey.get(it.k);
      if (!r) continue;
      const scale = people / (r.s || 1);
      for (const l of checker(r, docs, levelFor(docs, date), it).lines) {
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
    const text = [...it.sums].map(([u, n]) => {
      const [unit, cooked] = u.split('|');
      if (unit === 'fruit') return String(Math.ceil(n - 0.05));
      return amount(unit ? n : Math.ceil(n * 2 - 0.05) / 2, unit) + (cooked ? ' cooked' : '');
    }).join(' + ');
    (out.find((a) => a.name === it.aisle) || out[6]).items.push({ id: it.id, name: it.name, amount: text, days: [...it.days].sort() });
  }
  for (const a of out) a.items.sort((p, q) => p.name.localeCompare(q.name));
  return out.filter((a) => a.items.length);
}
