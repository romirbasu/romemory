// The text the plugin copies for Claude. claude/export-prompt.md, claude/export-prompt-general.md and
// claude/project-instructions.md hold the same text for reading on GitHub; `npm run prompts` rewrites them, and a test checks they match.

import { pct, planLine, problemCards, scoreWord, weakCards, type CardStat, type CourseStat, type ExamStat, type TopicStat } from './analysis';

const EXPORT_TEMPLATE = `Export this course to RemNote as a Course Pack for the Course Autopilot plugin.

- Course name: use the course's official name from this project, exactly the same in every part.
{{GOAL}}

**Output format.** Reply with JSON only, in a single \`\`\`json code block, matching this shape exactly:

\`\`\`json
{
  "schema": "course-autopilot/v1",
  "course": "<course name, identical in every part>",
  "term": "<term, optional>",
  "topics": [
    {
      "id": "<section number like 14.6, or T1, T2… if there are none; unique>",
      "title": "<short topic title>",
      "week": <number or null>,
      "date_covered": "<YYYY-MM-DD or null>",
      "summary": "<3–6 bullet points in markdown: definitions, key formulas, when to use what>",
      "from_claude": "<markdown bullets: what I specifically struggled with, mistakes I made, exam tips from this project; empty string if nothing>",
      "flashcards": [
        { "type": "basic", "front": "<question>", "back": "<answer>" },
        { "type": "cloze", "text": "<one sentence with the part to recall in {{double braces}}>" },
        { "type": "concept", "front": "<term>", "back": "<what it means>" },
        { "type": "multiline", "front": "<what to list, e.g. steps of a method>", "items": ["<item 1>", "<item 2>"] }
      ],
      "starter": false
    }
  ],
  "exams": {{EXAMS}}
}
\`\`\`

**Rules**
1. {{COVER}}
2. Give 5–10 flashcards per topic. {{WEIGHT}} Pick the card type that fits each fact:
   - **cloze** for a formula or key fact inside a sentence (hide only the part to remember),
   - **concept** for a term and its definition,
   - **multiline** for steps of a method or a list to recall in order,
   - **basic** for everything else, like "when do you use…?" or a short problem. Use **both** instead of basic only if recalling it backwards is useful too.
   Keep each front a single question and each answer short.
3. Write math in plain Unicode (x², ∂f/∂x, ∇f, ∫∫_D, θ, ≤, →), **not** LaTeX \`$…$\`.
4. Never write the character sequences \`>>\`, \`<<\`, \`<>\`, \`::\`, \`;;\`, \`{{\` or \`}}\` inside summary or from_claude, because RemNote treats them as flashcard syntax. Double braces belong only in the text of a cloze card.
5. Unknown dates are \`null\`. Don't guess. If a topic's content comes only from its title, set \`"starter": true\`.
6. Use \`\\n\` for line breaks inside strings, and make sure the JSON is valid.
7. **If there are more than 12 topics, split the output into parts of at most 12 topics.** Send Part 1 now and wait for me to say "next" before each further part. {{PARTS}}`;

const EXAM_GOAL = {
  GOAL: "- Exam: my **{{EXAM}}**. Use its date from this project. If you don't know the date, ask me before writing anything.\n\nUse everything you know from this project: the syllabus, lecture notes, my questions, what I got wrong, and where I'm weak. The goal is studying for this exam.",
  EXAMS: '[{ "name": "{{EXAM}}", "date": "<YYYY-MM-DD>", "topic_ids": ["<every topic id in this part>"] }]',
  COVER: "Cover every topic that's on the exam, in course order.",
  WEIGHT: 'Weight them toward the formulas, theorems and problem types that are most likely on the exam, and toward my weak spots.',
  PARTS: 'Every part is a complete pack: the same `course`, the same exam name and date, and `topic_ids` listing only the topics in that part.',
};

const GENERAL_GOAL = {
  GOAL: "- This is general knowledge I want to keep, **not for an exam**: there is no exam and no date. If there's no official course name, use a short clear name for the subject, like \"Python data structures & algorithms\".\n\nUse everything you know from this project or chat: my notes, what I've asked, what I got wrong, and where I'm weak. If there's little to go on, ask me first what to cover, my level, and how deep to go. The goal is understanding it and remembering it long-term.",
  EXAMS: '[]',
  COVER: 'Cover the subject in a sensible learning order, from the basics up.',
  WEIGHT: "Weight them toward the core ideas and the ones I'd actually use, the classic patterns and mistakes, and my weak spots.",
  PARTS: 'Every part is a complete pack: the same `course` and `"exams": []`.',
};

const fillGoal = (goal: Record<string, string>) =>
  Object.entries(goal).reduce((t, [key, value]) => t.split(`{{${key}}}`).join(value), EXPORT_TEMPLATE);

const PROJECT_INSTRUCTIONS = `I study with RemNote, and the Course Autopilot plugin tracks my flashcard reviews.

At the start of each chat about this course, use the RemNote connector to search for the doc
"Study Progress" inside Courses / {{COURSE}} and read it. It lists my readiness for each exam,
today's plan, my weakest topics, the cards I keep missing, the cards worth rewriting and the topics I
haven't reviewed. If you can't reach RemNote, ask me to paste the report from the plugin's
"Copy for Claude" button.

Use it to decide what we do: start with my weakest topics and missed cards, and don't spend time on
what is already solid unless I ask. Tell me in one or two lines what you saw before we start.

When we work through something I got wrong, update RemNote: in that topic's doc under
Courses / {{COURSE}}, add new flashcards (front >> back) to its Flashcards section, or fix a
card that's unclear. Rewrite the cards listed under "Cards to rewrite": split a big card into
smaller ones, or reword a confusing one. Never edit my "My Notes" sections. Don't edit the Study
Progress doc; the plugin rewrites it after every review session.`;

