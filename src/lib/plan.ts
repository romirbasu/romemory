import type { TopicStat } from './analysis';
import { engine, NEW_PER_DAY_NO_DATE, SECONDS_PER_CARD } from './engine';

/**
 * Today's plan for one exam: the reviews RemNote has due today, plus enough new cards that every card
 * has been seen once before the exam. Weakest topics first. The arithmetic runs in the engine
 * (C++ via WebAssembly, or the TypeScript fallback); this wraps it for the UI.
 */

export { NEW_PER_DAY_NO_DATE, SECONDS_PER_CARD };

export type PlanTopic = { remId: string; title: string; due: number; fresh: number };

export type TodayPlan = {
  /** Reviews due by the end of today. */
  due: number;
  /** New cards to learn today. */
  fresh: number;
  total: number;
  minutes: number;
  /** New cards still unseen after today. */
  newLeft: number;
  topics: PlanTopic[];
};

const endOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

export function todayPlan(topics: TopicStat[], daysLeft: number | null, now: number): TodayPlan {
  // The engine keeps the given order for ties, so pass topics in title order.
  const byTitle = [...topics].sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
  const p = engine().planToday(
    byTitle.map((t) => ({ strength: t.strength, cards: t.cards.map((c) => ({ isNew: c.status === 'new', nextDue: c.nextDue })) })),
    daysLeft,
    endOfDay(now),
  );
  return {
    due: p.due,
    fresh: p.fresh,
    total: p.total,
    minutes: p.minutes,
    newLeft: p.newLeft,
    topics: p.topics.map((t) => ({ remId: byTitle[t.index].remId, title: byTitle[t.index].title, due: t.due, fresh: t.fresh })),
  };
}
