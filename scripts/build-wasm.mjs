// Compiles the C++ engine (cpp/) to WebAssembly with Emscripten:
//   public/engine/autopilot_engine.mjs + autopilot_engine.wasm
// webpack copies public/ into dist/, so the files ship in the plugin zip.
//
// Needs Emscripten's em++ on PATH (see README, "C++ engine"). The generated files are committed, so
// `npm run build` works without Emscripten; run this after changing anything in cpp/.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = join(ROOT, 'public', 'engine');
mkdirSync(OUT_DIR, { recursive: true });

const sources = readdirSync(join(ROOT, 'cpp', 'src'))
  .filter((f) => f.endsWith('.cpp'))
  .map((f) => join('cpp', 'src', f));

const args = [
  '-std=c++17',
  '-O3',
  '-Wall',
  '-Icpp/include',
  ...sources,
  'cpp/bindings/embind.cpp',
  '-lembind',
  '-sMODULARIZE=1',
  '-sEXPORT_ES6=1',
  '-sEXPORT_NAME=createAutopilotEngine',
  '-sENVIRONMENT=web,node',
  '-sALLOW_MEMORY_GROWTH=1',
  '-sFILESYSTEM=0',
  '-o',
  join('public', 'engine', 'autopilot_engine.mjs'),
];

const emxx = 'em++'; // em++.exe or em++.bat on Windows, found through PATH
console.log(`${emxx} ${args.join(' ')}`);
// Through a shell so Windows finds em++.exe or em++.bat; the arguments have no spaces, but quote them anyway.
const command = [emxx, ...args.map((a) => `"${a}"`)].join(' ');
const res = spawnSync(command, { cwd: ROOT, stdio: 'inherit', shell: true });
if (res.error || res.status !== 0) {
  console.error(
    '\nThe WebAssembly build failed. If em++ was not found, install Emscripten and activate it in this terminal (README, "C++ engine").',
  );
  process.exit(res.status ?? 1);
}
console.log('Built public/engine/autopilot_engine.mjs and .wasm');
