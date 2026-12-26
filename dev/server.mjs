// Local stand-in for Supabase: serves the site and runs supabase/setup.sql in PGlite
// (Postgres in WebAssembly), answering /rest/v1/rpc/<fn> the way Supabase does.
//   npm install && npm run dev   ->  http://localhost:8790
// Nothing is kept when it stops. LOCAL_PASSWORD is for testing only, never the real one.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 8790);
export const LOCAL_PASSWORD = 'local-dinners';

export async function setupSql(password = LOCAL_PASSWORD) {
  const keyFile = join(ROOT, '..', 'planner.key');
  const key = existsSync(keyFile) ? (await readFile(keyFile, 'utf8')).trim() : 'A'.repeat(43) + '=';
  const sql = await readFile(join(ROOT, 'supabase', 'setup.sql'), 'utf8');
  return sql.replace('PUT-YOUR-PASSWORD-HERE', password).replace('__DATA_KEY__', key).replace(/^notify pgrst.*$/m, '');
}

export async function makeDb() {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec('create schema if not exists extensions; create role anon nologin; create role authenticated nologin;');
  await db.exec(await setupSql());
  return db;
}

export async function callRpc(db, fn, args) {
  if (!/^meals_[a-z]+$/.test(fn)) throw new Error('unknown function');
  const keys = Object.keys(args);
  const params = keys.map((k) => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]));
  const call = keys.map((k, i) => `${k} => $${i + 1}`).join(', ');
  const { rows } = await db.query(`select public.${fn}(${call}) as r`, params);
  return rows[0].r;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.bin': 'application/octet-stream',
};

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const db = await makeDb();
  createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    try {
      const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url.pathname);
      if (m && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        const out = await callRpc(db, m[1], body ? JSON.parse(body) : {});
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(out));
        return;
      }
      let path = decodeURIComponent(url.pathname);
      if (path.endsWith('/')) path += 'index.html';
      const file = normalize(join(ROOT, path));
      const okFile = file.startsWith(ROOT + sep) && TYPES[extname(file)] && !file.includes('node_modules');
      if (!okFile) throw Object.assign(new Error('nope'), { code: 'ENOENT' });
      const buf = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)], 'cache-control': 'no-store' });
      res.end(buf);
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'EISDIR') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      console.error(err);
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: String(err.message || err) }));
    }
  }).listen(PORT, '127.0.0.1', () => console.log(`Our Dinners on http://localhost:${PORT}`));
}
