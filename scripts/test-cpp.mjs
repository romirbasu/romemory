// Compiles the C++ engine natively (no Emscripten needed) and runs its tests, including every case in
// cpp/tests/golden.txt, which the TypeScript engine wrote. Needs a C++17 compiler: g++ or clang++.
//   npm run test:cpp            (set CXX to pick a compiler, e.g. CXX=clang++)

import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const cxx = process.env.CXX || 'g++';
const exe = join('build', process.platform === 'win32' ? 'engine_test.exe' : 'engine_test');
mkdirSync(join(ROOT, 'build'), { recursive: true });

const sources = readdirSync(join(ROOT, 'cpp', 'src')).filter((f) => f.endsWith('.cpp')).map((f) => join('cpp', 'src', f));
const compile = spawnSync(cxx, ['-std=c++17', '-O2', '-Wall', '-Wextra', '-Icpp/include', ...sources, join('cpp', 'tests', 'engine_test.cpp'), '-o', exe], {
  cwd: ROOT,
  stdio: 'inherit',
});
if (compile.error) {
  console.error(`Could not run ${cxx}. Install a C++ compiler (README, "C++ engine").`);
  process.exit(1);
}
if (compile.status !== 0) process.exit(compile.status);

const run = spawnSync(join(ROOT, exe), [join('cpp', 'tests', 'golden.txt')], { cwd: ROOT, stdio: 'inherit' });
process.exit(run.status ?? 1);
