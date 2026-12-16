import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeCard, analyzeCourse, analyzeTopic, type CardSnapshot } from '../analysis';
import { recallAt, recallIfOnSchedule, replay, type Grade } from '../memory';
import { todayPlan } from '../plan';

/**
 * Golden values for the C++ engine (cpp/). The TypeScript code computes expected results for a fixed
 * set of pseudo-random cards and writes them to cpp/tests/golden.txt; the C++ tests read the file and
 * must match to 1e-9. `UPDATE_GOLDEN=1 npx vitest run golden` rewrites the file.
 *
 * Format: one case per line, space-separated numbers, -1 meaning "none" where noted.
 *   C now examMs timesWrongInRow n (date score)*n | status reviews lapses last recall stability problem ifStop onPlan
 *   P daysLeft endOfToday nTopics (strength nCards (isNew nextDue)*)* | due fresh total minutes newLeft nOut (index due fresh)*
 *   S nTopics (nCards (timesWrongInRow n (date score)*n)*)* nTimes t* | value*
 */

const DAY = 864e5;
const NOW = new Date('2027-03-03T12:00:00').getTime();
const SCORES = [0, 0.5, 1, 1.5, 0.01, 3];
const STATUS = { new: 0, weak: 1, shaky: 2, solid: 3 } as const;
const ANSWER = { again: 0, hard: 1, good: 2, easy: 3 } as const;
const GRADE = { again: 1, hard: 2, good: 3, easy: 4 } as const;

// Small deterministic PRNG (mulberry32) so the cases never change unless this file does.
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const num = (x: number) => (Number.isInteger(x) ? String(x) : x.toPrecision(17));

function randomCard(r: () => number, i: number): CardSnapshot {
  const n = Math.floor(r() * 9);
  const history = Array.from({ length: n }, () => ({
    date: Math.round(NOW - r() * 60 * DAY + (r() < 0.1 ? 3 * DAY : 0)), // a few answers after "now"
    score: SCORES[Math.floor(r() * (r() < 0.85 ? 4 : SCORES.length))],
  }));
  return {
    cardId: `c${i}`,
    remId: `r${i}`,
    front: '',
    reverse: false,
    history,
    timesWrongInRow: r() < 0.2 ? Math.floor(r() * 5) : 0,
    nextDue: r() < 0.8 ? Math.round(NOW + (r() - 0.5) * 10 * DAY) : null,
  };
}

const cardFields = (c: CardSnapshot) => [c.timesWrongInRow, c.history.length, ...c.history.flatMap((h) => [h.date, h.score])];

function generate(): string {
  const r = rng(42);
  const lines: string[] = [];

  for (let i = 0; i < 300; i++) {
    const c = randomCard(r, i);
    const examMs = Math.round(NOW + r() * 40 * DAY);
    const s = analyzeCard(c, NOW);
    const memory = replay(s.answers.map((a) => ({ date: a.date, grade: GRADE[a.answer] as Grade })));
    const out = [
      STATUS[s.status],
      s.reviews,
      s.lapses,
      s.last === null ? -1 : ANSWER[s.last],
      s.recall,
      s.stability ?? -1,
      s.problem ? 1 : 0,
      recallAt(memory, examMs),
      recallIfOnSchedule(memory, NOW, examMs),
    ];
    lines.push(['C', NOW, examMs, ...cardFields(c), '|', ...out].map((x) => (typeof x === 'number' ? num(x) : x)).join(' '));
  }

  for (let i = 0; i < 60; i++) {
    const topics = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, t) =>
      analyzeTopic({ remId: `t${t}`, title: `T${t}`, folder: 'F', cards: Array.from({ length: Math.floor(r() * 7) }, (_, k) => randomCard(r, k)) }, NOW),
    );
    const daysLeft = r() < 0.2 ? null : Math.floor(r() * 20);
    const end = new Date(NOW).setHours(23, 59, 59, 999);
    // C++ expects title order; these titles are already in order.
    const p = todayPlan(topics, daysLeft, NOW);
    const inFields = topics.flatMap((t) => [t.strength ?? -1, t.cards.length, ...t.cards.flatMap((c) => [c.status === 'new' ? 1 : 0, c.nextDue ?? -1])]);
    const outFields = [p.due, p.fresh, p.total, p.minutes, p.newLeft, p.topics.length, ...p.topics.flatMap((pt) => [Number(pt.remId.slice(1)), pt.due, pt.fresh])];
    lines.push(['P', daysLeft ?? -1, end, topics.length, ...inFields, '|', ...outFields].map((x) => (typeof x === 'number' ? num(x) : x)).join(' '));
  }

  for (let i = 0; i < 40; i++) {
    const snaps = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, t) => ({
      remId: `t${t}`,
      title: `T${t}`,
      folder: 'F',
      cards: Array.from({ length: Math.floor(r() * 5) }, (_, k) => randomCard(r, k)),
    }));
    const times = Array.from({ length: 1 + Math.floor(r() * 6) }, () => Math.round(NOW - r() * 30 * DAY));
    const values = times.map((t) => analyzeCourse('C', snaps, {}, t, { projections: false }).exams[0]?.readiness ?? -1);
    const inFields = snaps.flatMap((s) => [s.cards.length, ...s.cards.flatMap(cardFields)]);
    lines.push(['S', snaps.length, ...inFields, times.length, ...times, '|', ...values].map((x) => (typeof x === 'number' ? num(x) : x)).join(' '));
  }
  return lines.join('\n') + '\n';
}

describe('golden values for the C++ engine', () => {
  it('cpp/tests/golden.txt matches the TypeScript engine', () => {
    const path = join(__dirname, '../../../cpp/tests/golden.txt');
    const text = generate();
    if (process.env.UPDATE_GOLDEN) writeFileSync(path, text);
    expect(readFileSync(path, 'utf8').replace(/\r\n/g, '\n')).toBe(text);
  });
});
