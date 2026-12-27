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
  const of = (meal) => data.recipes.filter(L.suits[meal]);
  const by = new Map(data.recipes.map((r) => [r.k, r]));
  const fits = (docs, l) => mains.filter((r) => checker(r, docs, l).fit !== 'no').length;

  // Every dinner can be cooked from the app, and its shopping is complete
  const holds = (name, item) => { const m = mains.find((r) => r.n.startsWith(name)); ok(m && m.i.some((x) => x.s === item), `${name} buys ${item}`); };
  ok(mains.every((r) => r.d && r.d.length >= 3 && r.d.length <= 5 && r.d.every((s) => s.length > 10 && s.endsWith('.'))), 'cooking steps for every dinner');
  ok(data.recipes.filter((r) => r.t === 'Breakfast' || r.t === 'Smoothie').every((r) => r.d && r.d.length >= 2 && r.d.length <= 5 && r.d.every((s) => s.length > 10 && s.endsWith('.'))), 'and for every breakfast and smoothie');
  ok(of('l').length >= 100 && of('l').every((r) => r.t === 'Main') && of('b').length >= 100, 'enough breakfasts and lunches');
  holds('Burger Square', 'Brown sandwich thins'); holds('Creamy Cheesy Tuna Pasta', 'Tuna (tinned)'); holds('Spicy Mince Burrito', 'Tortilla wraps'); holds('Chicken Base Pizza', 'Egg whites');
  ok(data.recipes.every((r) => r.i.length && r.i.every((x) => x.s && !/^[(]/.test(x.n))), 'no ingredient starts with a note');

  let n = 7;
  const rand = () => ((n = (n * 16807) % 2147483647) / 2147483647);

  // How strict
  ok(mains.every((r) => checker(r, {}, 0).fit === 'yes' && checker(r, {}, 0).lines.every((l) => !l.do && !l.small)), 'Off changes nothing at all');
  const swaps = [0, 1, 2, 3].map((l) => mains.reduce((s, r) => s + checker(r, {}, l).swaps, 0));
  ok(swaps[0] === 0 && swaps[1] < swaps[2] && swaps[2] < swaps[3], 'each level asks for more swaps than the one before');
  ok(fits({}, 0) === mains.length && fits({}, 3) >= 150, 'plenty to eat on Strict');
  const breakfasts = [0, 1, 2, 3].map((l) => of('b').filter((r) => checker(r, {}, l).fit !== 'no'));
  ok(breakfasts[0].length === of('b').length && breakfasts[3].length >= 15, `breakfasts that fit each level: ${breakfasts.map((b) => b.length).join(', ')}`);
  ok(!breakfasts[2].some((r) => /oats|\bweet|bagel|toast|bran|granola/i.test(r.n)), 'no porridge or toast on Medium and up');
  ok(!breakfasts[3].some((r) => /yoghurt|cheesecake|cottage/i.test(r.n)), 'no yoghurt or cottage cheese dishes on Strict');
  ok(fits({ 'p/rule/dairy': 'avoid' }, 2) < fits({}, 2), 'own rule counts');
  ok(fits({ 'p/rule/dairy': 'avoid' }, 0) === mains.length, 'own rules sleep while Exodus is off');

  // Every stand-in is itself allowed on Strict
  const banned = /mushroom|carrot|butternut|pumpkin|potato|rice(?!\b.*cauli)|cheese|yogh|milk|soy|aminos|sugar|honey|ostrich|bacon|pasta|bread|beans?\b/i;
  const standins = new Set(data.recipes.flatMap((r) => r.i.map((x) => x.w)).filter(Boolean));
  for (const w of standins) ok(!banned.test(w.replace(/cauliflower rice|green beans|unsweetened almond milk/i, '')), `stand-in "${w}" is on the strict list`);
  for (const r of of('b')) for (const x of r.i) ok(!/broth/i.test(x.w || '') || /savoury/i.test(r.n), `${r.n}: no broth for breakfast`);

  // Filling weeks, all three meals
  const year = Array.from({ length: 364 }, (_, i) => L.addDays('2027-01-04', i));
  for (const level of [0, 1, 2, 3]) {
    const docs = { 'p/level': level };
    const t0 = performance.now();
    const picks = L.pickMeals({ data, docs, checker, slots: L.slotsOf(year), rand });
    const took = performance.now() - t0;
    eq(Object.keys(picks).length, 364 * 3, `level ${level}: a whole year is filled`);
    ok(took < 9000, `level ${level}: quickly (${Math.round(took)} ms)`);
    ok(Object.entries(picks).every(([at, r]) => L.suits[L.mealOf(at)](r) && checker(r, docs, level).fit !== 'no'), `level ${level}: only recipes that suit the meal and fit`);
    const close = { b: 0, l: 0, d: 0 };
    let red = 0, oily = 0, twice = 0;
    year.forEach((d, i) => {
      if (picks[`l/${d}`].k === picks[`d/${d}`].k) twice++;
      for (const m of 'bld') {
        for (let j = 1; j < { b: 6, l: 6, d: 14 }[m] && i + j < 364; j++) if (picks[`${m}/${year[i + j]}`].k === picks[`${m}/${d}`].k) close[m]++;
      }
    });
    for (let w = 0; w < 52; w++) {
      const wk = L.slotsOf(year.slice(w * 7, w * 7 + 7)).map((at) => picks[at]);
      red = Math.max(red, wk.filter((r) => ['Beef', 'Ostrich', 'Lamb', 'Pork'].includes(r.p)).length);
      oily = Math.max(oily, wk.filter((r) => r.f).length);
    }
    eq(close, { b: 0, l: 0, d: 0 }, `level ${level}: no repeats within two weeks for dinners, or six days for the rest`);
    eq(twice, 0, `level ${level}: never the same lunch and dinner on one day`);
    ok(level < 3 || (red <= 3 && oily <= 1), `Strict: red meat ${red} and salmon or trout ${oily} a week at most`);
    const kinds = [...'bld'].map((m) => new Set(year.map((d) => picks[`${m}/${d}`].k)).size);
    console.log(`  level ${level}: ${kinds.join(' / ')} different breakfasts / lunches / dinners in a year, ${Math.round(took)} ms`);
  }

  // Nights off, one looser week, hidden dinners
  const docs = { 'p/level': 3, 'p/night/4': 'free', 'p/night/6': 'off', 'w/2027-01-11': { l: 0 } };
  eq(['d/2027-01-07', 'd/2027-01-08', 'b/2027-01-08', 'd/2027-01-12'].map((d) => L.levelFor(docs, d)), [3, 0, 3, 0], 'free Fridays and a week off');
  ok(!L.isEmpty(docs, 'd/2027-01-10') && L.isEmpty(docs, 'd/2027-01-09') && L.isEmpty(docs, 'b/2027-01-10'), 'no dinner on Sundays, but still breakfast');
  const hide = Object.fromEntries(mains.slice(20).map((r) => [`m/${r.k}`, -1]));
  const few = L.pickMeals({ data, docs: { 'p/level': 0, ...hide }, checker, slots: L.slotsOf(L.weekOf('2027-01-04'), 'd'), rand });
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
  // How many people: a meal goes before its week, and a week before what's usual
  const who = { ...base, 'p/people': 3, 'h/2027-01-04': 4, 'd/2027-01-05': { ...night, n: 6 }, 'd/2027-01-12': night };
  eq(['d/2027-01-04', 'd/2027-01-05', 'b/2027-01-10', 'd/2027-01-12'].map((s) => L.peopleFor(who, s)), [4, 6, 4, 3], 'meal, then week, then usual');
  eq([L.peopleFor({}, 'd/2027-01-04'), L.weekPeople(who, '2027-01-04'), L.weekPeople(who, '2027-01-11')], [2, 4, 3], 'two when nothing is set');
  eq(find(list(who), 'Chicken breast').amount, L.amount(x.a * 10, 'g'), 'four people, then six');
  // A whole week of everything: three times the people is three times the shopping, and nothing else changes
  for (const level of [0, 2]) {
    const wk1 = L.weekOf('2027-03-01'), full = L.suggest({ data, docs: { 'p/level': level }, checker, slots: L.slotsOf(wk1), level, weeks: { '2027-03-01': 'bld' }, rand });
    const forN = (n) => list({ 'p/level': level, ...full, 'h/2027-03-01': n }, wk1).flatMap((a) => a.items), two = forN(2), six = forN(6), alone = forN(1);
    eq(six.map((i) => i.id), two.map((i) => i.id), 'the same things to buy');
    const whole = (u) => u === 'fruit' || !u.split('|')[0]; // rounded up to whole or half ones
    ok(two.length > 30 && two.every((i, at) => Object.entries(i.need).every(([u, n]) => { const m = six[at].need[u]; return whole(u) ? m <= n * 3 && m >= n : Math.abs(m - n * 3) < 0.02; })), 'three times as much');
    ok(two.every((i) => L.enough(i.need, i.need) && L.enough(i.need, 1) && !L.enough(i.need, undefined)), 'ticked off is enough');
    ok(two.every((i, at) => Object.entries(six[at].need).every(([u, m]) => m <= i.need[u] * 1.01) === L.enough(six[at].need, i.need)) && two.filter((i, at) => !L.enough(six[at].need, i.need)).length > 20, 'not enough any more for six');
    ok(alone.every((i, at) => L.enough(i.need, two[at].need)), 'still enough for one');
    ok(two.every((i) => L.needText(i.need) === i.amount && !/NaN|undefined/.test(i.amount)), 'amounts read well');
  }
  const egg = of('b').find((m) => m.s === 1 && m.i.some((i) => i.s === 'Eggs' && i.a === 2));
  const all3 = { 'p/level': 0, 'b/2027-01-04': { i: [{ k: egg.k }] }, 'l/2027-01-04': night, 'd/2027-01-04': night };
  eq([find(list(all3), 'Eggs').amount, find(list(all3), 'Chicken breast').amount], ['4', L.amount(x.a * 4, 'g')], 'breakfast, lunch and dinner are all on the list');
  const whites = of('b').filter((m) => m.i.some((i) => i.s === 'Egg whites' && i.a && !i.u))[0];
  ok(whites && /^\d+ g$/.test(find(list({ 'p/level': 0, 'b/2027-01-04': { i: [{ k: whites.k }] } }), 'Egg whites').amount), 'egg whites always in grams');
  const rice = mains.find((m) => m.i.some((i) => i.s === 'White rice') && checker(m, {}, 2).fit !== 'no');
  const one = { 'p/level': 2, 'd/2027-01-04': { i: [{ k: rice.k }] } };
  ok(find(list(one), 'Cauliflower rice') && !find(list(one), 'White rice'), 'the list buys the stand-in');
  const asIs = { 'p/level': 2, 'd/2027-01-04': { i: [{ k: rice.k, w: 1 }] } };
  ok(find(list(asIs), 'White rice'), 'unless you cook it as written');

  // One-tap suggestions, with and without the plan
  const mon = '2027-02-01', wk = L.weekOf(mon);
  const apply = (d, c) => { const o = { ...d }; for (const [k, v] of Object.entries(c)) if (v == null) delete o[k]; else o[k] = v; return o; };
  const dinners = (d, days = wk) => days.map((x) => d[`d/${x}`]?.i[0].k);
  const go = (d, slots, level, more = {}) => apply(d, L.suggest({ data, docs: d, checker, slots, level, weeks: L.MEALS.reduce((o, m) => (slots.some((s) => L.mealOf(s) === m.k) ? { [mon]: (o[mon] || '') + m.k } : o), {}), rand, ...more }));
  const nights = L.slotsOf(wk, 'd');
  let st = go({ 'p/level': 3 }, nights, 3);
  ok(dinners(st).every((k) => k && checker(by.get(k), st, 3).fit !== 'no') && !st[`w/${mon}`], 'a week with the plan');
  const beforeOut = dinners(st);
  st = go(st, nights, 0, { not: beforeOut });
  ok(L.weekLevel(st, mon, 'd') === 0 && L.weekLevel(st, '2027-02-08', 'd') === 3, 'without the plan, for that week only');
  ok(!dinners(st).some((k) => beforeOut.includes(k)), 'the next idea is a different week');
  const mine = { i: [{ k: mains[0].k }] };
  st = { ...st, [`d/${wk[2]}`]: mine, [`d/${wk[4]}`]: { s: 'out' }, 'p/night/6': 'off' };
  delete st[`d/${wk[6]}`];
  eq(nights.filter((s) => L.canSuggest(st, s)), [0, 1, 3, 5].map((i) => nights[i]), 'own dinners, eating out and nights off are left alone');
  st = go(st, nights.filter((s) => L.canSuggest(st, s)), 3);
  ok(!st[`w/${mon}`] && st[`d/${wk[2]}`] === mine, 'back with the plan');
  const tiny = { 'p/level': 0, ...Object.fromEntries(mains.slice(8).map((r) => [`m/${r.k}`, -1])) };
  const some = L.suggest({ data, docs: tiny, checker, slots: nights, level: 0, not: mains.slice(0, 6).map((r) => r.k), rand });
  eq(Object.keys(some).filter((k) => k.startsWith('d/')).length, 7, 'few recipes left: earlier ideas come back rather than an open night');

  // Only the chosen meals, each as strict as asked
  const kinds = (d) => [...'bld'].map((m) => wk.filter((x) => d[`${m}/${x}`]).length);
  let my = go({ 'p/level': 3 }, nights, 3);
  const kept = dinners(my);
  my = go(my, L.slotsOf(wk, 'b'), 0);
  eq(kinds(my), [7, 0, 7], 'breakfasts only fills breakfasts');
  eq(dinners(my), kept, 'the dinners stay');
  eq([...'bld'].map((m) => L.weekLevel(my, mon, m)), [0, 3, 3], 'breakfasts without Exodus, dinners still with it');
  my = go(my, L.slotsOf(wk, 'bl'), 3);
  eq([kinds(my), [...'bld'].map((m) => L.weekLevel(my, mon, m))], [[7, 7, 7], [3, 3, 3]], 'and back again, with lunches');
  my = go(my, L.slotsOf(wk), 0);
  eq([...'bld'].map((m) => L.weekLevel(my, mon, m)), [0, 0, 0], 'everything without Exodus');
  eq(L.autoMeals({}), 'd', 'dinners until something else is ticked');
  const old = { 'p/level': 2, [`w/${mon}`]: { l: 1 }, [`d/${wk[0]}`]: mine };
  ok(L.levelFor(old, `d/${wk[0]}`) === 1 && list(old, wk).length > 0, 'what was saved before breakfasts and lunches still works');
  const later = Array.from({ length: 28 }, (_, i) => L.addDays(mon, i));
  eq(L.freeWeeks({ ...st, 'w/2027-02-15': { l: 1 } }, L.slotsOf(later, 'bd')), { [mon]: 'b', '2027-02-08': 'bd', '2027-02-22': 'bd' }, 'planning ahead leaves started meals as they are');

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
  for (const m of [...mains, ...of('b')]) for (const i of m.i) if (i.g !== 'Cupboard basics') { const a = L.alternatives(data, {}, 3, i); if (!a.length) without++; ok(!a.some((b) => b.n === i.s), 'never suggests the same thing'); }
  ok(without <= 20, `nearly every ingredient has an alternative (${without} without)`);
  ok(by.size === data.recipes.length, 'recipe keys are unique');
  console.log(`planner: ${passed} checks passed`);
}
