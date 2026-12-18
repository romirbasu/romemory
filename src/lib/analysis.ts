/**
 * Knowledge Tracker scoring. Pure functions with no SDK calls, so they can be tested offline.
 *
 * Inputs are plain snapshots of RemNote cards (from Card.repetitionHistory etc., see tracker.ts).
 * Scores (QueueInteractionScore in the SDK): AGAIN = 0, HARD = 0.5, GOOD = 1, EASY = 1.5.
 * Other values (too early 0.01, leech 2, reset 3, manual date 4, manual ease 5) are not answers.
 *
 * The numbers (statuses, recall, projections) come from the engine (engine.ts): the C++ engine in
 * cpp/ compiled to WebAssembly when it's loaded, otherwise the identical TypeScript one. This file
 * turns them into the shapes the UI and the Study Progress report use.
 */

import { engine, NEW_PER_DAY_NO_DATE, PROBLEM_LAPSES, PROBLEM_WRONG_IN_ROW } from './engine';
import { todayPlan, type TodayPlan } from './plan';

export { PROBLEM_LAPSES, PROBLEM_WRONG_IN_ROW };

export type Answer = 'again' | 'hard' | 'good' | 'easy';
export type CardStatus = 'new' | 'weak' | 'shaky' | 'solid';

export type CardSnapshot = {
  cardId: string;
  remId: string;
  front: string;
  /** The answer side, when the card has one (used for rewrite prompts). */
  back?: string;
  reverse: boolean;
  history: { date: number; score: number }[];
  timesWrongInRow: number;
  nextDue: number | null;
};

export type CardStat = CardSnapshot & {
  answers: { date: number; answer: Answer }[];
  reviews: number;
  lapses: number;
  last: Answer | null;
  status: CardStatus;
  /** 0..1: estimated chance of remembering it now. 0 for a card never reviewed. */
  recall: number;
  /** Days until recall falls to 90%. Null when never reviewed. */
  stability: number | null;
  /** Keeps failing: worth rewriting. */
  problem: boolean;
};

export type TopicSnapshot = { remId: string; title: string; folder: string; cards: CardSnapshot[] };

export type TopicStat = {
  remId: string;
  title: string;
  folder: string;
  /** A practice exam doc ("Practice exam 1"), not a topic of the course. */
  practice: boolean;
  cards: CardStat[];
  counts: Record<CardStatus, number>;
  /** 0..1: mean estimated recall of its cards (unreviewed cards count 0). Null when it has no cards. */
  strength: number | null;
  /** 0..1: share of cards reviewed at least once. */
  coverage: number | null;
};

export type PracticeStat = { remId: string; title: string; questions: number; attempted: number; firstTryRight: number };

export type ExamStat = {
  name: string;
  /** General knowledge: studied for its own sake, no exam. Never has a date or an exam-day projection. */
  general: boolean;
  date: string | null;
  daysLeft: number | null;
  /** Course topics only (practice exams are in `practice`). */
  topics: TopicStat[];
  practice: PracticeStat[];
  cards: number;
  reviewedCards: number;
  /** Mean topic strength: the estimated share of this exam's cards the student would recall now. */
  readiness: number | null;
  /** Readiness on exam day if the student stops reviewing now. */
  examDayIfStop: number | null;
  /** Readiness on exam day if the student follows the daily plan. */
  examDayOnPlan: number | null;
  dueNow: number;
  dueBeforeExam: number | null;
  plan: TodayPlan;
};

export type Activity = {
  today: { reviews: number; right: number; wrong: number };
  last7: { day: string; reviews: number }[];
  week: number;
};

export type CourseStat = {
  course: string;
  generatedAt: number;
  exams: ExamStat[];
  topics: TopicStat[];
  activity: Activity;
};

const DAY = 24 * 60 * 60 * 1000;
export const isPracticeTitle = (title: string) => /^practice exam\b/i.test(title.trim());

