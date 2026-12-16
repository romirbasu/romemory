import type { TopicStat } from './analysis';

/**
 * Today's plan for one exam: the reviews RemNote has due today, plus enough new cards that every card
 * has been seen once before the exam. Weakest topics first. Pure, no SDK calls.
 */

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

export const SECONDS_PER_CARD = 10;
/** New cards per day when the exam has no date. */
export const NEW_PER_DAY_NO_DATE = 15;

const endOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
};

export function todayPlan(topics: TopicStat[], daysLeft: number | null, now: number): TodayPlan {
  const end = endOfDay(now);
  const ordered = [...topics].sort(
    (a, b) => (a.strength ?? 0) - (b.strength ?? 0) || a.title.localeCompare(b.title, undefined, { numeric: true }),
  );

  const totalNew = topics.reduce((n, t) => n + t.counts.new, 0);
  // Exam today or tomorrow: everything left. No date: a steady default.
  const newQuota = daysLeft === null ? Math.min(totalNew, NEW_PER_DAY_NO_DATE) : Math.ceil(totalNew / Math.max(1, daysLeft));

  let quotaLeft = newQuota;
  const planTopics: PlanTopic[] = [];
  for (const t of ordered) {
    const due = t.cards.filter((c) => c.status !== 'new' && c.nextDue !== null && c.nextDue <= end).length;
    const fresh = Math.min(quotaLeft, t.counts.new);
    quotaLeft -= fresh;
    if (due || fresh) planTopics.push({ remId: t.remId, title: t.title, due, fresh });
  }

  const due = planTopics.reduce((n, t) => n + t.due, 0);
  const fresh = newQuota - quotaLeft;
  const total = due + fresh;
  return {
    due,
    fresh,
    total,
    minutes: Math.ceil((total * SECONDS_PER_CARD) / 60),
    newLeft: totalNew - fresh,
    topics: planTopics,
  };
}
