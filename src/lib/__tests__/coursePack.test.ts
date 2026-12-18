import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cardKey, parseAnyPack, parseCoursePack, splitCloze } from '../coursePack';

const pack = (flashcards: unknown[]) =>
  JSON.stringify({ schema: 'romemory/v1', course: 'C', topics: [{ id: '1', title: 'T', flashcards }], exams: [] });

describe('Course Pack', () => {
  it('parses the round-trip sample (old format, fenced)', () => {
    const raw = readFileSync(join(__dirname, '../../../sample/round-trip-test-pack.json'), 'utf8');
    const r = parseCoursePack('```json\n' + raw + '\n```');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.pack.topics[0].flashcards[0].type).toBe('basic');
  });

  it('parses the all-card-types test pack', () => {
    const raw = readFileSync(join(__dirname, '../../../sample/test-pack-all-card-types.json'), 'utf8');
    const r = parseCoursePack(raw);
    expect(r.ok && r.pack.topics.flatMap((t) => t.flashcards.map((c) => c.type))).toEqual(['basic', 'cloze', 'concept', 'cloze', 'multiline', 'both', 'basic']);
  });

  it('accepts every card type', () => {
    const r = parseCoursePack(
      pack([
        { front: 'q', back: 'a' },
        { type: 'both', front: 'q', back: 'a' },
        { type: 'concept', front: 'term', back: 'meaning' },
        { type: 'cloze', text: 'The {{gradient}} points uphill' },
        { type: 'multiline', front: 'Steps', items: ['one', 'two'] },
      ]),
    );
    expect(r.ok).toBe(true);
  });

  it('names the bad field', () => {
    const r = parseCoursePack(pack([{ type: 'cloze', text: 'no braces' }, { type: 'multiline', front: 'x', items: [] }, { type: 'basic', front: 'q' }]));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.join('\n')).toContain('topics.0.flashcards.0.text: a cloze card needs at least one {{hidden part}}');
      expect(r.errors.join('\n')).toContain('topics.0.flashcards.1.items');
      expect(r.errors.join('\n')).toContain('topics.0.flashcards.2.back');
    }
  });

  it('reports bad JSON and unknown topics', () => {
    expect(parseCoursePack('{nope').ok).toBe(false);
    const r = parseCoursePack(
      JSON.stringify({ schema: 'romemory/v1', course: 'C', topics: [{ id: '1', title: 'T' }], exams: [{ name: 'F', date: null, topic_ids: ['2'] }] }),
    );
    expect(!r.ok && r.errors[0]).toContain('unknown topic "2"');
  });

  it('tells course and practice packs apart', () => {
    const p = parseAnyPack(JSON.stringify({ schema: 'romemory/practice-v1', course: 'C', exam: 'Final', questions: [{ question: 'q', answer: 'a' }] }));
    expect(p.ok && p.kind).toBe('practice');
    expect((parseAnyPack(pack([])) as { kind?: string }).kind).toBe('course');
  });
});

describe('cloze', () => {
  it('splits text into plain text and hidden ranges', () => {
    const { plain, ranges } = splitCloze('Area of a {{circle}} is {{πr²}}.');
    expect(plain).toBe('Area of a circle is πr².');
    expect(ranges.map(([s, e]) => plain.slice(s, e))).toEqual(['circle', 'πr²']);
  });

  it('keys cards by front, or by cloze text', () => {
    expect(cardKey({ type: 'basic', front: ' q ', back: 'a' })).toBe('q');
    expect(cardKey({ type: 'cloze', text: 'a {{b}}' })).toBe('a {{b}}');
  });
});

describe('packs from before the rename', () => {
  it('still parse, as the current schema', () => {
    const course = parseAnyPack(JSON.stringify({ schema: 'course-autopilot/v1', course: 'C', topics: [{ id: '1', title: 'T' }] }));
    expect(course.ok && course.kind === 'course' && course.pack.schema).toBe('romemory/v1');
    const practice = parseAnyPack(
      JSON.stringify({ schema: 'course-autopilot/practice-v1', course: 'C', exam: 'Final', questions: [{ question: 'q', answer: 'a' }] }),
    );
    expect(practice.ok && practice.kind).toBe('practice');
  });
});
