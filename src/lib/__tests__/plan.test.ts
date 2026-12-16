import { describe, expect, it } from 'vitest';
import { analyzeTopic } from '../analysis';
import { NEW_PER_DAY_NO_DATE, todayPlan } from '../plan';
import { card, DAY, NOW, topic } from './fixtures';

const t = (title: string, cards: ReturnType<typeof card>[]) => analyzeTopic(topic(title, cards), NOW);

describe('today’s plan', () => {
  it('counts due reviews and paces new cards to the exam', () => {
    const due = card([[3, 'good']], { nextDue: NOW - DAY });
    const later = card([[1, 'good']], { nextDue: NOW + 5 * DAY });
    const topics = [t('A', [due, later, card(), card(), card(), card()]), t('B', [card(), card(), card(), card()])];
    const p = todayPlan(topics, 4, NOW);
    expect(p.due).toBe(1);
    expect(p.fresh).toBe(2); // 8 new over 4 days
    expect(p.newLeft).toBe(6);
    expect(p.minutes).toBe(1);
  });

  it('puts the weakest topic first', () => {
    const strong = t('Strong', [card([[1, 'easy']], { nextDue: NOW }), card()]);
    const weak = t('Weak', [card([[1, 'again']], { nextDue: NOW }), card()]);
    expect(todayPlan([strong, weak], 10, NOW).topics[0].title).toBe('Weak');
  });

  it('uses a steady default without a date, and everything on exam day', () => {
    const many = t('A', Array.from({ length: 40 }, () => card()));
    expect(todayPlan([many], null, NOW).fresh).toBe(NEW_PER_DAY_NO_DATE);
    expect(todayPlan([many], 0, NOW).fresh).toBe(40);
  });
});
