import { describe, expect, it } from 'vitest';
import { analyzeCard, analyzeCourse, buildReport, problemCards, reportToText, sanitize, statAt, weakCards, weekSummary } from '../analysis';
import { card, DAY, NOW, topic } from './fixtures';

describe('card status', () => {
  it('new, weak, shaky, solid', () => {
    expect(analyzeCard(card(), NOW).status).toBe('new');
    expect(analyzeCard(card([[1, 'again']]), NOW).status).toBe('weak');
    expect(analyzeCard(card([[1, 'good']], { timesWrongInRow: 1 }), NOW).status).toBe('weak');
    expect(analyzeCard(card([[1, 'hard']]), NOW).status).toBe('shaky');
    expect(analyzeCard(card([[5, 'again'], [3, 'again'], [1, 'good']]), NOW).status).toBe('shaky');
    expect(analyzeCard(card([[3, 'good'], [1, 'good']]), NOW).status).toBe('solid');
  });

  it('ignores non-answers (too early, reset, manual)', () => {
    const c = analyzeCard({ ...card(), history: [{ date: NOW - DAY, score: 0.01 }, { date: NOW - DAY, score: 3 }] }, NOW);
    expect(c.reviews).toBe(0);
    expect(c.status).toBe('new');
  });

  it('recall is 0 for new cards and between 0 and 1 otherwise', () => {
    expect(analyzeCard(card(), NOW).recall).toBe(0);
    const r = analyzeCard(card([[2, 'good']]), NOW).recall;
    expect(r).toBeGreaterThan(0);
    expect(r).toBeLessThan(1);
  });

  it('flags problem cards', () => {
    expect(analyzeCard(card([[9, 'again'], [7, 'again'], [5, 'again'], [3, 'again'], [1, 'good']]), NOW).problem).toBe(true);
    expect(analyzeCard(card([[3, 'again']], { timesWrongInRow: 3 }), NOW).problem).toBe(true);
    expect(analyzeCard(card([[3, 'again'], [1, 'good']]), NOW).problem).toBe(false);
  });
});

describe('course', () => {
  const snaps = () => [
    topic('12.5 Lines', [card([[2, 'good']]), card([[1, 'again']])]),
    topic('12.6 Quadrics', [card(), card()]),
    topic('14.1 Partials', [card([[1, 'easy']])], 'Final'),
    topic('Practice exam 1', [card([[1, 'again']]), card([[1, 'good']]), card()]),
  ];

  it('groups topics by exam folder and keeps practice exams apart', () => {
    const s = analyzeCourse('Calc', snaps(), { 'Midterm 1': '2027-03-10' }, NOW);
    const m = s.exams.find((e) => e.name === 'Midterm 1')!;
    expect(m.topics.map((t) => t.title)).toEqual(['12.5 Lines', '12.6 Quadrics']);
    expect(m.practice).toEqual([{ remId: 't-Practice exam 1', title: 'Practice exam 1', questions: 3, attempted: 2, firstTryRight: 1 }]);
    expect(m.cards).toBe(4);
    expect(m.daysLeft).toBe(7);
  });

  it('readiness is mean topic recall and projections bracket it sensibly', () => {
    const s = analyzeCourse('Calc', snaps(), { 'Midterm 1': '2027-03-10' }, NOW);
    const m = s.exams.find((e) => e.name === 'Midterm 1')!;
    expect(m.readiness).toBeGreaterThan(0);
    expect(m.readiness).toBeLessThan(0.5); // a whole topic is unreviewed
    expect(m.examDayIfStop!).toBeLessThan(m.readiness!);
    expect(m.examDayOnPlan!).toBeGreaterThan(m.examDayIfStop!);
    const f = s.exams.find((e) => e.name === 'Final')!;
    expect(f.examDayOnPlan).toBeNull(); // no date
  });

  it('builds today’s plan with new cards paced to the exam', () => {
    const s = analyzeCourse('Calc', snaps(), { 'Midterm 1': '2027-03-10' }, NOW);
    const m = s.exams.find((e) => e.name === 'Midterm 1')!;
    expect(m.plan.fresh).toBe(1); // 3 new cards (2 + 1 practice) over 7 days
    expect(m.plan.total).toBe(m.plan.due + m.plan.fresh);
  });

  it('weak and problem cards leave practice questions out of weakCards', () => {
    const s = analyzeCourse('Calc', snaps(), {}, NOW);
    expect(weakCards(s).every(({ topic }) => !topic.practice)).toBe(true);
    expect(problemCards(s)).toEqual([]);
  });

  it('replays the past without future answers', () => {
    const s = analyzeCourse('Calc', snaps(), {}, NOW);
    const past = statAt(s, NOW - 1.5 * DAY);
    const lines = past.topics.find((t) => t.title === '12.5 Lines')!;
    expect(lines.counts.new).toBe(1);
  });

  it('summarizes the week', () => {
    const s = analyzeCourse('Calc', snaps(), {}, NOW);
    const w = weekSummary(s);
    expect(w.reviews).toBe(5);
    expect(w.right).toBe(3);
    expect(w.activeDays).toBe(2);
  });

  it('the report never contains flashcard syntax', () => {
    const t = topic('Odd >> topic :: {{x}}', [card([[1, 'again']], { front: 'a >> b ;; c <> d << e }}' })]);
    const text = reportToText('C', buildReport(analyzeCourse('C', [t], {}, NOW)));
    for (const bad of ['>>', '<<', '<>', '::', ';;', '{{', '}}']) expect(text.split('\n').slice(1).join('\n')).not.toContain(bad);
  });
});

describe('sanitize', () => {
  it('replaces card syntax and collapses whitespace', () => {
    expect(sanitize('a >> b\n\n c :: d {{e}}')).toBe('a › b c : d {e}');
  });
});
