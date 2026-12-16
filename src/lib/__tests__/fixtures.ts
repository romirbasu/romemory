import type { CardSnapshot, TopicSnapshot } from '../analysis';

export const DAY = 24 * 60 * 60 * 1000;
/** A fixed "now": Wed 2027-03-03 12:00 local time. */
export const NOW = new Date('2027-03-03T12:00:00').getTime();

const SCORE = { again: 0, hard: 0.5, good: 1, easy: 1.5 } as const;
type A = keyof typeof SCORE;

let n = 0;
/** A card answered `answers` at the given days before NOW. */
export function card(answers: [number, A][] = [], extra: Partial<CardSnapshot> = {}): CardSnapshot {
  n++;
  return {
    cardId: `c${n}`,
    remId: `r${n}`,
    front: `Card ${n}`,
    reverse: false,
    history: answers.map(([daysAgo, a]) => ({ date: NOW - daysAgo * DAY, score: SCORE[a] })),
    timesWrongInRow: 0,
    nextDue: null,
    ...extra,
  };
}

export const topic = (title: string, cards: CardSnapshot[], folder = 'Midterm 1'): TopicSnapshot => ({ remId: `t-${title}`, title, folder, cards });
