// Checks the planner's rules on the real recipes (../planner_data.json, made by app_data.py).
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as L from '../logic.js';

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); passed++; };

eq(L.mondayOf('2027-01-01'), '2026-12-28', 'week starts on Monday');
eq(L.weekLabel('2026-12-28'), '28 Dec – 3 Jan', 'week over new year');
eq(L.weekLabel('2027-01-04'), '4 – 10 January', 'week inside a month');
eq(L.addDays('2027-03-28', 1), '2027-03-29', 'plain day maths');
eq([L.amount(1500, 'g'), L.amount(262, 'g'), L.amount(0.5), L.amount(1.5, 'cup'), L.amount(2.96, 'tbsp')], ['1.5 kg', '260 g', '½', '1½ cups', '3 tbsp'], 'amounts');

const file = new URL('../../planner_data.json', import.meta.url);
if (!existsSync(file)) {
  console.log(`planner: ${passed} checks passed (recipe checks skipped, planner_data.json is not here)`);
} else {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const checker = L.makeChecker(data);
  const mains = data.recipes.filter((r) => r.t === 'Main');
  const by = new Map(data.recipes.map((r) => [r.k, r]));
  const fits = (docs, l) => mains.filter((r) => checker(r, docs, l).fit !== 'no').length;

  // Every dinner can be cooked from the app, and its shopping is complete
  const holds = (name, item) => { const m = mains.find((r) => r.n.startsWith(name)); ok(m && m.i.some((x) => x.s === item), `${name} buys ${item}`); };
  ok(mains.every((r) => r.d && r.d.length >= 3 && r.d.length <= 5 && r.d.every((s) => s.length > 10 && s.endsWith('.'))), 'cooking steps for every dinner');
  holds('Burger Square', 'Brown sandwich thins'); holds('Creamy Cheesy Tuna Pasta', 'Tuna (tinned)'); holds('Spicy Mince Burrito', 'Tortilla wraps'); holds('Chicken Base Pizza', 'Egg whites');
  ok(data.recipes.every((r) => r.i.length && r.i.every((x) => x.s && !/^[(]/.test(x.n))), 'no ingredient starts with a note');

  let n = 7;
  const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647);

  // How strict
  ok(mains.every((r) => checker(r, {}, 0).fit === 'yes' && checker(r, {}, 0).lines.every((l) => !l.do && !l.small)), 'Off changes nothing at all');
  const swaps = [0, 1, 2, 3].map((l) => mains.reduce((s, r) => s + checker(r, {}, l).swaps, 0));
  ok(swaps[0] === 0 && swaps[1] < swaps[2] && swaps[2] < swaps[3], 'each level asks for more swaps than the one before');
  ok(fits({}, 0) === mains.length && fits({}, 3) >= 150, 'plenty to eat on Strict');
  ok(fits({ 'p/rule/dairy': 'avoid' }, 2) < fits({}, 2), 'own rule counts');
  ok(fits({ 'p/rule/dairy': 'avoid' }, 0) === mains.length, 'own rules sleep while Exodus is off');

  // Every stand-in is itself allowed on Strict
  const banned = /mushroom|carrot|butternut|pumpkin|potato|rice(?!\b.*cauli)|cheese|yogh|milk|soy|aminos|sugar|honey|ostrich|bacon|pasta|bread|beans?\b/i;
  const standins = new Set(data.recipes.flatMap((r) => r.i.map((x) => x.w)).filter(Boolean));
  for (const w of standins) ok(!banned.test(w.replace(/cauliflower rice|green beans/i, '')), `stand-in "${w}" is on the strict list`);

  // Filling weeks
  for (const level of [0, 1, 2, 3]) {
    const docs = { 'p/level': level };
    const dates = Array.from({ length: 364 }, (_, i) => L.addDays('2027-01-04', i));
    const t0 = performance.now();
    const picks = L.pickDinners({ data, docs, checker, dates, rand });
    const took = performance.now() - t0;
    eq(Object.keys(picks).length, 364, `level ${level}: a whole year is filled`);
    ok(took < 4000, `level ${level}: quickly (${Math.round(took)} ms)`);
    let close = 0, same = 0, red = 0, oily = 0;
    for (let i = 0; i < 364; i++) {
      const r = picks[dates[i]];
      ok(checker(r, docs, level).fit !== 'no', 'only dinners that fit');
      for (let j = 1; j < 14 && i + j < 364; j++) if (picks[dates[i + j]].k === r.k) close++;
      if (i && picks[dates[i - 1]].p === r.p) same++;
    }
    for (let w = 0; w < 52; w++) {
      const wk = dates.slice(w * 7, w * 7 + 7).map((d) => picks[d]);
      red = Math.max(red, wk.filter((r) => ['Beef', 'Ostrich'].includes(r.p)).length);
      oily = Math.max(oily, wk.filter((r) => r.f).length);
    }
    eq(close, 0, `level ${level}: nothing twice within two weeks`);
    ok(level < 3 || (red <= 3 && oily <= 1), `Strict: red meat ${red} and salmon or trout ${oily} a week at most`);
    console.log(`  level ${level}: ${new Set(Object.values(picks).map((r) => r.k)).size} different dinners in a year, same protein two nights running ${same} times, ${Math.round(took)} ms`);
  }

  // Nights off, one looser week, hidden dinners
  const docs = { 'p/level': 3, 'p/night/4': 'free', 'p/night/6': 'off', 'w/2027-01-11': { l: 0 } };
  eq(['2027-01-07', '2027-01-08', '2027-01-12'].map((d) => L.levelFor(docs, d)), [3, 0, 0], 'free Fridays and a week off');
  ok(!L.isEmpty(docs, '2027-01-10') && L.isEmpty(docs, '2027-01-09'), 'not cooking on Sundays');
  const hide = Object.fromEntries(mains.slice(20).map((r) => [`m/${r.k}`, -1]));
  const few = L.pickDinners({ data, docs: { 'p/level': 0, ...hide }, checker, dates: L.weekOf('2027-01-04'), rand });
  ok(Object.values(few).every((r) => hide[`m/${r.k}`] !== -1) && Object.keys(few).length === 7, 'hidden dinners stay hidden');

  // Shopping adds up
  const r = mains.find((m) => m.s === 1 && m.i.some((x) => x.s === 'Chicken breast' && x.u === 'g' && !x.ck && x.a));
  const x = r.i.find((i) => i.s === 'Chicken breast' && !i.ck);
  const list = (d, dates = ['2027-01-04', '2027-01-05']) => L.shoppingList({ data, docs: d, checker, dates });
  const find = (l, name) => l.flatMap((a) => a.items).find((i) => i.name === name);
  const night = { i: [{ k: r.k }] };
  const base = { 'p/level': 0, 'd/2027-01-04': night, 'd/2027-01-05': night };
  eq(find(list(base), 'Chicken breast').amount, L.amount(x.a * 4, 'g'), 'two people, two nights');
  eq(find(list({ ...base, 'p/people': 3, 'd/2027-01-05': { ...night, n: 1 } }), 'Chicken breast').amount, L.amount(x.a * 4, 'g'), 'three people, then one');
  const rice = mains.find((m) => m.i.some((i) => i.s === 'White rice') && checker(m, {}, 2).fit !== 'no');
  const one = { 'p/level': 2, 'd/2027-01-04': { i: [{ k: rice.k }] } };
  ok(find(list(one), 'Cauliflower rice') && !find(list(one), 'White rice'), 'the list buys the stand-in');
  const asIs = { 'p/level': 2, 'd/2027-01-04': { i: [{ k: rice.k, w: 1 }] } };
  ok(find(list(asIs), 'White rice'), 'unless you cook it as written');

  // One-tap suggestions, with and without the plan
  const mon = '2027-02-01', wk = L.weekOf(mon);
  const apply = (d, c) => { const o = { ...d }; for (const [k, v] of Object.entries(c)) if (v == null) delete o[k]; else o[k] = v; return o; };
  const dinners = (d, days = wk) => days.map((x) => d[`d/${x}`]?.i[0].k);
  let st = { 'p/level': 3 };
  st = apply(st, L.suggest({ data, docs: st, checker, dates: wk, levels: { [mon]: 3 }, rand }));
  ok(dinners(st).every((k) => k && checker(by.get(k), st, 3).fit !== 'no') && !st[`w/${mon}`], 'a week with the plan');
  const beforeOut = dinners(st);
  st = apply(st, L.suggest({ data, docs: st, checker, dates: wk, levels: { [mon]: 0 }, not: beforeOut, rand }));
  ok(L.weekLevel(st, mon) === 0 && L.weekLevel(st, '2027-02-08') === 3, 'without the plan, for that week only');
  ok(!dinners(st).some((k) => beforeOut.includes(k)), 'the next idea is a different week');
  const mine = { i: [{ k: mains[0].k }] };
  st = { ...st, [`d/${wk[2]}`]: mine, [`d/${wk[4]}`]: { s: 'out' }, 'p/night/6': 'off' };
  delete st[`d/${wk[6]}`];
  eq(wk.filter((d) => L.canSuggest(st, d)), [wk[0], wk[1], wk[3], wk[5]], 'own dinners, eating out and nights off are left alone');
  st = apply(st, L.suggest({ data, docs: st, checker, dates: wk.filter((d) => L.canSuggest(st, d)), levels: { [mon]: 3 }, rand }));
  ok(!st[`w/${mon}`] && st[`d/${wk[2]}`] === mine, 'back with the plan');
  const tiny = { 'p/level': 0, ...Object.fromEntries(mains.slice(8).map((r) => [`m/${r.k}`, -1])) };
  const some = L.suggest({ data, docs: tiny, checker, dates: wk, not: mains.slice(0, 6).map((r) => r.k), rand });
  eq(Object.keys(some).filter((k) => k.startsWith('d/')).length, 7, 'few recipes left: earlier ideas come back rather than an open night');
  const later = Array.from({ length: 28 }, (_, i) => L.addDays(mon, i));
  eq(L.freeWeeks({ ...st, 'w/2027-02-15': { l: 1 } }, later), ['2027-02-08', '2027-02-22'], 'planning ahead leaves started weeks as they are');

  // Something else for an ingredient
  const id = L.slug('White rice'), date = '2027-01-04';
  const withA = (a, extra = {}) => ({ 'p/level': 2, [`d/${date}`]: { i: [{ k: rice.k, a }] }, ...extra });
  const names = (d) => list(d, [date]).flatMap((s) => s.items).map((i) => i.name);
  ok(names(withA({ [id]: 'Quinoa' })).includes('Quinoa') && !names(withA({ [id]: 'Quinoa' })).includes('Cauliflower rice'), 'our own choice beats the stand-in');
  ok(names(withA({ [id]: '=' })).includes('White rice'), 'keeping it counts too');
  ok(!names(withA({ [id]: '' })).some((x) => /rice$/i.test(x)), 'leaving it out leaves it off the list');
  ok(names(withA({ [id]: 'Leftover pap' })).includes('Leftover pap'), 'anything can be typed in');
  const always = { [`a/${id}`]: { s: 'White rice', n: 'Shredded cabbage' } };
  ok(names({ ...one, ...always }).includes('Whole cabbage'), 'a choice for every dinner');
  ok(names(withA({ [id]: 'Quinoa' }, always)).includes('Quinoa'), "tonight's choice beats the usual one");
  ok(names({ ...asIs, ...always }).includes('White rice'), 'as written ignores the usual one');
  const lemon = L.shoppingList({ data: { ...data, recipes: [{ k: 'z', n: 'z', t: 'Main', p: 'Chicken', s: 1, m: [], i: [{ n: 'Lemon juice', s: 'Lemons', g: 'Fruit & veg', a: 2, u: 'tbsp' }] }] }, docs: { 'p/level': 0, [`d/${date}`]: { i: [{ k: 'z' }] } }, checker, dates: [date] });
  eq(lemon[0].items[0].amount, '2', 'four tablespoons of juice is two lemons');
  const x2 = rice.i.find((i) => i.s === 'White rice');
  const alts = L.alternatives(data, one, 3, x2);
  ok(alts.length >= 4 && !alts[0].off && alts.at(-1).off, 'alternatives that fit come first');
  let without = 0;
  for (const m of mains) for (const i of m.i) if (i.g !== 'Cupboard basics') { const a = L.alternatives(data, {}, 3, i); if (!a.length) without++; ok(!a.some((b) => b.n === i.s), 'never suggests the same thing'); }
  ok(without <= 12, `nearly every ingredient has an alternative (${without} without)`);
  ok(by.size === data.recipes.length, 'recipe keys are unique');
  console.log(`planner: ${passed} checks passed`);
}
