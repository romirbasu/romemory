import { z } from 'zod';

/**
 * Course Pack: the contract between the Claude-side "Export to RemNote" skill and this plugin.
 * See remnote-course-autopilot-spec.md §4.1.
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'expected a date like 2027-03-04')
  .nullable();

export const FlashcardSchema = z.object({
  front: z.string().min(1),
  back: z.string().min(1),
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

export const CoursePackSchema = z
  .object({
    schema: z.literal('course-autopilot/v1'),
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
      })
    );
  });

export type CoursePack = z.infer<typeof CoursePackSchema>;
export type Topic = z.infer<typeof TopicSchema>;
export type Exam = z.infer<typeof ExamSchema>;

export type ParseResult = { ok: true; pack: CoursePack } | { ok: false; errors: string[] };

/** Strip an optional ```json fence and parse + validate. Errors name the bad field. */
export function parseCoursePack(raw: string): ParseResult {
  const text = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [`Not valid JSON: ${(e as Error).message}`] };
  }
  const res = CoursePackSchema.safeParse(data);
  if (res.success) return { ok: true, pack: res.data };
  return {
    ok: false,
    errors: res.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  };
}
