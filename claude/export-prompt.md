# Export to RemNote: prompt for your Claude project

Open your course's Claude project, start a **new chat inside it**, and paste everything below the line.
Claude fills in the course name and exam date from the project; it asks if it doesn't know them.
Then copy each JSON block Claude gives you into Course Autopilot → "Or paste a Course Pack" →
Review → Build.

---

Export this course to RemNote as a Course Pack for the Course Autopilot plugin.

- Course name: use the course's official name from this project, exactly the same in every part.
- Exam: my **Final**. Use its date from this project. If you don't know the date, ask me before writing anything.

Use everything you know from this project: the syllabus, lecture notes, my questions, what I got wrong, and where I'm weak. The goal is studying for this exam.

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
  "exams": [{ "name": "Final", "date": "<YYYY-MM-DD>", "topic_ids": ["<every topic id in this part>"] }]
}
```

**Rules**
1. Cover every topic that's on the exam, in course order.
2. Give 5–10 flashcards per topic. Weight them toward the formulas, theorems and problem types that are most likely on the exam, and toward my weak spots. Pick the card type that fits each fact:
   - **cloze** for a formula or key fact inside a sentence (hide only the part to remember),
   - **concept** for a term and its definition,
   - **multiline** for steps of a method or a list to recall in order,
   - **basic** for everything else, like "when do you use…?" or a short problem. Use **both** instead of basic only if recalling it backwards is useful too.
   Keep each front a single question and each answer short.
3. Write math in plain Unicode (x², ∂f/∂x, ∇f, ∫∫_D, θ, ≤, →), **not** LaTeX `$…$`.
4. Never write the character sequences `>>`, `<<`, `<>`, `::`, `;;`, `{{` or `}}` inside summary or from_claude, because RemNote treats them as flashcard syntax. Double braces belong only in the text of a cloze card.
5. Unknown dates are `null`. Don't guess. If a topic's content comes only from its title, set `"starter": true`.
6. Use `\n` for line breaks inside strings, and make sure the JSON is valid.
7. **If there are more than 12 topics, split the output into parts of at most 12 topics.** Send Part 1 now and wait for me to say "next" before each further part. Every part is a complete pack: the same `course`, the same exam name and date, and `topic_ids` listing only the topics in that part.
