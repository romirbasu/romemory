/**
 * Memory model: how likely the student is to remember a card at a given moment.
 *
 * An FSRS-5 style estimate (the open-source scheduler behind Anki's FSRS, default weights), replayed
 * from each card's RemNote answer history. RemNote schedules cards with its own algorithm; this
 * model is only used to estimate recall now and on exam day. Pure functions, no SDK calls.
 *
 * Grades: 1 Again, 2 Hard, 3 Good, 4 Easy.
 * Recall after t days with stability S: R = (1 + FACTOR·t/S)^DECAY, so R = 90% when t = S.
 */

export type Grade = 1 | 2 | 3 | 4;
export type MemoryState = { stability: number; difficulty: number; lastReview: number };

/** FSRS-5 default weights. */
export const W = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698,
  0.2315, 2.9898, 0.51655, 0.6621,
];
const DECAY = -0.5;
const FACTOR = 19 / 81;
const DAY = 24 * 60 * 60 * 1000;
const MIN_S = 0.01;
const MAX_S = 36500;

const clampD = (d: number) => Math.min(10, Math.max(1, d));
const clampS = (s: number) => Math.min(MAX_S, Math.max(MIN_S, s));
const initDifficulty = (g: Grade) => clampD(W[4] - Math.exp(W[5] * (g - 1)) + 1);

/** Chance of recalling a card `elapsedDays` after its last review. */
export const retrievability = (elapsedDays: number, stability: number) => Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / stability, DECAY);

/** Days until recall falls to `target` (90% by default, which is exactly the stability). */
export const intervalFor = (stability: number, target = 0.9) => (stability / FACTOR) * (Math.pow(target, 1 / DECAY) - 1);

/** The memory state after answering `g` at time `at` (ms). */
export function nextState(state: MemoryState | null, g: Grade, at: number): MemoryState {
  if (!state) return { stability: clampS(W[g - 1]), difficulty: initDifficulty(g), lastReview: at };

  const elapsed = (at - state.lastReview) / DAY;
  const { stability: S, difficulty: D } = state;

  // Difficulty: moves with the grade, damped near 10, pulled back toward the "Easy" default.
  const dPrime = D - W[6] * (g - 3) * ((10 - D) / 9);
  const difficulty = clampD(W[7] * initDifficulty(4) + (1 - W[7]) * dPrime);

  let stability: number;
  if (elapsed < 1) {
    // Same-day review (FSRS-5 short-term formula).
    stability = S * Math.exp(W[17] * (g - 3 + W[18]));
  } else {
    const R = retrievability(elapsed, S);
    if (g === 1) {
      const forgot = W[11] * Math.pow(D, -W[12]) * (Math.pow(S + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R));
      stability = Math.min(forgot, S);
    } else {
      const hard = g === 2 ? W[15] : 1;
      const easy = g === 4 ? W[16] : 1;
      stability = S * (1 + Math.exp(W[8]) * (11 - D) * Math.pow(S, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1) * hard * easy);
    }
  }
  return { stability: clampS(stability), difficulty, lastReview: at };
}

/** Replay a card's answers (oldest first). Null if it has never been answered. */
export function replay(answers: { date: number; grade: Grade }[]): MemoryState | null {
  let s: MemoryState | null = null;
  for (const a of [...answers].sort((x, y) => x.date - y.date)) s = nextState(s, a.grade, a.date);
  return s;
}

/** Chance of recall at `at`. A card that was never answered counts as 0. */
export const recallAt = (state: MemoryState | null, at: number) => (state ? retrievability((at - state.lastReview) / DAY, state.stability) : 0);

/**
 * Recall at `until` if the student reviews this card whenever recall drops to `target`, answering Good,
 * starting at `from`. A card never answered is learned at `from`.
 */
export function recallIfOnSchedule(state: MemoryState | null, from: number, until: number, target = 0.9): number {
  if (until <= from) return recallAt(state, until);
  let s = state ?? nextState(null, 3, from);
  for (let i = 0; i < 200; i++) {
    let due = s.lastReview + intervalFor(s.stability, target) * DAY;
    if (due < from) due = from;
    if (due > until) break;
    s = nextState(s, 3, due);
  }
  return recallAt(s, until);
}