const ANSWERS: Answer[] = ['again', 'hard', 'good', 'easy'];
const STATUSES: CardStatus[] = ['new', 'weak', 'shaky', 'solid'];
const ANSWER_OF_SCORE: Record<number, Answer> = { 0: 'again', 0.5: 'hard', 1: 'good', 1.5: 'easy' };

/** Score many cards in one engine call. */
export function analyzeCards(cards: CardSnapshot[], now: number = Date.now()): CardStat[] {
  const scores = engine().scoreCards(cards, now);
  return cards.map((c, i) => {
    const s = scores[i];
    const answers = c.history
      .filter((h) => h.score in ANSWER_OF_SCORE && h.date <= now)
      .map((h) => ({ date: h.date, answer: ANSWER_OF_SCORE[h.score] }))
      .sort((a, b) => a.date - b.date);
    return {
      ...c,
      answers,
      reviews: s.reviews,
      lapses: s.lapses,
      last: s.last < 0 ? null : ANSWERS[s.last],
      status: STATUSES[s.status],
      recall: s.recall,
      stability: s.stability,
      problem: s.problem,
    };
  });
}

export const analyzeCard = (c: CardSnapshot, now: number = Date.now()): CardStat => analyzeCards([c], now)[0];

const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function analyzeTopic(t: TopicSnapshot, now: number = Date.now()): TopicStat {
  const cards = analyzeCards(t.cards, now);
  const counts: Record<CardStatus, number> = { new: 0, weak: 0, shaky: 0, solid: 0 };
  for (const c of cards) counts[c.status]++;
  const n = cards.length;
  return {
    remId: t.remId,
    title: t.title,
    folder: t.folder,
    practice: isPracticeTitle(t.title),
    cards,
    counts,
    strength: mean(cards.map((c) => c.recall)),
    coverage: n ? (n - counts.new) / n : null,
  };
}

const localDay = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
/** The exam's morning, when recall matters. */
const examMorning = (date: string) => new Date(`${date}T09:00:00`).getTime();

function practiceStat(t: TopicStat): PracticeStat {
  const attempted = t.cards.filter((c) => c.answers.length);
  return {
    remId: t.remId,
    title: t.title,
    questions: t.cards.length,
    attempted: attempted.length,
    firstTryRight: attempted.filter((c) => c.answers[0].answer !== 'again').length,
  };
}

/** Exam-day readiness (mean over topics of their cards' mean recall), if the student stops and if they keep to the plan. */
function projectExam(topics: TopicStat[], now: number, date: string | null, enabled: boolean) {
  const examMs = date ? examMorning(date) : null;
  if (!enabled || examMs === null || examMs <= now) return { examDayIfStop: null, examDayOnPlan: null };
  const perTopic = topics.filter((t) => t.cards.length).map((t) => engine().projectCards(t.cards, now, examMs));
  return {
    examDayIfStop: mean(perTopic.map((ps) => mean(ps.map((p) => p.ifStop)) ?? 0)),
    examDayOnPlan: mean(perTopic.map((ps) => mean(ps.map((p) => p.onPlan)) ?? 0)),
  };
}

