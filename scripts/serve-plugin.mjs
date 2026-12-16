// Course Autopilot's local server, on http://localhost:8080. No dependencies; works on Windows,
// macOS and Linux. Listens on this computer only (127.0.0.1 and ::1).
//
//   /                  the built RemNote plugin (dist/), for RemNote's "Develop from localhost"
//   /dashboard/        the study dashboard website (dist-web/)
//   POST /api/sync     the plugin sends a course's stats here after every review session
//   GET  /api/courses  the dashboard reads them (same origin only)
//
//   npm run build   (once, and after every change)
//   npm run serve
//
// Stats are saved in data/store.json (set DATA_DIR to change). Set PORT to use another port.

import { createServer } from 'node:http';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PLUGIN_DIST = join(ROOT, 'dist');
const WEB_DIST = join(ROOT, 'dist-web');
const DATA_DIR = process.env.DATA_DIR ? process.env.DATA_DIR : join(ROOT, 'data');
const STORE = join(DATA_DIR, 'store.json');
const PORT = Number(process.env.PORT ?? 8080);
const MAX_BODY = 25 * 1024 * 1024;
export const SYNC_SCHEMA = 'course-autopilot/sync-v2';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.md': 'text/markdown; charset=utf-8',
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
  // One write at a time; write a temp file then rename, so a crash never leaves half a file.
  writing = writing.then(async () => {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(`${STORE}.tmp`, JSON.stringify(store));
    await rename(`${STORE}.tmp`, STORE);
  });
  return writing;
}

function validateSync(body) {
  if (!body || typeof body !== 'object') return ['Body must be a JSON object'];
  const errors = [];
  if (body.schema !== SYNC_SCHEMA) errors.push(`schema must be "${SYNC_SCHEMA}" (update the plugin and the server together)`);
  if (typeof body.courseId !== 'string' || !body.courseId) errors.push('courseId is required');
  if (typeof body.course !== 'string' || !body.course) errors.push('course is required');
  const s = body.stat;
  if (!s || typeof s !== 'object' || !Array.isArray(s.topics) || !Array.isArray(s.exams) || typeof s.generatedAt !== 'number')
    errors.push('stat must have topics, exams and generatedAt');
  return errors;
}

// ---------- http ----------

/** Open CORS: RemNote loads the plugin into a sandboxed iframe (origin "null") on another origin. */
function openCors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'Content-Type');
  // Chrome's private/local network access preflights.
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Local-Network', 'true');
}

function json(res, code, data) {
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

async function sendFile(res, root, rel, fallbackHtml) {
  const safe = normalize(rel).replace(/^([/\\])+/, '');
  let file = join(root, safe || 'index.html');
  if (!file.startsWith(root + sep) && file !== root) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
  } catch {
    // A page route (no extension) inside the website falls back to its index.html.
    if (fallbackHtml && !extname(safe)) file = join(root, 'index.html');
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(existsSync(root) ? 'Not found' : 'Not built yet. Run "npm run build" in the course-autopilot folder.');
  }
}

async function handle(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = decodeURIComponent(url.pathname);
  try {
    if (req.method === 'OPTIONS') {
      openCors(req, res);
      res.writeHead(204);
      return res.end();
    }

    if (path === '/api/sync' && req.method === 'POST') {
      openCors(req, res); // the plugin posts from RemNote's iframe
      let body;
      try {
        body = JSON.parse(await readBody(req));
      } catch (e) {
        return json(res, 400, { ok: false, errors: [`Could not read JSON: ${e.message}`] });
      }
      const errors = validateSync(body);
      if (errors.length) return json(res, 400, { ok: false, errors });
      const now = Date.now();
      store.courses[body.courseId] = { id: body.courseId, name: body.course, lastSyncAt: now, stat: body.stat, notes: body.notes ?? {} };
      await save();
      return json(res, 200, { ok: true, courseId: body.courseId, syncedAt: now });
    }

    // Reading stats: same origin only (no CORS headers), so other websites can't read them.
    if (path === '/api/courses' && req.method === 'GET') {
      const list = Object.values(store.courses)
        .map((c) => ({ id: c.id, name: c.name, lastSyncAt: c.lastSyncAt }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return json(res, 200, list);
    }
    const m = path.match(/^\/api\/courses\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const c = store.courses[m[1]];
      return c ? json(res, 200, c) : json(res, 404, { ok: false, errors: ['No such course'] });
    }

    if (path === '/dashboard') {
      res.writeHead(301, { Location: '/dashboard/' });
      return res.end();
    }
    if (path.startsWith('/dashboard/')) return sendFile(res, WEB_DIST, path.slice('/dashboard/'.length), true);

    // Everything else: the plugin's files, which RemNote fetches cross-origin.
    openCors(req, res);
    return sendFile(res, PLUGIN_DIST, path, false);
  } catch (e) {
    console.error(e);
    return json(res, 500, { ok: false, errors: [String(e)] });
  }
}

await load();
const server = createServer(handle);
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is in use. Is "npm run dev" or another copy of this server running?`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Course Autopilot plugin:    http://localhost:${PORT}`);
  console.log(`Course Autopilot dashboard: http://localhost:${PORT}/dashboard/`);
  if (!existsSync(PLUGIN_DIST) || !existsSync(WEB_DIST)) console.log('Not built yet: run "npm run build" first.');
});
// RemNote and browsers may resolve "localhost" to IPv6.
createServer(handle)
  .on('error', () => {})
  .listen(PORT, '::1');
