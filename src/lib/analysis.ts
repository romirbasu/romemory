/**
 * Knowledge Tracker scoring. Pure functions with no SDK calls, so they can be tested offline.
 *
 * Inputs are plain snapshots of RemNote cards (from Card.repetitionHistory etc., see tracker.ts).
 * Scores (QueueInteractionScore in the SDK): AGAIN = 0, HARD = 0.5, GOOD = 1, EASY = 1.5.
 * Other values (too early 0.01, leech 2, reset 3, manual date 4, manual ease 5) are not answers.
 */

export type Answer = 'again' | 'hard' | 'good' | 'easy';
export type CardStatus = 'new' | 'weak' | 'shaky' | 'solid';

export type CardSnapshot = {
  cardId: string;
  remId: string;
  front: string;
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
};

export type TopicSnapshot = { remId: string; title: string; folder: string; cards: CardSnapshot[] };

export type TopicStat = {
  remId: string;
  title: string;
  folder: string;
  cards: CardStat[];
  counts: Record<CardStatus, number>;
  /** 0..1: solid counts 1, shaky 0.5, weak and new 0. Null when the topic has no cards. */
  strength: number | null;
  /** 0..1: share of cards reviewed at least once. */
  coverage: number | null;
};

export type ExamStat = {
  name: string;
  date: string | null;
  daysLeft: number | null;
  topics: TopicStat[];
  cards: number;
  reviewedCards: number;
  /** Mean topic strength over topics with cards. An estimate from review history, not a grade. */
  readiness: number | null;
  dueNow: number;
  dueBeforeExam: number | null;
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

function toAnswer(score: number): Answer | null {
  if (score === 0) return 'again';
  if (score === 0.5) return 'hard';
  if (score === 1) return 'good';
  if (score === 1.5) return 'easy';
  return null;
}

export function analyzeCard(c: CardSnapshot): CardStat {
  const answers = c.history
    .map((h) => ({ date: h.date, answer: toAnswer(h.score) }))
    .filter((a): a is { date: number; answer: Answer } => a.answer !== null)
    .sort((a, b) => a.date - b.date);
  const last = answers.length ? answers[answers.length - 1].answer : null;
  const lapses = answers.filter((a) => a.answer === 'again').length;
  const last3 = answers.slice(-3).map((a) => a.answer);

  let status: CardStatus;
  if (!answers.length) status = 'new';
  else if (last === 'again' || c.timesWrongInRow > 0) status = 'weak';
  else if (last === 'hard') status = 'shaky';
  else if (lapses >= 2 && last3.includes('again')) status = 'shaky'; // right now, but missed recently and often
  else status = 'solid';

  return { ...c, answers, reviews: answers.length, lapses, last, status };
}

export function analyzeTopic(t: TopicSnapshot): TopicStat {
  const cards = t.cards.map(analyzeCard);
  const counts: Record<CardStatus, number> = { new: 0, weak: 0, shaky: 0, solid: 0 };
  for (const c of cards) counts[c.status]++;
  const n = cards.length;
  return {
    remId: t.remId,
    title: t.title,
    folder: t.folder,
    cards,
    counts,
    strength: n ? (counts.solid + 0.5 * counts.shaky) / n : null,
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

export function analyzeCourse(
  course: string,
  topicSnaps: TopicSnapshot[],
  examDates: Record<string, string | null>,
  now: number = Date.now(),
): CourseStat {
  const topics = topicSnaps.map(analyzeTopic);
  const allCards = topics.flatMap((t) => t.cards);

  const folders = [...new Set(topics.map((t) => t.folder))];
  const exams: ExamStat[] = folders.map((name) => {
    const ts = topics.filter((t) => t.folder === name);
    const cards = ts.flatMap((t) => t.cards);
    const date = examDates[name] ?? null;
    const examMs = date ? new Date(`${date}T23:59:59`).getTime() : null;
    const withCards = ts.filter((t) => t.strength !== null);
    return {
      name,
      date,
      daysLeft: examMs === null ? null : Math.max(0, Math.ceil((startOfDay(examMs) - startOfDay(now)) / DAY)),
      topics: ts,
      cards: cards.length,
      reviewedCards: cards.filter((c) => c.status !== 'new').length,
      readiness: withCards.length ? withCards.reduce((s, t) => s + (t.strength ?? 0), 0) / withCards.length : null,
      dueNow: cards.filter((c) => c.nextDue !== null && c.nextDue <= now).length,
      dueBeforeExam: examMs === null ? null : cards.filter((c) => c.status === 'new' || (c.nextDue !== null && c.nextDue <= examMs)).length,
    };
  });

  const todayStart = startOfDay(now);
  const todays = allCards.flatMap((c) => c.answers).filter((a) => a.date >= todayStart);
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const start = todayStart - (6 - i) * DAY;
    return {
      day: localDay(start),
      reviews: allCards.flatMap((c) => c.answers).filter((a) => a.date >= start && a.date < start + DAY).length,
    };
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

/** Cards to work on: weak first, then shaky, most-missed first. */
export function weakCards(stat: CourseStat, limit = 15) {
  const rank = { weak: 0, shaky: 1, new: 2, solid: 3 } as const;
  return stat.topics
    .flatMap((t) => t.cards.map((c) => ({ topic: t, card: c })))
    .filter(({ card }) => card.status === 'weak' || card.status === 'shaky')
    .sort((a, b) => rank[a.card.status] - rank[b.card.status] || b.card.lapses - a.card.lapses || b.card.timesWrongInRow - a.card.timesWrongInRow)
    .slice(0, limit);
}

const pct = (x: number | null) => (x === null ? 'n/a' : `${Math.round(x * 100)}%`);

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

/** The progress report, as sections of plain lines. Written to RemNote for Claude, and shown for copying. */
export function buildReport(stat: CourseStat): ReportSection[] {
  const when = new Date(stat.generatedAt);
  const sections: ReportSection[] = [];

  sections.push({
    title: 'Overview',
    lines: [
      `Updated ${localDay(stat.generatedAt)} ${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')} by the Course Autopilot plugin, from this student's RemNote flashcard reviews.`,
      ...stat.exams.map(
        (e) =>
          `${e.name}: ${e.date ? `on ${e.date} (${e.daysLeft} days left)` : 'date not set'}. Readiness ${pct(e.readiness)} (an estimate from reviews). Reviewed ${e.reviewedCards} of ${e.cards} cards. ${e.dueNow} due now${e.dueBeforeExam !== null ? `, ${e.dueBeforeExam} to do before the exam` : ''}.`,
      ),
      `Today: ${stat.activity.today.reviews} reviews (${stat.activity.today.right} right, ${stat.activity.today.wrong} wrong). Last 7 days: ${stat.activity.week} reviews.`,
    ],
  });

  const reviewedTopics = stat.topics.filter((t) => t.strength !== null && (t.coverage ?? 0) > 0);
  const weakest = [...reviewedTopics].filter((t) => (t.strength ?? 0) < 0.8).sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0)).slice(0, 8);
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

  const untouched = stat.topics.filter((t) => t.cards.length > 0 && t.coverage === 0);
  sections.push({
    title: 'Not reviewed yet',
    lines: untouched.length ? [untouched.map((t) => t.title).join('; ')] : ['Every topic has had at least one review.'],
  });

  const strongest = [...reviewedTopics]
    .filter((t) => (t.strength ?? 0) >= 0.8)
    .sort((a, b) => (b.strength ?? 0) - (a.strength ?? 0))
    .slice(0, 8);
  if (strongest.length) sections.push({ title: 'Strongest topics', lines: [strongest.map((t) => `${t.title} (${pct(t.strength)})`).join('; ')] });

  sections.push({
    title: 'For Claude',
    lines: [
      'Use this to pick what to teach next: start with the weakest topics and the missed cards, and skip what is already solid.',
      'When you explain a missed card, add or fix flashcards in that topic doc, in its Flashcards section.',
      'Strength: solid cards count 1, shaky 0.5, weak and unreviewed 0. Weak means the last answer was Again; shaky means Hard, or right now after several recent misses.',
    ],
  });

  return sections.map((s) => ({ title: s.title, lines: s.lines.map(sanitize) }));
}

export const reportToText = (course: string, sections: ReportSection[]) =>
  [`Study Progress: ${course}`, ...sections.flatMap((s) => ['', `## ${s.title}`, ...s.lines.map((l) => `- ${l}`)])].join('\n');
