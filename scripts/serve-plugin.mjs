// Serves the built plugin (dist/) on http://localhost:8080, the address RemNote's
// "Develop from localhost" loads. No dependencies; works on Windows, macOS and Linux.
// Only needed until the plugin is installed from RemNote's plugin store.
//
//   npm run build   (once, and after every change)
//   npm run serve
//
// Set PORT to use another port. Listens on this computer only (127.0.0.1 and ::1).

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DIST = join(ROOT, 'dist');
const PORT = Number(process.env.PORT ?? 8080);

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

async function handle(req, res) {
  // RemNote loads the plugin from https://www.remnote.com (or its desktop app) into a sandboxed iframe,
  // so the files need open CORS, and Chrome's private/local-network preflights need an answer.
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Local-Network', 'true');
  res.setHeader('Cache-Control', 'no-cache');
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  const safe = normalize(pathname).replace(/^([/\\])+/, '');
  const file = join(DIST, safe || 'index.html');
  if (!file.startsWith(DIST + sep) && file !== DIST) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  try {
    const s = await stat(file);
    const path = s.isDirectory() ? join(file, 'index.html') : file;
    res.setHeader('Content-Type', TYPES[extname(path)] ?? 'application/octet-stream');
    res.end(await readFile(path));
  } catch {
    res.statusCode = 404;
    res.end(existsSync(DIST) ? 'Not found' : 'The plugin is not built yet. Run "npm run build" in the course-autopilot folder.');
  }
}

const server = createServer(handle);
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is in use. Is "npm run dev" or another copy of this server running?`);
  else console.error(e);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Course Autopilot plugin: http://localhost:${PORT}`);
  if (!existsSync(DIST)) console.log('dist/ is missing: run "npm run build" first.');
});
// RemNote may resolve "localhost" to IPv6.
createServer(handle)
  .on('error', () => {})
  .listen(PORT, '::1');