export function analyzeCourse(
  course: string,
  topicSnaps: TopicSnapshot[],
  examDates: Record<string, string | null>,
  now: number = Date.now(),
  opts: { projections?: boolean; general?: string[] } = {},
): CourseStat {
  const { projections = true } = opts;
  const generalFolders = new Set(opts.general ?? []);
  const topics = topicSnaps.map((t) => analyzeTopic(t, now));
  const allCards = topics.flatMap((t) => t.cards);

  const folders = [...new Set(topics.map((t) => t.folder))];
  const exams: ExamStat[] = folders.map((name) => {
    const inFolder = topics.filter((t) => t.folder === name);
    const ts = inFolder.filter((t) => !t.practice);
    const cards = ts.flatMap((t) => t.cards);
    const general = generalFolders.has(name);
    const date = general ? null : (examDates[name] ?? null);
    const examEnd = date ? new Date(`${date}T23:59:59`).getTime() : null;
    const withCards = ts.filter((t) => t.strength !== null);
    const daysLeft = examEnd === null ? null : Math.max(0, Math.ceil((startOfDay(examEnd) - startOfDay(now)) / DAY));
    return {
      name,
      general,
      date,
      daysLeft,
      topics: ts,
      practice: inFolder.filter((t) => t.practice).map(practiceStat),
      cards: cards.length,
      reviewedCards: cards.filter((c) => c.status !== 'new').length,
      readiness: mean(withCards.map((t) => t.strength ?? 0)),
      ...projectExam(ts, now, date, projections),
      dueNow: cards.filter((c) => c.nextDue !== null && c.nextDue <= now).length,
      dueBeforeExam: examEnd === null ? null : cards.filter((c) => c.status === 'new' || (c.nextDue !== null && c.nextDue <= examEnd)).length,
      plan: todayPlan(inFolder, daysLeft, now),
    };
  });

  const todayStart = startOfDay(now);
  const allAnswers = allCards.flatMap((c) => c.answers);
  const todays = allAnswers.filter((a) => a.date >= todayStart);
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const start = todayStart - (6 - i) * DAY;
    return { day: localDay(start), reviews: allAnswers.filter((a) => a.date >= start && a.date < start + DAY).length };
  });

  return {
    course,
    generatedAt: now,
    exams,
    topics,
    activity: {
      today: {
        reviews: todays.length,
        right: todays.filter((a) => a.answer !== 'again').length,
        wrong: todays.filter((a) => a.answer === 'again').length,
      },
      last7,
      week: last7.reduce((s, d) => s + d.reviews, 0),
    },
  };
}

/** Back from a CourseStat to the snapshots it was built from, with history cut at `until`. */
export function snapshotsUntil(stat: CourseStat, until: number): TopicSnapshot[] {
  return stat.topics.map((t) => ({
    remId: t.remId,
    title: t.title,
    folder: t.folder,
    cards: t.cards.map((c) => ({
      cardId: c.cardId,
      remId: c.remId,
      front: c.front,
      back: c.back,
      reverse: c.reverse,
      history: c.history.filter((h) => h.date <= until),
      timesWrongInRow: 0,
      nextDue: null,
    })),
  }));
}

/** The course as it stood at a past moment, scored from the answers given by then (no projections). */
export const statAt = (stat: CourseStat, ms: number) =>
  analyzeCourse(stat.course, snapshotsUntil(stat, ms), Object.fromEntries(stat.exams.map((e) => [e.name, e.date])), ms, {
    projections: false,
    general: stat.exams.filter((e) => e.general).map((e) => e.name),
  });

/** What the headline number is called: readiness for an exam, retention for general knowledge. */
export const scoreWord = (e: Pick<ExamStat, 'general'>): 'readiness' | 'retention' => (e.general ? 'retention' : 'readiness');

export type WeekSummary = {
  reviews: number;
  right: number;
  accuracy: number | null;
  activeDays: number;
  exams: { name: string; word: 'readiness' | 'retention'; now: number | null; weekAgo: number | null }[];
};

/** The last 7 days: answers, accuracy, and how each exam's readiness moved. */
export function weekSummary(stat: CourseStat): WeekSummary {
  const since = startOfDay(stat.generatedAt) - 6 * DAY;
  const answers = stat.topics.flatMap((t) => t.cards.flatMap((c) => c.answers)).filter((a) => a.date >= since);
  const right = answers.filter((a) => a.answer !== 'again').length;
  const past = statAt(stat, stat.generatedAt - 7 * DAY);
  return {
    reviews: answers.length,
    right,
    accuracy: answers.length ? right / answers.length : null,
    activeDays: new Set(answers.map((a) => startOfDay(a.date))).size,
    exams: stat.exams.map((e) => ({
      name: e.name,
      word: scoreWord(e),
      now: e.readiness,
      weekAgo: past.exams.find((p) => p.name === e.name)?.readiness ?? null,
    })),
  };
}

const RANK = { weak: 0, shaky: 1, new: 2, solid: 3 } as const;

