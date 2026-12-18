# Export to RemNote: prompt for general knowledge (no exam)

For a subject you want to learn and keep, not one you have an exam in (say, Python data structures
& algorithms). Paste everything below the line into a Claude project or chat about it. Claude asks what
to cover if it has little to go on. The topics go in a "Topics" folder with no exam date, and the
dashboard shows retention and a steady daily pace instead of a countdown. Paste each JSON block Claude
gives you into the Course Autopilot sidebar → Add course → step 3.

---

Export this course to RemNote as a Course Pack for the Course Autopilot plugin.

- Course name: use the course's official name from this project, exactly the same in every part.
- This is general knowledge I want to keep, **not for an exam**: there is no exam and no date. If there's no official course name, use a short clear name for the subject, like "Python data structures & algorithms".

Use everything you know from this project or chat: my notes, what I've asked, what I got wrong, and where I'm weak. If there's little to go on, ask me first what to cover, my level, and how deep to go. The goal is understanding it and remembering it long-term.

**Output format.** Reply with JSON only, in a single ```json code block, matching this shape exactly:

```json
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
  "exams": []
}
```

**Rules**
1. Cover the subject in a sensible learning order, from the basics up.
2. Give 5–10 flashcards per topic. Weight them toward the core ideas and the ones I'd actually use, the classic patterns and mistakes, and my weak spots. Pick the card type that fits each fact:
   - **cloze** for a formula or key fact inside a sentence (hide only the part to remember),
   - **concept** for a term and its definition,
   - **multiline** for steps of a method or a list to recall in order,
   - **basic** for everything else, like "when do you use…?" or a short problem. Use **both** instead of basic only if recalling it backwards is useful too.
   Keep each front a single question and each answer short.
3. Write math in plain Unicode (x², ∂f/∂x, ∇f, ∫∫_D, θ, ≤, →), **not** LaTeX `$…$`.
4. Never write the character sequences `>>`, `<<`, `<>`, `::`, `;;`, `{{` or `}}` inside summary or from_claude, because RemNote treats them as flashcard syntax. Double braces belong only in the text of a cloze card.
5. Unknown dates are `null`. Don't guess. If a topic's content comes only from its title, set `"starter": true`.
6. Use `\n` for line breaks inside strings, and make sure the JSON is valid.
7. **If there are more than 12 topics, split the output into parts of at most 12 topics.** Send Part 1 now and wait for me to say "next" before each further part. Every part is a complete pack: the same `course` and `"exams": []`.