/**
 * The one-off prompt that makes a Claude project write its course as a Course Pack. Pass the exam's
 * name, or null for general knowledge (no exam, no date: the topics go in a "Topics" folder).
 */
export const exportPrompt = (exam: string | null) =>
  exam === null ? fillGoal(GENERAL_GOAL) : fillGoal(EXAM_GOAL).split('{{EXAM}}').join(exam.trim() || 'Final');

/** Standing project instructions: read Study Progress each chat, teach weak spots, fix cards. */
export const projectInstructions = (course: string | null) => PROJECT_INSTRUCTIONS.split('{{COURSE}}').join(course?.trim() || 'this course');

/** Notes for a topic, read from its doc (Summary and From Claude sections). */
export type TopicNotes = { summary: string; fromClaude: string };

const history = (c: CardStat) =>
  c.answers.length
    ? c.answers.map((a) => `${new Date(a.date).toISOString().slice(0, 10)} ${a.answer}`).join(', ')
    : 'never reviewed';

/**
 * A ready-to-send prompt that starts a focused tutoring session: readiness, today's plan, the most
 * missed cards and the notes of their topics.
 */
export function tutorPrompt(stat: CourseStat, exam: ExamStat | null, notes: Map<string, TopicNotes>): string {
  const missed = weakCards(stat, 10).filter(({ topic }) => !exam || topic.folder === exam.name);
  const topics = [...new Map(missed.map(({ topic }) => [topic.remId, topic])).values()];
  const lines = [
    `Let's do a focused tutoring session for ${stat.course}${exam && !exam.general ? `, for my ${exam.name}` : ''}.`,
    '',
    exam
      ? `Where I stand: ${scoreWord(exam)} ${pct(exam.readiness)}${exam.general ? ' (general knowledge, no exam)' : exam.date ? `, exam on ${exam.date} (${exam.daysLeft} days left)` : ''}. Today's plan: ${planLine(exam)}`
      : '',
    '',
    missed.length ? 'The cards I keep missing (from my RemNote reviews):' : "I haven't missed any cards yet. Quiz me on the weakest topics instead.",
    ...missed.map(({ topic, card }) => `- [${topic.title}] ${card.front}${card.back ? ` → ${card.back}` : ''} (missed ${card.lapses} of ${card.reviews})`),
    '',
    ...topics.flatMap((t) => {
      const n = notes.get(t.remId);
      if (!n || (!n.summary && !n.fromClaude)) return [];
      return [`Notes for ${t.title}:`, n.summary, n.fromClaude ? `What you noticed before: ${n.fromClaude}` : '', ''];
    }),
    'How to run it:',
    '1. For each topic above, explain the idea behind the cards I missed in a few lines, with one worked example.',
    '2. Then quiz me one question at a time and wait for my answer. Go harder when I get it right, easier when I miss.',
    '3. At the end, list the flashcards I should add or rewrite. If you can reach RemNote, add them to that topic’s Flashcards section.',
  ];
  return lines.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

/** A prompt asking Claude to rewrite one card that keeps failing. */
export function rewritePrompt(course: string, topic: TopicStat, card: CardStat, notes?: TopicNotes): string {
  return [
    `In ${course}, topic "${topic.title}", I keep failing this flashcard:`,
    '',
    `Front: ${card.front}`,
    card.back ? `Back: ${card.back}` : '',
    `My answers: ${history(card)}.`,
    notes?.summary ? `\nThe topic's summary:\n${notes.summary}` : '',
    '',
    'Figure out why it keeps failing (too big, ambiguous, or I misunderstand the idea) and tell me in one line.',
    'Then give me 1–3 replacement cards, each as "front >> back", small enough to answer in a few seconds.',
    "If you can reach RemNote, put them in that topic's Flashcards section and delete the old card.",
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/** A prompt asking Claude to write a practice exam as a Practice Pack. */
export function practicePrompt(stat: CourseStat, exam: ExamStat): string {
  const weakest = [...exam.topics]
    .filter((t) => t.cards.length)
    .sort((a, b) => (a.strength ?? 0) - (b.strength ?? 0))
    .slice(0, 6)
    .map((t) => `${t.title} (${pct(t.strength)})`);
  const problems = problemCards(stat, 5)
    .filter(({ topic }) => topic.folder === exam.name)
    .map(({ card }) => card.front);
  const ask = exam.general
    ? `Write me a practice quiz for ${stat.course}: the kinds of problems I'd really need to solve, at a solid level.`
    : `Write me a practice exam for my ${exam.name} in ${stat.course}, like the real one: the same kinds of problems, at exam difficulty.`;
  return `${ask}

Weight it toward my weakest topics (from my RemNote reviews): ${weakest.join('; ') || 'no reviews yet, so cover everything evenly'}.${problems.length ? `\nI also keep failing: ${problems.join('; ')}.` : ''}

${exam.general ? 'Use everything in this project or chat, and what I got wrong.' : 'Use everything in this project: past exams, problem sets, the syllabus and what I got wrong.'}

Reply with JSON only, in a single \`\`\`json code block:

\`\`\`json
{
  "schema": "course-autopilot/practice-v1",
  "course": "${stat.course}",
  "exam": "${exam.name}",
  "questions": [{ "topic_id": "<topic id like 14.6, optional>", "question": "<the problem>", "answer": "<a short worked solution and the final answer>" }]
}
\`\`\`

Rules: 8–15 questions. Math in plain Unicode, not LaTeX. Never write >>, <<, ::, ;; or double braces. Use \\n for line breaks inside strings.`;
}

export const CLAUDE_URL = 'https://claude.ai/projects';
export const MCP_HELP_URL = 'https://help.remnote.com/en/articles/16424066';