/** Cards to work on: weak first, then shaky, most-missed first. Practice questions are left out. */
export function weakCards(stat: CourseStat, limit = 15) {
  return stat.topics
    .filter((t) => !t.practice)
    .flatMap((t) => t.cards.map((c) => ({ topic: t, card: c })))
    .filter(({ card }) => card.status === 'weak' || card.status === 'shaky')
    .sort((a, b) => RANK[a.card.status] - RANK[b.card.status] || b.card.lapses - a.card.lapses || b.card.timesWrongInRow - a.card.timesWrongInRow)
    .slice(0, limit);
}

/** Cards that keep failing, most lapses first: candidates for a rewrite. */
export function problemCards(stat: CourseStat, limit = 10) {
  return stat.topics
    .flatMap((t) => t.cards.map((c) => ({ topic: t, card: c })))
    .filter(({ card }) => card.problem)
    .sort((a, b) => b.card.lapses - a.card.lapses || b.card.timesWrongInRow - a.card.timesWrongInRow)
    .slice(0, limit);
}

export const pct = (x: number | null) => (x === null ? 'n/a' : `${Math.round(x * 100)}%`);

/** RemNote turns >> << <> :: ;; {{ }} into flashcards, so the report must never contain them. */
export const sanitize = (s: string) =>
  s
    .replace(/>>/g, '›')
    .replace(/<</g, '‹')
    .replace(/<>/g, '‹›')
    .replace(/::/g, ':')
    .replace(/;;/g, ';')
    .replace(/\{\{/g, '{')
    .replace(/\}\}/g, '}')
    .replace(/\s+/g, ' ')
    .trim();

export type ReportSection = { title: string; lines: string[] };

export function planLine(exam: ExamStat): string {
  const p = exam.plan;
  if (!p.total) return `${exam.name}: nothing due today.`;
  const where = p.topics
    .slice(0, 4)
    .map((t) => t.title)
    .join('; ');
  return `${exam.name}: ${p.total} cards, about ${p.minutes} min (${p.due} reviews, ${p.fresh} new). Start with ${where}.`;
}

function projectionText(e: ExamStat): string {
  if (e.examDayIfStop === null || e.examDayOnPlan === null) return '';
  return ` On exam day: about ${pct(e.examDayIfStop)} if no more reviews, about ${pct(e.examDayOnPlan)} if the daily plan is followed.`;
}

