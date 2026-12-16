import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { typescriptEngine, wasmEngine, type CardIn, type Engine } from '../engine';

/**
 * The compiled C++ engine (public/engine/, from `npm run build:wasm`) against the TypeScript engine,
 * through the same bindings the plugin uses. Skipped until the WebAssembly files exist.
 * (cpp/tests/engine_test.cpp checks the C++ code itself natively: `npm run test:cpp`.)
 */
const file = join(__dirname, '../../../public/engine/autopilot_engine.mjs');

const DAY = 864e5;
const NOW = new Date('2027-03-03T12:00:00').getTime();
function cards(seed: number, n: number): CardIn[] {
  let x = seed;
  const r = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, () => ({
    timesWrongInRow: r() < 0.2 ? Math.floor(r() * 4) : 0,
    history: Array.from({ length: Math.floor(r() * 8) }, () => ({ date: NOW - r() * 50 * DAY, score: [0, 0.5, 1, 1.5, 0.01][Math.floor(r() * 5)] })),
  }));
}

describe.skipIf(!existsSync(file))('C++ engine (WebAssembly) matches TypeScript', () => {
  let wasm: Engine;
  const load = async () => {
    if (!wasm) wasm = wasmEngine(await (await import(pathToFileURL(file).href)).default());
    return wasm;
  };

  it('scores and projects cards', async () => {
    const e = await load();
    const cs = cards(7, 200);
    const a = e.scoreCards(cs, NOW);
    const b = typescriptEngine.scoreCards(cs, NOW);
    a.forEach((s, i) => {
      expect({ ...s, recall: 0, stability: 0 }).toEqual({ ...b[i], recall: 0, stability: 0 });
      expect(s.recall).toBeCloseTo(b[i].recall, 9);
      expect(s.stability ?? -1).toBeCloseTo(b[i].stability ?? -1, 9);
    });
    const pa = e.projectCards(cs, NOW, NOW + 20 * DAY);
    const pb = typescriptEngine.projectCards(cs, NOW, NOW + 20 * DAY);
    pa.forEach((p, i) => {
      expect(p.ifStop).toBeCloseTo(pb[i].ifStop, 9);
      expect(p.onPlan).toBeCloseTo(pb[i].onPlan, 9);
    });
  });

  it('replays readiness and plans the day', async () => {
    const e = await load();
    const topics = [cards(1, 6), cards(2, 0), cards(3, 9)];
    const times = [NOW - 10 * DAY, NOW - 3 * DAY, NOW];
    const ra = e.readinessSeries(topics, times);
    const rb = typescriptEngine.readinessSeries(topics, times);
    ra.forEach((v, i) => expect(v ?? -1).toBeCloseTo(rb[i] ?? -1, 9));
    expect(e.readinessSeries([[]], [NOW])).toEqual([null]);

    const plan = [
      { strength: 0.4, cards: [{ isNew: true, nextDue: null }, { isNew: false, nextDue: NOW - DAY }] },
      { strength: null, cards: [] },
      { strength: 0.1, cards: [{ isNew: true, nextDue: null }, { isNew: true, nextDue: null }, { isNew: false, nextDue: NOW + 9 * DAY }] },
    ];
    for (const daysLeft of [null, 0, 1, 5]) expect(e.planToday(plan, daysLeft, NOW)).toEqual(typescriptEngine.planToday(plan, daysLeft, NOW));
  });
});
