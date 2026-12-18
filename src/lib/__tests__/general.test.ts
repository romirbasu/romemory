import { describe, expect, it } from 'vitest';
import { analyzeCourse, buildReport, reportToText, scoreWord, statAt, weekSummary } from '../analysis';
import { NEW_PER_DAY_NO_DATE } from '../engine';
import { exportPrompt, practicePrompt, tutorPrompt } from '../prompts';
import { card, DAY, NOW, topic } from './fixtures';

// General knowledge: a folder studied for its own sake, with no exam (say, Python data structures).

const snaps = () => [
  topic('Arrays', [card([[2, 'good']]), card([[1, 'again']]), ...Array.from({ length: 30 }, () => card())], 'Topics'),
  topic('Hash maps', [card([[3, 'good'], [1, 'good']])], 'Topics'),
];

describe('general-knowledge folders', () => {
  // A stale date for the folder must be ignored once it is general.
  const stat = analyzeCourse('Python DSA', snaps(), { Topics: '2027-03-10' }, NOW, { general: ['Topics'] });
  const g = stat.exams[0];

  it('have no date, countdown or exam-day projection', () => {
    expect(g.general).toBe(true);
    expect(g.date).toBeNull();
    expect(g.daysLeft).toBeNull();
    expect(g.examDayIfStop).toBeNull();
    expect(g.examDayOnPlan).toBeNull();
    expect(g.dueBeforeExam).toBeNull();
  });

  it('still score retention and pace new cards steadily', () => {
    expect(g.readiness).toBeGreaterThan(0);
    expect(scoreWord(g)).toBe('retention');
    expect(g.plan.fresh).toBe(NEW_PER_DAY_NO_DATE);
  });

  it('an exam folder is unchanged', () => {
    const exam = analyzeCourse('Calc', snaps(), { Topics: '2027-03-10' }, NOW).exams[0];
    expect(exam.general).toBe(false);
    expect(exam.date).toBe('2027-03-10');
    expect(exam.examDayOnPlan).not.toBeNull();
    expect(scoreWord(exam)).toBe('readiness');
  });

  it('stay general when replayed for past days', () => {
    expect(statAt(stat, NOW - 2 * DAY).exams[0].general).toBe(true);
    expect(weekSummary(stat).exams[0].word).toBe('retention');
  });

  it('read as general knowledge in the report and prompts', () => {
    const text = reportToText(stat.course, buildReport(stat));
    expect(text).toContain('Topics: general knowledge, no exam. Retention');
    expect(text).not.toContain('date not set');
    const tutor = tutorPrompt(stat, g, new Map());
    expect(tutor).toContain('retention');
    expect(tutor).not.toContain('for my Topics');
    expect(practicePrompt(stat, g)).toContain('practice quiz for Python DSA');
  });
});

describe('export prompt', () => {
  it('general version asks for no exams and leaves no placeholders', () => {
    const p = exportPrompt(null);
    expect(p).toContain('"exams": []');
    expect(p).toContain('not for an exam');
    expect(p).not.toMatch(/\{\{[A-Z]+\}\}/);
  });

  it('exam version names the exam and leaves no placeholders', () => {
    const p = exportPrompt('Midterm 2');
    expect(p).toContain('"name": "Midterm 2"');
    expect(p).not.toMatch(/\{\{[A-Z]+\}\}/);
  });
});
