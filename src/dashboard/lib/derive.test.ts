import { describe, expect, it } from 'vitest';
import { analyzeCourse } from '../../lib/analysis';
import { card, DAY, NOW, topic } from '../../lib/__tests__/fixtures';
import { calendar, examSeries, splitTopic, streak } from './derive';

const stat = analyzeCourse(
  'C',
  [topic('12.5 Lines', [card([[2, 'good'], [1, 'good'], [0, 'again']]), card([[5, 'good']])])],
  { 'Midterm 1': '2027-03-10' },
  NOW,
);

describe('derive', () => {
  it('a series from before the first review to the exam, with future days empty', () => {
    const s = examSeries(stat, 'Midterm 1');
    expect(s.length).toBeGreaterThan(7);
    expect(s.at(-1)!.future).toBe(true);
    expect(s.filter((p) => p.future).every((p) => p.readiness === null)).toBe(true);
  });

  it('streak and calendar', () => {
    expect(streak(stat)).toBe(3);
    const cal = calendar(stat);
    expect(cal.days.reduce((n, d) => n + d.reviews, 0)).toBe(4);
    expect(cal.days.at(-1)!.day).toBe(new Date(NOW).setHours(0, 0, 0, 0));
    expect(cal.start).toBeLessThan(NOW - 14 * 7 * DAY + DAY);
  });

  it('splits topic numbers', () => {
    expect(splitTopic('13.3 Double integrals')).toEqual({ num: '13.3', name: 'Double integrals' });
    expect(splitTopic('Intro')).toEqual({ num: null, name: 'Intro' });
  });
});
