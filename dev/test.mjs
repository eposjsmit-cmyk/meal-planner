// Runs the real supabase/setup.sql in PGlite, then checks the planner's rules.   npm test
import assert from 'node:assert/strict';
import { makeDb, callRpc, setupSql, LOCAL_PASSWORD } from './server.mjs';

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
const db = await makeDb();
const unlock = (p) => callRpc(db, 'meals_unlock', { p_password: p });
const sync = (t, since = 0, items = []) => callRpc(db, 'meals_sync', { p_token: t, p_since: since, p_items: items });

// Password
let r = await unlock('wrong one');
ok(r.error === 'password' && !r.key, 'wrong password gives nothing away');
r = await unlock('');
ok(r.error === 'password', 'empty password refused');
const a = await unlock(LOCAL_PASSWORD);
const b = await unlock(`  ${LOCAL_PASSWORD} `);
ok(/^[0-9a-f]{48}$/.test(a.token) && a.key.length === 44, 'right password signs in');
ok(b.token && b.token !== a.token, 'second phone gets its own token');
for (const t of [null, '', 'x', '0'.repeat(48)]) ok((await sync(t)).error === 'signed-out', 'bad token refused');

// Sharing
r = await sync(a.token);
ok(r.ver === 0 && Object.keys(r.docs).length === 0, 'starts empty');
r = await sync(a.token, 0, [{ k: 'd/2027-01-04', v: { i: [{ k: 'abc' }] } }, { k: 'p/level', v: 2 }]);
ok(r.ver === 1, 'save');
r = await sync(b.token, 0);
ok(r.docs['d/2027-01-04'].i[0].k === 'abc' && r.docs['p/level'] === 2, 'the other phone sees it');
r = await sync(b.token, 1);
ok(Object.keys(r.docs).length === 0, 'nothing new');
await sync(b.token, 1, [{ k: 'd/2027-01-04', v: null }]);
r = await sync(a.token, 1);
ok('d/2027-01-04' in r.docs && r.docs['d/2027-01-04'] === null, 'removal reaches the first phone');
ok(!('d/2027-01-04' in (await sync(a.token, 0)).docs), 'a new phone never hears about it');
await sync(a.token, 0, [{ k: 'p/people', v: 2 }, { k: 'p/people', v: 3 }]);
ok((await sync(a.token)).docs['p/people'] === 3, 'last of two saves wins');
ok((await sync(a.token, 0, [{ k: 'Bad key', v: 1 }])).error === 'bad-item', 'odd key refused');
ok((await sync(a.token, 0, [{ k: 'x/a', v: 'y'.repeat(5000) }])).error === 'bad-item', 'huge value refused');
const many = Array.from({ length: 501 }, (_, i) => ({ k: `t/${i}`, v: 1 }));
ok((await sync(a.token, 0, many)).error === 'too-much', 'too many at once refused');

// Nobody can read the tables with the website's key
for (const t of ['home', 'sessions', 'docs']) {
  await db.exec('set role anon');
  await assert.rejects(db.query(`select * from meals.${t}`), /permission denied/);
  passed++;
  await db.exec('reset role');
}
await db.exec('set role anon');
ok((await sync(a.token)).ver > 0, 'the website key can use the functions');
await db.exec('reset role');

// Too many tries
for (let i = 0; i < 8; i++) r = await unlock('guess');
ok(r.error === 'password', 'eighth wrong try');
r = await unlock(LOCAL_PASSWORD);
ok(r.error === 'wait' && r.minutes > 0 && r.minutes <= 10, 'then everyone waits');
ok((await sync(a.token)).ver > 0, 'phones already signed in carry on');
await db.query("update meals.home set locked_until = now() - interval '1 second'");
ok((await unlock(LOCAL_PASSWORD)).token, 'and it opens again');

// Running the setup again
await assert.rejects(db.exec(await setupSql('PUT-YOUR-PASSWORD-HERE')), /own password/);
await assert.rejects(db.exec(await setupSql('short')), /too short/);
passed += 2;
await db.exec(await setupSql('another-local-one'));
ok((await sync(a.token)).error === 'signed-out', 'new password signs every phone out');
ok((await unlock(LOCAL_PASSWORD)).error === 'password', 'old password stops working');
ok((await sync((await unlock('another-local-one')).token)).docs['p/level'] === 2, 'plans are kept');

console.log(`database: ${passed} checks passed`);

// Phones only get a new version when sw.js lists exactly the files as they are now
const { state, NAMES } = await import('./stamp.mjs');
const { readFileSync } = await import('node:fs');
const text = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const needed = new Set([...text('index.html').matchAll(/(?:src|href)="([\w./-]+\.(?:js|css|svg))"/g)].map((m) => m[1]));
for (const f of NAMES.filter((n) => n.endsWith('.js'))) for (const m of text(f).matchAll(/(?:from|import\() ?'\.\/([\w./-]+)'/g)) needed.add(m[1]);
assert.deepEqual([...needed].filter((f) => !NAMES.includes(f)), [], 'every file the app needs is kept on the phone');
assert.ok(state().upToDate, 'sw.js is behind: run "npm run stamp"');
console.log(`updates: ${needed.size} files the app needs are all in the version list`);
if (process.argv[2] !== 'db') await import('./logic-test.mjs');
