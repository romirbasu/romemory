/**
 * The computation engine: card scoring, the memory model, today's plan, and the readiness replay.
 *
 * Two implementations with the same interface:
 * - **C++** (cpp/), compiled to WebAssembly: public/engine/autopilot_engine.mjs + .wasm. Used when it loads.
 * - **TypeScript** (below, with memory.ts): the fallback, so a failed WebAssembly load never breaks
 *   the plugin. It's also the reference: src/lib/__tests__/golden.test.ts writes its results to
 *   cpp/tests/golden.txt, and the C++ tests must match them.
 */

import { recallAt, recallIfOnSchedule, replay, type Grade } from './memory';

export type CardIn = { history: { date: number; score: number }[]; timesWrongInRow: number };

/** status: 0 new, 1 weak, 2 shaky, 3 solid. last: 0 again, 1 hard, 2 good, 3 easy, -1 never answered. */
export type CardScore = { status: number; reviews: number; lapses: number; last: number; recall: number; stability: number | null; problem: boolean };
export type Projection = { ifStop: number; onPlan: number };
export type PlanTopicIn = { strength: number | null; cards: { isNew: boolean; nextDue: number | null }[] };
export type PlanOut = { due: number; fresh: number; total: number; minutes: number; newLeft: number; topics: { index: number; due: number; fresh: number }[] };

export interface Engine {
  name: 'C++ (WebAssembly)' | 'TypeScript';
  scoreCards(cards: CardIn[], now: number): CardScore[];
  projectCards(cards: CardIn[], now: number, examMs: number): Projection[];
  /** Readiness (mean topic recall, topics with cards only) at each time; null where no topic has cards. */
  readinessSeries(topics: CardIn[][], times: number[]): (number | null)[];
  /** `topics` in title order. `daysLeft` null means no exam date. */
  planToday(topics: PlanTopicIn[], daysLeft: number | null, endOfToday: number): PlanOut;
}

export const PROBLEM_LAPSES = 4;
export const PROBLEM_WRONG_IN_ROW = 3;
export const SECONDS_PER_CARD = 10;
export const NEW_PER_DAY_NO_DATE = 15;

// ---------- TypeScript implementation ----------

const ANSWER_OF_SCORE: Record<number, number> = { 0: 0, 0.5: 1, 1: 2, 1.5: 3 };

/** A card's real answers up to `now`, oldest first, as grades 1..4. */
export function answersUpTo(c: CardIn, now: number): { date: number; grade: Grade }[] {
  return c.history
    .filter((h) => h.score in ANSWER_OF_SCORE && h.date <= now)
    .map((h) => ({ date: h.date, grade: (ANSWER_OF_SCORE[h.score] + 1) as Grade }))
    .sort((a, b) => a.date - b.date);
}

function scoreCardTs(c: CardIn, now: number): CardScore {
  const answers = answersUpTo(c, now);
  const lapses = answers.filter((a) => a.grade === 1).length;
  const last = answers.length ? answers[answers.length - 1].grade : null;
  const againInLast3 = answers.slice(-3).some((a) => a.grade === 1);

  let status: number;
  if (!answers.length) status = 0;
  else if (last === 1 || c.timesWrongInRow > 0) status = 1;
  else if (last === 2) status = 2;
  else if (lapses >= 2 && againInLast3) status = 2; // right now, but missed recently and often
  else status = 3;

  const memory = replay(answers);
  return {
    status,
    reviews: answers.length,
    lapses,
    last: last === null ? -1 : last - 1,
    recall: recallAt(memory, now),
    stability: memory ? memory.stability : null,
    problem: lapses >= PROBLEM_LAPSES || c.timesWrongInRow >= PROBLEM_WRONG_IN_ROW,
  };
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export const typescriptEngine: Engine = {
  name: 'TypeScript',
  scoreCards: (cards, now) => cards.map((c) => scoreCardTs(c, now)),
  projectCards: (cards, now, examMs) =>
    cards.map((c) => {
      const memory = replay(answersUpTo(c, now));
      return { ifStop: recallAt(memory, examMs), onPlan: recallIfOnSchedule(memory, now, examMs) };
    }),
  readinessSeries: (topics, times) =>
    times.map((t) =>
      mean(
        topics
          .filter((cards) => cards.length)
          .map((cards) => mean(cards.map((c) => recallAt(replay(answersUpTo(c, t)), t))) ?? 0),
      ),
    ),
  planToday: (topics, daysLeft, end) => {
    const order = topics.map((_, i) => i).sort((a, b) => (topics[a].strength ?? 0) - (topics[b].strength ?? 0));
    const totalNew = topics.reduce((n, t) => n + t.cards.filter((c) => c.isNew).length, 0);
    // Exam today or tomorrow: everything left. No date: a steady default.
    const quota = daysLeft === null ? Math.min(totalNew, NEW_PER_DAY_NO_DATE) : Math.ceil(totalNew / Math.max(1, daysLeft));
    let quotaLeft = quota;
    let due = 0;
    const out: PlanOut['topics'] = [];
    for (const i of order) {
      const d = topics[i].cards.filter((c) => !c.isNew && c.nextDue !== null && c.nextDue <= end).length;
      const fresh = Math.min(quotaLeft, topics[i].cards.filter((c) => c.isNew).length);
      quotaLeft -= fresh;
      due += d;
      if (d || fresh) out.push({ index: i, due: d, fresh });
    }
    const fresh = quota - quotaLeft;
    return { due, fresh, total: due + fresh, minutes: Math.ceil(((due + fresh) * SECONDS_PER_CARD) / 60), newLeft: totalNew - fresh, topics: out };
  },
};

// ---------- C++ (WebAssembly) implementation ----------

type WasmModule = {
  scoreCards(cards: CardIn[], now: number): CardScore[];
  projectCards(cards: CardIn[], now: number, examMs: number): Projection[];
  readinessSeries(topics: CardIn[][], times: number[]): (number | null)[];
  planToday(topics: PlanTopicIn[], daysLeft: number, endOfToday: number): PlanOut;
};

export function wasmEngine(m: WasmModule): Engine {
  return {
    name: 'C++ (WebAssembly)',
    scoreCards: (cards, now) => m.scoreCards(cards, now),
    projectCards: (cards, now, examMs) => m.projectCards(cards, now, examMs),
    readinessSeries: (topics, times) => m.readinessSeries(topics, times),
    planToday: (topics, daysLeft, end) => m.planToday(topics, daysLeft ?? -1, end),
  };
}

// ---------- which one is active ----------

let active: Engine = typescriptEngine;
let loading: Promise<Engine> | null = null;

export const engine = () => active;

/** Use this engine from now on (tests, or a module loaded elsewhere). */
export const useEngine = (e: Engine) => {
  active = e;
};

/** Where the WebAssembly engine is served: public/engine/, next to the plugin's index.html. */
export const ENGINE_PATH = 'engine/autopilot_engine.mjs';

/**
 * Load the C++ engine once. Resolves to the engine in use: the C++ one, or the TypeScript fallback
 * if the WebAssembly files are missing or fail to load. Never throws.
 */
export function loadEngine(url?: string): Promise<Engine> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const href = url ?? new URL(ENGINE_PATH, document.baseURI).href;
      const mod = await import(/* webpackIgnore: true */ href);
      active = wasmEngine((await mod.default()) as WasmModule);
    } catch (e) {
      console.info('[course-autopilot] C++ engine not loaded, using the TypeScript engine.', e);
    }
    return active;
  })();
  return loading;
}
