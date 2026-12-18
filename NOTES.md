# Romemory: build notes

Technical notes for whoever works on the plugin: how it's put together, what was verified against
RemNote, and the traps found along the way. The project was called Course Autopilot before it was
renamed; Course Packs with the old `course-autopilot/…` schema names still parse.

## Architecture

- **RemNote side (TypeScript, `src/widgets`, `src/lib`).** The sidebar widget, the builder that turns a
  Course Pack into folders, docs and cards, and the tracker that reads every card's review history.
  Everything that calls the RemNote SDK is TypeScript, because WebAssembly can't call it.
- **Engine (C++17 → WebAssembly, `cpp/`).** Card scoring and statuses, the memory model, exam-day
  projections, today's plan and the readiness replay for the chart. `src/lib/engine.ts` has one interface
  with two implementations: `loadEngine()` imports `engine/autopilot_engine.mjs` with a native `import()`
  (`webpackIgnore`), and falls back to an identical TypeScript engine if that fails. The dashboard footer
  says which one ran.
- **Local server (`scripts/serve-plugin.mjs`, no dependencies).** Serves the plugin at `/`, the dashboard
  website at `/dashboard/`, and the sync API. Stats are kept in `data/store.json` (git-ignored).
- **Dashboard website (`src/dashboard`, `src/web`).** A plain web page with no SDK. It polls
  `/api/courses` every 5 s and follows the system's light or dark setting.
- **Claude side (`claude/`, `src/lib/prompts.ts`).** The prompts the plugin copies. A test fails if the
  readable copies in `claude/` drift from the code; `npm run prompts` rewrites them.

## The model

- **Recall:** FSRS-5 with default weights (`src/lib/memory.ts`, `cpp/src/memory.cpp`). Each card's answers
  are replayed to get its stability; recall is `R = (1 + 19/81 · t/S)^-0.5`. Answers are Again 0, Hard 0.5,
  Good 1, Easy 1.5; RemNote's other scores (too early, reset, manual) are ignored.
- **Strength and readiness:** topic strength is the mean recall of its cards (unreviewed cards count 0);
  exam readiness is the mean topic strength. General-knowledge folders call the same number *retention*.
- **Projections:** on exam morning (09:00), once with no more reviews and once reviewing each card
  whenever its recall drops to 90%.
- **Today's plan:** reviews due by tonight, plus `ceil(new / daysLeft)` new cards (15 a day with no date or
  for general knowledge), weakest topics first, at about 10 s a card.
- **Statuses:** *new* has no answers; *weak* means the last answer was Again or it's wrong in a row; *shaky*
  means the last was Hard, or right now after ≥2 misses including a recent one; *solid* otherwise.
  *Problem cards* have ≥4 lapses or ≥3 wrong in a row.
- **Parity:** `golden.test.ts` writes 400 cases from TypeScript to `cpp/tests/golden.txt`; `npm run test:cpp`
  checks the native C++ against them (2,280 checks); `wasm.test.ts` checks the WebAssembly build matches
  TypeScript to 1e-9. In Chromium, 600 card scorings take about 3.4 ms.

## Course structure

- `Courses / <course> / <exam> / "<id> <title>"` (a document) with **Summary**, **From Claude**, **My Notes**
  and **Flashcards** sections. Topics on no exam go in a **Topics** folder, recorded as general knowledge
  (synced storage `general-folder-ids`). Any folder can be switched between Exam and General in the sidebar.
- Building is idempotent: folders, docs and sections are found by name before they're created; Summary and
  From Claude are filled only when empty; a card is added only if no card with the same front (or cloze
  text) exists; My Notes is never touched.
- Exam folders are recognised by `isFolder()` or by the ids the builder records (`exam-folder-ids`), so a
  student's own doc in a course folder isn't read as an exam. `Study Progress` is always skipped.
- Practice Packs build `<exam>/Practice exam <n>`; the tracker reports the first-try score.

## Verified against RemNote (desktop, SDK 0.0.46)

- `setIsFolder(true)` / `isFolder()` work, though they're only in the 0.0.46 types, not the docs.
- Cards are generated asynchronously: `getCards()` straight after `setBackText` returns 0. Never count cards
  right after creating them.
- Creating Rem is fast (11 Rem in about 140 ms); a course of a few hundred Rem builds in seconds.
- The manifest scope key is `remName`, not `name`, and an empty `repoUrl` makes the manifest invalid.
- **Never open a plugin pane.** RemNote can't read its saved window layout back once it contains one
  (`openWidgetInPane`): it floods "Cannot parse window string" and "Too many routing changes" errors. On
  start-up the plugin removes any plugin panes from the layout (`src/lib/panes.ts`, via
  `getCurrentWindowTree` + `setRemWindowTree`; there's no `closePane`). Covered by `panes.test.ts`.
- Text written into RemNote must not contain `>> << <> :: ;; {{ }}` outside cloze cards, or it turns into
  flashcards: the Study Progress report goes through `sanitize()` and is written with `parseFromMarkdown`.
- RemNote caps the text of one Rem: a ~20 KB pack appended by the connector was split across 2 Rem
  mid-word. The inbox reader joins consecutive children starting at the one that begins with `{"schema"`.
- A sync from the plugin's sandboxed iframe (origin `null`) to the local server works; the server answers
  private-network preflights. `GET /api/courses` sends no CORS header, so other sites can't read stats.

## RemNote's MCP connector (for "Link Claude")

- It's a server built into the RemNote **desktop** app (Settings → Desktop App → MCP Server, Read and write).
  It only works with desktop AI apps; claude.ai in a browser can't reach it, nor can RemNote's web or mobile
  apps. So every Claude hand-off also has a copy-and-paste route.
- It can create docs and cards in markdown, but it can't see the flashcard queue, practice, scheduling or
  what's due. That's why the plugin writes the Study Progress doc for Claude to read.
- Its setup prompt contains an access token, which must never be shared or committed.

## Open items

Still to confirm in RemNote:
1. The narrowed scopes can create a missing top-level `Courses`. If not, go back to `All` and explain why
   in SUBMISSION.md.
2. Cloze cards (`applyTextFormatToRange`) and multi-line cards (`MultiLineCard` powerup) build correctly:
   build `sample/test-pack-all-card-types.json`.
3. **Exam Scheduler date format.** The plugin writes the exam date to the Deck powerup's undocumented
   `ExamSchedulerDate` slot; the value it writes (epoch ms as a string) is a guess. Set a date by hand in
   RemNote's Exam Scheduler, run **Romemory (dev): Probe exam fields**, and fix `schedulerDateValue` in
   `src/lib/examDates.ts`. Then remove the probe command. If RemNote won't take it, keep the date in the
   plugin only and ask RemNote for a documented `setExamDate`.
4. The C++ engine loads inside RemNote's sandboxed iframe (otherwise it quietly uses TypeScript).

## Publishing

- Every plugin, even unlisted, is reviewed by RemNote. It needs a public GitHub repo linked in the manifest.
- Their rules reject plugins that duplicate paid features. Romemory feeds RemNote's Exam Scheduler and
  doesn't replace it, and its statistics are per exam and per topic, with projections.
- The README must say whether data goes to a third party: none does. The plugin's only network request is
  to the local server.
- See SUBMISSION.md for the checklist.
