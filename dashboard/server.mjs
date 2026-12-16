// Course Autopilot dashboard: local server.
// - POST /api/sync           the RemNote plugin sends a course snapshot (also used by manual import)
// - GET  /api/courses        list of synced courses
// - GET  /api/courses/:id    latest snapshot for one course
// - everything else          the built website (dist/)
// Data is kept in data/store.json on this computer. The server only listens on 127.0.0.1.

import { createServer } from 'node:http';
import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');
const DATA_DIR = join(ROOT, 'data');
const STORE = join(DATA_DIR, 'store.json');
const PORT = Number(process.env.PORT ?? 4000);
// The built RemNote plugin (../dist) is served too, because RemNote only loads development plugins
// from an http://localhost address. 8080 is the address RemNote suggests. Set PLUGIN_PORT=0 to skip.
const PLUGIN_DIST = join(ROOT, '..', 'dist');
const PLUGIN_PORT = Number(process.env.PLUGIN_PORT ?? 8080);
const HOST = process.env.HOST ?? '127.0.0.1';
const MAX_BODY = 25 * 1024 * 1024;
export const SYNC_SCHEMA = 'course-autopilot/sync-v1';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

// ---------- storage ----------

let store = { courses: {} };
let writing = Promise.resolve();

async function load() {
  try {
    store = JSON.parse(await readFile(STORE, 'utf8'));
    if (!store.courses) store = { courses: {} };
  } catch {
    store = { courses: {} };
  }
}

function save() {
  // Serialize writes; write to a temp file then rename so a crash never leaves half a file.
  writing = writing.then(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    const tmp = `${STORE}.tmp`;
    await writeFile(tmp, JSON.stringify(store));
    await rename(tmp, STORE);
  });
  return writing;
}

// ---------- validation ----------

function validateSync(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['Body must be a JSON object'];
  if (body.schema !== SYNC_SCHEMA) errors.push(`schema must be "${SYNC_SCHEMA}"`);
  if (typeof body.courseId !== 'string' || !body.courseId) errors.push('courseId is required');
  if (typeof body.course !== 'string' || !body.course) errors.push('course is required');
  const s = body.stat;
  if (!s || typeof s !== 'object') errors.push('stat is required');
  else {
    if (!Array.isArray(s.topics)) errors.push('stat.topics must be a list');
    if (!Array.isArray(s.exams)) errors.push('stat.exams must be a list');
    if (typeof s.generatedAt !== 'number') errors.push('stat.generatedAt must be a timestamp');
  }
  return errors;
}

// ---------- http helpers ----------

function cors(res) {
  // The plugin runs inside RemNote, on another origin. Local only, so any origin may post.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  // Chrome's Private/Local Network Access preflight: allow a public page to reach this local server.
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Local-Network', 'true');
}

function json(res, code, data) {
  cors(res);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveStatic(req, res, pathname) {
  if (!existsSync(DIST)) {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('The website is not built yet. Run: npm run build');
    return;
  }
  const safe = normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(DIST, safe);
  if (!file.startsWith(DIST)) file = join(DIST, 'index.html');
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  } catch {
    // Single-page app fallback for page routes only; a missing file (say, a RemNote plugin pointed
    // here by mistake asking for /manifest.json) gets a plain 404.
    if (extname(safe)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found. This is the Course Autopilot dashboard, not the plugin.');
      return;
    }
    file = join(DIST, 'index.html');
  }
  try {
    const data = await readFile(file);
    const ext = extname(file);
    res.writeHead(200, {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}

// ---------- routes ----------

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  const path = url.pathname;

  try {
    if (req.method === 'OPTIONS') {
      cors(res);
      res.writeHead(204);
      res.end();
      return;
    }

    if (path === '/api/health') return json(res, 200, { ok: true, schema: SYNC_SCHEMA });

    if (path === '/api/sync' && req.method === 'POST') {
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch (e) {
        return json(res, 400, { ok: false, errors: [`Could not read JSON: ${e.message}`] });
      }
      const errors = validateSync(body);
      if (errors.length) return json(res, 400, { ok: false, errors });

      const prev = store.courses[body.courseId];
      const now = Date.now();
      const syncs = [...(prev?.syncs ?? []), { at: now, source: body.source ?? 'plugin' }].slice(-500);
      store.courses[body.courseId] = {
        id: body.courseId,
        name: body.course,
        lastSyncAt: now,
        pluginVersion: body.pluginVersion ?? null,
        stat: body.stat,
        syncs,
      };
      await save();
      return json(res, 200, { ok: true, courseId: body.courseId, syncedAt: now });
    }

    if (path === '/api/courses' && req.method === 'GET') {
      const list = Object.values(store.courses)
        .map((c) => ({ id: c.id, name: c.name, lastSyncAt: c.lastSyncAt }))
        .sort((a, b) => b.lastSyncAt - a.lastSyncAt);
      return json(res, 200, list);
    }

    const m = path.match(/^\/api\/courses\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const c = store.courses[decodeURIComponent(m[1])];
      return c ? json(res, 200, c) : json(res, 404, { ok: false, errors: ['No such course'] });
    }
    if (m && req.method === 'DELETE') {
      const id = decodeURIComponent(m[1]);
      if (!store.courses[id]) return json(res, 404, { ok: false, errors: ['No such course'] });
      delete store.courses[id];
      await save();
      return json(res, 200, { ok: true });
    }

    if (path.startsWith('/api/')) return json(res, 404, { ok: false, errors: ['Unknown endpoint'] });
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end();
      return;
    }
    await serveStatic(req, res, path);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) json(res, 500, { ok: false, errors: [String(e.message ?? e)] });
  }
});

// ---------- the plugin's files, for RemNote ----------

const pluginServer = createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Local-Network', 'true');
  res.setHeader('Cache-Control', 'no-cache');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  const safe = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, '');
  let file = join(PLUGIN_DIST, safe === '/' ? 'index.html' : safe);
  if (!file.startsWith(PLUGIN_DIST)) file = join(PLUGIN_DIST, 'index.html');
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(existsSync(PLUGIN_DIST) ? 'Not found' : 'The plugin is not built yet. Run npm run build in course-autopilot/.');
  }
});

await load();
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is busy. Is the dashboard already running? Open http://localhost:${PORT}`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log(`Course Autopilot dashboard: http://localhost:${PORT}`);
  console.log(`Data file: ${STORE}`);
});
// "localhost" can resolve to ::1 first; answer there too so either address works.
if (HOST === '127.0.0.1') {
  const v6 = createServer((req, res) => server.emit('request', req, res));
  v6.on('error', () => {}); // no IPv6 on this machine: 127.0.0.1 is enough
  v6.listen(PORT, '::1');
}

if (PLUGIN_PORT) {
  for (const host of ['127.0.0.1', '::1']) {
    const srv = host === '127.0.0.1' ? pluginServer : createServer((req, res) => pluginServer.emit('request', req, res));
    srv.on('error', (e) => {
      // Busy usually means `npm run dev` is serving the plugin itself; that's fine.
      if (host === '127.0.0.1') console.warn(`Plugin not served on :${PLUGIN_PORT} (${e.code}). RemNote can use npm run dev instead.`);
    });
    srv.listen(PLUGIN_PORT, host, () => host === '127.0.0.1' && console.log(`RemNote plugin: http://localhost:${PLUGIN_PORT}`));
  }
}
