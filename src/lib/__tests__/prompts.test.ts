import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeCourse } from '../analysis';
import { exportPrompt, practicePrompt, projectInstructions, rewritePrompt, tutorPrompt } from '../prompts';
import { card, NOW, topic } from './fixtures';

// claude/*.md show the prompts on GitHub: a header, a line with ---, then the exact text the plugin copies.
// `npm run prompts` rewrites the text part from src/lib/prompts.ts.
const docs = [
  { file: 'export-prompt.md', text: exportPrompt('Final') },
  { file: 'export-prompt-general.md', text: exportPrompt(null) },
  { file: 'project-instructions.md', text: projectInstructions('<this course>') },
];

describe('claude/*.md match the plugin', () => {
  for (const { file, text } of docs) {
    it(file, () => {
      const path = join(__dirname, '../../../claude', file);
      const md = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
      const cut = md.indexOf('\n---\n');
      const head = md.slice(0, cut + 5);
      if (process.env.UPDATE_PROMPTS) writeFileSync(path, `${head}\n${text}\n`);
      const body = (process.env.UPDATE_PROMPTS ? readFileSync(path, 'utf8') : md).slice(cut + 5).trim();
      expect(body).toBe(text.trim());
    });
  }
});

describe('hand-off prompts', () => {
  const stat = analyzeCourse(
    'Calc III',
    [topic('12.5 Lines', [card([[3, 'again'], [1, 'again']], { front: 'Line equation?', back: 'r0 + tv' })])],
    { 'Midterm 1': '2027-03-10' },
    NOW,
  );
  const exam = stat.exams[0];

  it('tutor prompt lists missed cards and notes', () => {
    const p = tutorPrompt(stat, exam, new Map([['t-12.5 Lines', { summary: '- a line is r0 + tv', fromClaude: '' }]]));
    expect(p).toContain('Line equation? → r0 + tv');
    expect(p).toContain('Notes for 12.5 Lines');
    expect(p).toContain('readiness');
  });

  it('rewrite prompt carries the answer history', () => {
    const t = stat.topics[0];
    expect(rewritePrompt('Calc III', t, t.cards[0])).toMatch(/My answers: \d{4}-\d\d-\d\d again, \d{4}-\d\d-\d\d again/);
  });

  it('practice prompt asks for the practice schema for this exam', () => {
    const p = practicePrompt(stat, exam);
    expect(p).toContain('"schema": "course-autopilot/practice-v1"');
    expect(p).toContain('"exam": "Midterm 1"');
  });
});
