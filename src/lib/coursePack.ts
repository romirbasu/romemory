import { z } from 'zod';

/**
 * Course Pack: the contract between the Claude-side "Export to RemNote" prompt and this plugin.
 * Practice Pack: a mock exam Claude writes for one exam.
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected a date like 2027-03-04')
  .nullable();

export const CARD_TYPES = ['basic', 'both', 'concept', 'cloze', 'multiline'] as const;
export type CardType = (typeof CARD_TYPES)[number];

/**
 * One flashcard. Old packs only have { front, back }, which is a basic card.
 * - basic: front → back. both: also back → front. concept: a term and its meaning (both ways, concept styling).
 * - cloze: `text` with the hidden parts in {{double braces}}.
 * - multiline: `front` with `items`, a list to recall.
 */
export const FlashcardSchema = z
  .object({
    type: z.enum(CARD_TYPES).default('basic'),
    front: z.string().optional(),
    back: z.string().optional(),
    text: z.string().optional(),
    items: z.array(z.string().min(1)).optional(),
  })
  .superRefine((c, ctx) => {
    const need = (field: 'front' | 'back' | 'text', why: string) => {
      if (!c[field]?.trim()) ctx.addIssue({ code: 'custom', path: [field], message: `${why} needs "${field}"` });
    };
    if (c.type === 'cloze') {
      need('text', 'a cloze card');
      if (c.text && !/\{\{[^{}]+\}\}/.test(c.text))
        ctx.addIssue({ code: 'custom', path: ['text'], message: 'a cloze card needs at least one {{hidden part}}' });
    } else if (c.type === 'multiline') {
      need('front', 'a multiline card');
      if (!c.items?.length) ctx.addIssue({ code: 'custom', path: ['items'], message: 'a multiline card needs a non-empty "items" list' });
    } else {
      need('front', `a ${c.type} card`);
      need('back', `a ${c.type} card`);
    }
  });

export const TopicSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  week: z.number().int().positive().nullable().optional(),
  date_covered: isoDate.optional(),
  summary: z.string().default(''),
  /** What the Claude project has on this topic (markdown). Goes in "From Claude"; "My Notes" stays empty for the student. */
  from_claude: z.string().default(''),
  flashcards: z.array(FlashcardSchema).default([]),
  starter: z.boolean().default(false),
});

export const ExamSchema = z.object({
  name: z.string().min(1),
  date: isoDate,
  topic_ids: z.array(z.string()),
});

export const COURSE_SCHEMA = 'romemory/v1';
export const PRACTICE_SCHEMA = 'romemory/practice-v1';
/** The names packs had before the plugin was renamed. Still accepted, so prompts already in a Claude chat keep working. */
const LEGACY_COURSE_SCHEMA = 'course-autopilot/v1';
const LEGACY_PRACTICE_SCHEMA = 'course-autopilot/practice-v1';

export const CoursePackSchema = z
  .object({
    schema: z.union([z.literal(COURSE_SCHEMA), z.literal(LEGACY_COURSE_SCHEMA)]).transform(() => COURSE_SCHEMA),
    course: z.string().min(1),
    term: z.string().optional(),
    topics: z.array(TopicSchema).min(1),
    exams: z.array(ExamSchema).default([]),
  })
  .superRefine((pack, ctx) => {
    const ids = new Set<string>();
    pack.topics.forEach((t, i) => {
      if (ids.has(t.id)) {
        ctx.addIssue({ code: 'custom', path: ['topics', i, 'id'], message: `duplicate topic id "${t.id}"` });
      }
      ids.add(t.id);
    });
    pack.exams.forEach((e, i) =>
      e.topic_ids.forEach((id, j) => {
        if (!ids.has(id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['exams', i, 'topic_ids', j],
            message: `exam "${e.name}" refers to unknown topic "${id}"`,
          });
        }
      }),
    );
  });

export const PracticeQuestionSchema = z.object({
  topic_id: z.string().optional(),
  question: z.string().min(1),
  answer: z.string().min(1),
});

export const PracticePackSchema = z.object({
  schema: z.union([z.literal(PRACTICE_SCHEMA), z.literal(LEGACY_PRACTICE_SCHEMA)]).transform(() => PRACTICE_SCHEMA),
  course: z.string().min(1),
  exam: z.string().min(1),
  questions: z.array(PracticeQuestionSchema).min(1),
});

export type CoursePack = z.infer<typeof CoursePackSchema>;
export type PracticePack = z.infer<typeof PracticePackSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Exam = z.infer<typeof ExamSchema>;
export type Flashcard = z.infer<typeof FlashcardSchema>;

export type AnyPack = { kind: 'course'; pack: CoursePack } | { kind: 'practice'; pack: PracticePack };
export type ParseResult = { ok: true; pack: CoursePack } | { ok: false; errors: string[] };
export type AnyParseResult = ({ ok: true } & AnyPack) | { ok: false; errors: string[] };

/** The text that identifies a card, used to skip cards that already exist. */
export const cardKey = (c: Flashcard) => (c.type === 'cloze' ? (c.text ?? '') : (c.front ?? '')).trim();

const issues = (e: z.ZodError) => e.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`);

function parseJson(raw: string): { ok: true; data: unknown } | { ok: false; errors: string[] } {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  try {
    return { ok: true, data: JSON.parse(text) };
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
}

/** Strip an optional ```json fence and parse + validate a Course Pack. Errors name the bad field. */
export function parseCoursePack(raw: string): ParseResult {
  const json = parseJson(raw);
  if (!json.ok) return json;
  const res = CoursePackSchema.safeParse(json.data);
  return res.success ? { ok: true, pack: res.data } : { ok: false, errors: issues(res.error) };
}

/** Parse either a Course Pack or a Practice Pack, chosen by its "schema" field. */
export function parseAnyPack(raw: string): AnyParseResult {
  const json = parseJson(raw);
  if (!json.ok) return json;
  const schema = (json.data as { schema?: unknown } | null)?.schema;
  if (schema === PRACTICE_SCHEMA || schema === LEGACY_PRACTICE_SCHEMA) {
    const res = PracticePackSchema.safeParse(json.data);
    return res.success ? { ok: true, kind: 'practice', pack: res.data } : { ok: false, errors: issues(res.error) };
  }
  const res = CoursePackSchema.safeParse(json.data);
  return res.success ? { ok: true, kind: 'course', pack: res.data } : { ok: false, errors: issues(res.error) };
}

/** Split "Area of {{a circle}} is {{πr²}}" into plain text and the character ranges to hide. */
export function splitCloze(text: string): { plain: string; ranges: [number, number][] } {
  let plain = '';
  const ranges: [number, number][] = [];
  const re = /\{\{([^{}]+)\}\}/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    plain += text.slice(last, m.index);
    ranges.push([plain.length, plain.length + m[1].length]);
    plain += m[1];
    last = m.index + m[0].length;
  }
  plain += text.slice(last);
  return { plain, ranges };
}