/** The progress report, as sections of plain lines. Written to RemNote for Claude, and shown for copying. */
export function buildReport(stat: CourseStat): ReportSection[] {
  const when = new Date(stat.generatedAt);
  const sections: ReportSection[] = [];

  sections.push({
    title: 'Overview',
    lines: [
      `Updated ${localDay(stat.generatedAt)} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')} by the Course Autopilot plugin, from this student's RemNote flashcard reviews.`,
      ...stat.exams.map((e) =>
        e.general
          ? `${e.name}: general knowledge, no exam. Retention ${pct(e.readiness)} (estimated recall now). Reviewed ${e.reviewedCards} of ${e.cards} cards. ${e.dueNow} due now. Paced at up to ${NEW_PER_DAY_NO_DATE} new cards a day.`
          : `${e.name}: ${e.date ? `on ${e.date} (${e.daysLeft} days left)` : 'date not set'}. Readiness ${pct(e.readiness)} (estimated recall now). Reviewed ${e.reviewedCards} of ${e.cards} cards. ${e.dueNow} due now${e.dueBeforeExam !== null ? `, ${e.dueBeforeExam} to do before the exam` : ''}.${projectionText(e)}`,
      ),
      `Today: ${stat.activity.today.reviews} reviews (${stat.activity.today.right} right, ${stat.activity.today.wrong} wrong). Last 7 days: ${stat.activity.week} reviews.`,
    ],
  });

  sections.push({ title: "Today's plan", lines: stat.exams.length ? stat.exams.map(planLine) : ['No topics yet.'] });

  const week = weekSummary(stat);
  sections.push({
    title: 'This week',
    lines: [
      `${week.reviews} reviews on ${week.activeDays} of the last 7 days, ${pct(week.accuracy)} right.`,
      ...week.exams
        .filter((e) => e.now !== null)
        .map((e) => `${e.name}: ${e.word} ${pct(e.weekAgo ?? 0)} a week ago, ${pct(e.now)} now.`),
    ],
  });

  const reviewedTopics = stat.topics.filter((t) => !t.practice && t.strength !== null && (t.coverage ?? 0) > 0);
  const weakest = [...reviewedTopics]
    .filter((t) => (t.strength ?? 0) < 0.8)
    .sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0))
    .slice(0, 8);
  sections.push({
    title: 'Weakest topics',
    lines: weakest.length
      ? weakest.map(
          (t) =>
            `${t.title}: strength ${pct(t.strength)}. ${t.counts.weak} weak, ${t.counts.shaky} shaky, ${t.counts.solid} solid, ${t.counts.new} not reviewed.`,
        )
      : [reviewedTopics.length ? 'No weak topics among the ones reviewed.' : 'No reviews yet.'],
  });

  const wc = weakCards(stat);
  sections.push({
    title: 'Cards the student keeps missing',
    lines: wc.length
      ? wc.map(
          ({ topic, card }) =>
            `[${topic.title}] ${card.front}${card.reverse ? ' (reverse card)' : ''}. Missed ${card.lapses} of ${card.reviews} times${card.timesWrongInRow > 1 ? `, ${card.timesWrongInRow} in a row` : ''}. Last answer: ${card.last}.`,
        )
      : ['None yet.'],
  });

  const problems = problemCards(stat);
  if (problems.length)
    sections.push({
      title: 'Cards to rewrite',
      lines: problems.map(
        ({ topic, card }) =>
          `[${topic.title}] ${card.front}. Missed ${card.lapses} times. Probably unclear or too big: split it or reword it.`,
      ),
    });

  const untouched = stat.topics.filter((t) => !t.practice && t.cards.length > 0 && t.coverage === 0);
  sections.push({
    title: 'Not reviewed yet',
    lines: untouched.length ? [untouched.map((t) => t.title).join('; ')] : ['Every topic has had at least one review.'],
  });

  const strongest = [...reviewedTopics]
    .filter((t) => (t.strength ?? 0) >= 0.8)
    .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0))
    .slice(0, 8);
  if (strongest.length) sections.push({ title: 'Strongest topics', lines: [strongest.map((t) => `${t.title} (${pct(t.strength)})`).join('; ')] });

  const practice = stat.exams.flatMap((e) => e.practice.map((p) => ({ exam: e.name, p })));
  if (practice.length)
    sections.push({
      title: 'Practice exams',
      lines: practice.map(({ exam, p }) =>
        p.attempted
          ? `${exam}, ${p.title}: ${p.firstTryRight} of ${p.attempted} right on the first try (${p.questions} questions).`
          : `${exam}, ${p.title}: not started (${p.questions} questions).`,
      ),
    });

  sections.push({
    title: 'For Claude',
    lines: [
      'Use this to pick what to teach next: start with the weakest topics and the missed cards, and skip what is already solid.',
      'When you explain a missed card, add or fix flashcards in that topic doc, in its Flashcards section. Rewrite the cards listed under Cards to rewrite.',
      'Strength, readiness (for an exam) and retention (for general knowledge, with no exam) are estimated recall: a memory model replays each card’s answers and estimates the chance of remembering it now. Unreviewed cards count 0. Weak means the last answer was Again; shaky means Hard, or right now after several recent misses.',
    ],
  });

  return sections.map((s) => ({ title: s.title, lines: s.lines.map(sanitize) }));
}

export const reportToText = (course: string, sections: ReportSection[]) =>
  [`Study Progress: ${course}`, ...sections.flatMap((s) => ['', `## ${s.title}`, ...s.lines.map((l) => `- ${l}`)])].join('\n');
