import { describe, expect, it } from 'vitest';
import { intervalFor, nextState, recallAt, recallIfOnSchedule, replay, retrievability } from '../memory';
import { DAY, NOW } from './fixtures';

describe('memory model', () => {
  it('recall is 90% when elapsed time equals stability', () => {
    expect(retrievability(10, 10)).toBeCloseTo(0.9, 5);
    expect(intervalFor(10)).toBeCloseTo(10, 5);
    expect(retrievability(0, 3)).toBe(1);
  });

  it('a never-reviewed card counts as 0', () => {
    expect(recallAt(null, NOW)).toBe(0);
  });

  it('first answers set stability by grade, Easy highest', () => {
    const [again, hard, good, easy] = ([1, 2, 3, 4] as const).map((g) => nextState(null, g, NOW).stability);
    expect(again).toBeLessThan(hard);
    expect(hard).toBeLessThan(good);
    expect(good).toBeLessThan(easy);
  });

  it('a successful review on time grows stability; a lapse shrinks it', () => {
    const s0 = nextState(null, 3, NOW - 10 * DAY);
    const good = nextState(s0, 3, NOW);
    const again = nextState(s0, 1, NOW);
    expect(good.stability).toBeGreaterThan(s0.stability);
    expect(again.stability).toBeLessThan(s0.stability);
    expect(again.difficulty).toBeGreaterThan(good.difficulty);
  });

  it('recall decays over time', () => {
    const s = replay([{ date: NOW - 2 * DAY, grade: 3 }]);
    expect(recallAt(s, NOW)).toBeGreaterThan(recallAt(s, NOW + 30 * DAY));
  });

  it('keeping to the schedule ends at or above the target recall', () => {
    const s = replay([{ date: NOW - 1 * DAY, grade: 3 }]);
    const until = NOW + 40 * DAY;
    const onPlan = recallIfOnSchedule(s, NOW, until);
    expect(onPlan).toBeGreaterThanOrEqual(0.9 - 1e-9);
    expect(onPlan).toBeGreaterThan(recallAt(s, until));
    // A new card is learned on the plan too.
    expect(recallIfOnSchedule(null, NOW, until)).toBeGreaterThan(0.85);
  });
});
