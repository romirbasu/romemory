import { analyzeCourse, weakCards, type CardStat, type CardStatus, type CourseStat, type TopicSnapshot } from '@analysis';

/**
 * Everything the dashboard shows, derived from one synced CourseStat.
 * Each card carries its full review history, so past readiness is replayed from history
 * (same scoring as the plugin) instead of needing a stored snapshot per day.
 */

export const DAY = 24 * 60 * 60 * 1000;

export const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const addDays = (ms: number, n: number) => {
  const d = new Date(ms);
  d.setDate(d.getDate() + n);
  return startOfDay(d.getTime());
};

function snapshotsUntil(stat: CourseStat, until: number): TopicSnapshot[] {
  return stat.topics.map((t) => ({
    remId: t.remId,
    title: t.title,
    folder: t.folder,
    cards: t.cards.map((c) => ({
      cardId: c.cardId,
      remId: c.remId,
      front: c.front,
      reverse: c.reverse,
      history: c.history.filter((h) => h.date <= until),
      timesWrongInRow: 0,
      nextDue: null,
    })),
  }));
}

const examDates = (stat: CourseStat) => Object.fromEntries(stat.exams.map((e) => [e.name, e.date]));

/** The course as it stood at the end of a past moment, scored from the answers given by then. */
export const statAt = (stat: CourseStat, ms: number) => analyzeCourse(stat.course, snapshotsUntil(stat, ms), examDates(stat), ms);

export type DayPoint = {
  day: number; // local midnight
  readiness: number | null;
  reviews: number;
  right: number;
  wrong: number;
  /** After the last sync: no data yet, only time left before the exam. */
  future: boolean;
};

const examCards = (stat: CourseStat, exam: string) => stat.topics.filter((t) => t.folder === exam).flatMap((t) => t.cards);

/**
 * One point per day for an exam: readiness at the end of each day and that day's answers.
 * Starts the day before the first review (at most `maxBack` days back) and runs to the exam date
 * (at most `maxAhead` days ahead of the last sync).
 */
export function examSeries(stat: CourseStat, exam: string, maxBack = 20, maxAhead = 14): DayPoint[] {
  const lastDay = startOfDay(stat.generatedAt);
  const answers = examCards(stat, exam).flatMap((c) => c.answers);
  const first = answers.length ? startOfDay(Math.min(...answers.map((a) => a.date))) : lastDay;
  let start = Math.max(addDays(first, -1), addDays(lastDay, -maxBack));
  if (start > addDays(lastDay, -6)) start = addDays(lastDay, -6); // always show a week

  const ex = stat.exams.find((e) => e.name === exam);
  const examDay = ex?.date ? startOfDay(new Date(`${ex.date}T12:00:00`).getTime()) : null;
  const end = examDay && examDay > lastDay ? Math.min(examDay, addDays(lastDay, maxAhead)) : lastDay;

  const points: DayPoint[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const next = addDays(day, 1);
    const todays = answers.filter((a) => a.date >= day && a.date < next);
    const future = day > lastDay;
    const readiness = future
      ? null
      : day === lastDay
        ? (ex?.readiness ?? null)
        : (statAt(stat, next - 1).exams.find((e) => e.name === exam)?.readiness ?? null);
    points.push({
      day,
      readiness,
      reviews: todays.length,
      right: todays.filter((a) => a.answer !== 'again').length,
      wrong: todays.filter((a) => a.answer === 'again').length,
      future,
    });
  }
  return points;
}

/** Topic strength a few days before the last sync, to show which way each topic is moving. */
export function topicStrengthsAgo(stat: CourseStat, days: number) {
  const past = statAt(stat, stat.generatedAt - days * DAY);
  return new Map(past.topics.map((t) => [t.remId, t.strength]));
}

export type DayCount = { day: number; reviews: number; right: number; wrong: number };

/** Answers per day across the whole course, for the last `weeks` weeks (weeks start on Sunday). */
export function calendar(stat: CourseStat, weeks = 15): { days: DayCount[]; start: number } {
  const lastDay = startOfDay(stat.generatedAt);
  const sunday = addDays(lastDay, -new Date(lastDay).getDay());
  const start = addDays(sunday, -(weeks - 1) * 7);
  const answers = stat.topics.flatMap((t) => t.cards.flatMap((c) => c.answers));
  const byDay = new Map<number, DayCount>();
  for (const a of answers) {
    const d = startOfDay(a.date);
    if (d < start) continue;
    const e = byDay.get(d) ?? { day: d, reviews: 0, right: 0, wrong: 0 };
    e.reviews++;
    if (a.answer === 'again') e.wrong++;
    else e.right++;
    byDay.set(d, e);
  }
  const days: DayCount[] = [];
  for (let d = start; d <= lastDay; d = addDays(d, 1)) days.push(byDay.get(d) ?? { day: d, reviews: 0, right: 0, wrong: 0 });
  return { days, start };
}

/** Days in a row with at least one review, counting back from the last sync day (or the day before it). */
export function streak(stat: CourseStat) {
  const days = new Set(stat.topics.flatMap((t) => t.cards.flatMap((c) => c.answers.map((a) => startOfDay(a.date)))));
  let d = startOfDay(stat.generatedAt);
  if (!days.has(d)) d = addDays(d, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export const STATUS_ORDER: CardStatus[] = ['solid', 'shaky', 'weak', 'new'];
export const STATUS_LABEL: Record<CardStatus, string> = { solid: 'Solid', shaky: 'Shaky', weak: 'Weak', new: 'Not reviewed' };

const CARD_RANK: Record<CardStatus, number> = { weak: 0, shaky: 1, new: 2, solid: 3 };
export const cardsWorstFirst = (cards: CardStat[]) =>
  [...cards].sort((a, b) => CARD_RANK[a.status] - CARD_RANK[b.status] || b.lapses - a.lapses || a.front.localeCompare(b.front));

export const dueNow = (cards: CardStat[], at: number) => cards.filter((c) => c.nextDue !== null && c.nextDue <= at).length;

export { weakCards };

// ---------- formatting ----------

export const pct = (x: number | null | undefined) => (x === null || x === undefined ? '–' : `${Math.round(x * 100)}%`);

export function ago(ms: number, now = Date.now()) {
  const s = Math.round((now - ms) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export const fmtDay = (ms: number, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Date(ms).toLocaleDateString(undefined, opts);

export const examDateLong = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

/** "13.3 Double integrals in polar" -> { num: "13.3", name: "Double integrals in polar" } */
export function splitTopic(title: string) {
  const m = title.match(/^(\d+(?:\.\d+)*[a-z]?)\s+(.*)$/i);
  return m ? { num: m[1], name: m[2] } : { num: null, name: title };
}
