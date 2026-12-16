# Course Autopilot: build notes

## Overhaul (2026-12-16), branch `overhaul/in-remnote-dashboard`

What changed, and why:
- **The dashboard moved into RemNote.** It's a popup widget (`src/widgets/dashboard.tsx`). It was a
  pane at first, which crashed RemNote's layout; see "Pane crash" below. The Node server, the Vite website, the
  sync code and the macOS login item are gone, so there's nothing to keep running and it works on
  Windows, macOS and RemNote web. The charts were ported as they were (`src/dashboard/`), and the
  stylesheet is imported as text (`?raw`) and rendered in a `<style>` tag. The theme follows RemNote's
  (`--rn-clr-background-primary` luminance or a `dark` class), and Source Serif 4 is bundled in `public/fonts`.
- **Readiness uses a memory model** (`src/lib/memory.ts`, FSRS-5 default weights). Each card's answers
  are replayed to estimate recall now, on exam day if the student stops, and on exam day if they review
  whenever recall drops to 90%. Topic strength is mean card recall (unreviewed cards count 0); exam
  readiness is mean topic strength. The card statuses (weak, shaky, solid) are unchanged.
- **Today's plan** (`src/lib/plan.ts`): reviews due today, plus `ceil(new / daysLeft)` new cards, weakest
  topics first, at about 10 s per card. With no exam date it's 15 new cards a day.
- **Card types:** basic, both, concept (`setType(SetRemType.CONCEPT)`), cloze (plain text plus
  `richText.applyTextFormatToRange(…, 'cloze')`), and multiline (`addPowerup(MultiLineCard)` plus
  children with `setIsCardItem(true)`). Old packs still parse.
- **Problem cards:** ≥4 lapses or ≥3 wrong in a row. They're listed in the dashboard and in Study
  Progress, with a rewrite prompt.
- **Practice exams:** Practice Packs (`course-autopilot/practice-v1`) are built as
  `<exam>/Practice exam <n>`. The tracker treats them as non-topics and reports the first-try score.
- **Tutor session:** the prompt includes readiness, today's plan, the 10 most-missed cards, and their
  topics' Summary and From Claude text (`src/lib/notes.ts`).
- **Exam dates** are also written to RemNote's Exam Scheduler: Deck powerup, `ExamSchedulerDate` slot,
  in `src/lib/examDates.ts`. A date set in RemNote's own UI wins over the plugin's copy.
- **Fixes:**
  - Study Progress is updated in place instead of deleted and rebuilt.
  - Exam folders are recognised by `isFolder()` or by the ids the builder records (`exam-folder-ids`),
    so a student's own doc in a course folder isn't read as an exam.
  - Card reads run in parallel.
  - The spike widget, the start-up toast and the auto-open are gone.
- **Permissions** narrowed to `DescendantsOfName "Courses"` (ReadCreateModifyDelete) and
  `DescendantsOfName "Course Autopilot Inbox"` (Read). The manifest key is `remName`, not `name`.
- **Tests:** `npm test` (vitest) covers scoring, the memory model, the plan, Course Pack parsing, the
  prompts, and the dashboard's derived series. A test checks `claude/*.md` against `prompts.ts`.
- **Running locally without the store:** `npm run serve` (`scripts/serve-plugin.mjs`, no dependencies)
  serves `dist/` on :8080 with the CORS and private-network headers. There are startup scripts for
  Windows (`scripts/windows/*.ps1`) and macOS (`scripts/macos/*.plist`).

### C++ engine (2026-12-16)
The author asked for the computation in C++ ("as much as possible"), to learn the language.
- **In C++ (`cpp/`):** card scoring and statuses, the memory model, the exam-day projections,
  today's plan, and the readiness replay for the chart.
- **Stays in TypeScript:** the SDK calls, the builder, the report text and the UI, because WebAssembly
  can't call the RemNote SDK.
- **`src/lib/engine.ts`** has one interface with two implementations. `loadEngine()` imports
  `engine/autopilot_engine.mjs` (relative to the plugin's index.html) with a native `import()`, which
  webpack leaves alone thanks to `webpackIgnore`. If that fails, it stays on the TypeScript engine.
- **Proof the two match:**
  - `golden.test.ts` writes 400 cases from TypeScript to `cpp/tests/golden.txt`.
  - `npm run test:cpp` (g++) checks the C++ against them: 2,280/2,280 checks pass.
  - `wasm.test.ts` compares the compiled WebAssembly with TypeScript once it exists.
- **WebAssembly is built** with Emscripten 7.0.5 (emsdk in `~/emsdk`): `autopilot_engine.mjs` (27 KB) and
  `autopilot_engine.wasm` (45 KB) in `public/engine/`, committed.
  - `wasm.test.ts` passes: the WebAssembly engine matches TypeScript to 1e-9.
  - Loaded in Chromium from `http://localhost:8080` the way `loadEngine()` does: 600 card scorings
    took 3.4 ms.
  - `serve-plugin.mjs` serves `.mjs` as text/javascript and `.wasm` as application/wasm; browsers
    refuse modules with the wrong type.
  - Still to check: that RemNote's sandboxed iframe allows the import. If it doesn't, the plugin
    stays on TypeScript, and the dashboard footer shows which engine ran.

### Pane crash (2026-12-16) and the fix
The first live run crashed RemNote's window layout, flooding it with "Cannot parse window string:
(notes~)-((notes~)-50)_(widget~…)_50" and "Too many routing changes in last 1 second" errors.
- **Cause:** a RemNote bug. Its saved window layout can't be read back once it contains a plugin pane
  (`openWidgetInPane`), and the 0.1.0 dashboard was a pane. The step325/remquest plugin documents the
  same error and works around it the same way.
- **Fix:** the dashboard is a `WidgetLocation.Popup` opened with `widget.openPopup`, so the layout is
  never touched. On activation, `removeWidgetPanes` (`src/lib/panes.ts`) rewrites the layout without
  plugin panes, using `getCurrentWindowTree` + `setRemWindowTree`. There's no `closePane` in SDK 0.0.46.
  Covered by `panes.test.ts`.
- **Rule:** never use `openWidgetInPane` in this plugin.

### Dashboard moved to the browser (2026-12-16)
After the popup worked, The author preferred the dashboard in a browser tab: room to scroll, and RemNote stays light.
- **RemNote:** the plugin keeps the sidebar. `refreshAllProgress` (start-up, after review sessions) and
  opening the sidebar post each course's `CourseStat`, plus topic notes for the Claude prompts, to
  `POST /api/sync` (`src/lib/sync.ts`, schema `course-autopilot/sync-v2`).
- **Local server** (`scripts/serve-plugin.mjs`):
  - serves the plugin at `/` and the website at `/dashboard/` (`dist-web/`, from `webpack.web.config.js`)
  - stores stats in `data/store.json`
  - `/api/sync` and the plugin files send open CORS; `GET /api/courses` sends none, so other sites
    can't read the stats
- **Website:** a plain web page, no SDK. It polls every 5 s, loads the C++ engine from `/engine/`, and
  follows the system's light/dark setting. Exam dates and building practice exams stay in RemNote.
- **Alt+Shift+D** tries `window.open`; if the iframe isn't allowed to open tabs, it opens the sidebar,
  which has the link.
- **Checked here:** null-origin preflight and post, a cross-origin read gets no CORS header, a bad
  payload is rejected, path traversal gets a 404, and the website renders with no console errors and
  scrolls. The C++ engine runs in the browser. All of this used throwaway data on another port.

### Live test (to run in RemNote desktop)

Not yet run on the new build. Each check:
1. **Scopes:** the plugin loads with the narrowed scopes, and it can create a missing top-level
   `Courses`. If it can't, go back to `All` and say why in SUBMISSION.md.
2. **Card types:** building `sample/test-pack-all-card-types.json` makes every card type correctly.
   Cloze through `applyTextFormatToRange` and multiline through the `w` powerup are unverified.
3. **Exam date:** set by hand in RemNote's Exam Scheduler on the test exam folder, then
   **Course Autopilot (dev): Probe exam fields** shows the slot format. Then check whether
   `writeSchedulerDate` gets picked up. The current guess writes the epoch-ms string. Remove the probe
   command afterwards; if it doesn't work, write `API_REQUESTS.md`.
4. **Dashboard pane:** opens, follows light and dark mode, loads the font, refreshes after a review session.
5. **Study Progress:** updates in place after a review session.
6. **Scan speed** on the real a real course course (31 topics, 206 cards).

## Earlier notes

Status as of 2026-12-15. The dev plugin loads in the RemNote desktop app. The create and network spikes ran (results below); the exam-date spike hasn't run yet.

## Runtime results (RemNote desktop, SDK 0.0.46)

- **Folders work:** `setIsFolder(true)` succeeds and `isFolder()` returns `true`, so the types-only call is real. `Courses / Spike Course / Midterm 1` were all created as folders.
- **Documents work:** `setIsDocument(true)` → `isDocument() = true`.
- **Flashcards (updated after the round-trip test):** both routes make real cards. In the RemNote UI the `setBackText` Rem shows as a card (→), and `Midterm 1` shows "2 Due". So the 0 from `getCards()` straight after `setBackText` was timing: cards are generated asynchronously. Never use `getCards()` immediately after creating a card to count cards. Originally: a `createSingleRemWithMarkdown('front >> back', parentId)` Rem had **1 card** right away. A `setText` + `setBackText` Rem had **0 cards** when `getCards()` was called straight after. That may mean cards are generated lazily, or setBackText alone isn't enough; unconfirmed. **Decision: create cards with the markdown `>>` route** (one call per card).
- Default practice direction is `forward`.
- **Speed:** 11 Rem in **143 ms**, far under the documented throttle. A full course will be well inside the 30-second budget.
- **Network: the sandbox can reach Claude.** `fetch('https://api.anthropic.com/v1/messages')` from the sandboxed iframe (`requestNative: false`), with `anthropic-dangerous-direct-browser-access: true` and no key, returned **HTTP 401**. So CORS and the sandbox both allow it, and **we don't need native mode**.


## Setup

- Cloned `remnoteio/remnote-plugin-template-react` into `./course-autopilot`. Its `origin` still points at the template repo, so it needs our own remote before shipping.
- **The template's lockfile pins `@remnote/plugin-sdk` 0.0.14**, even though `package.json` says `latest`. I upgraded it to **0.0.46**, the latest on npm (published 2024-08).
- npm 11 blocks install scripts by default. I approved `esbuild` (`npm install-scripts approve esbuild`), because the build can't run without it.
- The template's webpack config copies a `README.md` that the template doesn't include, so the dev build fails. I added a stub README.
- Manifest: id `course_autopilot`, `requestNative: false`, scope `All / ReadCreateModifyDelete` for the spikes. Narrowing it is listed under open questions.
- `npm run dev` serves on http://localhost:8080. `npx tsc --noEmit` passes.

## Loading the dev plugin

You load it from Settings → Plugins → Build → **Develop from localhost** → `http://localhost:8080`, as the Quick Start says.

**The real blocker: an empty `repoUrl` makes the manifest invalid.** RemNote validates the manifest and rejects `"repoUrl": ""` with "Invalid url" / "URL must start with http:// or https://". When the manifest fails to load, RemNote opens the manifest URL in a new tab "for debugging". **The template ships with an empty `repoUrl`, so it fails to load as-is.** I set a placeholder, `https://github.com/your-github-username/course-autopilot`, which needs replacing with the real repo when we ship. `npx remnote-plugin validate` now passes.
- The docs' manifest table says `repoUrl` is required only "if your plugin uses JS", which is every React plugin. The Quick Start instead says to run `npx remnote-plugin init`, which fills it in. I skipped that step.
- Separately, in the Claude app's built-in browser (Chrome 156), `fetch('http://localhost:8080/manifest.json')` from remnote.com throws `Failed to fetch`. That's Chrome's Local Network Access permission, which the embedded pane never prompts for. So use the RemNote desktop app or regular Chrome, not the built-in browser.
- The dev server returned 404 to `OPTIONS` preflights. `webpack.config.js` now answers them with 204 and sends `Access-Control-Allow-Private-Network: true`. That's harmless and helps Chrome's private-network checks.

## SDK calls: verified against plugins.remnote.com

The docs' API reference and CHANGELOG **stop at SDK 0.0.39**, but we're on 0.0.46. "Docs" below means plugins.remnote.com. "Types only" means the call exists in the 0.0.46 `.d.ts` files but has no doc page.

| Need | Call | Source |
|---|---|---|
| Register widget | `plugin.app.registerWidget(name, WidgetLocation.RightSidebar, {dimensions})` | Docs: /advanced/widgets, AppNamespace |
| Toast | `plugin.app.toast(msg)` | Docs: AppNamespace |
| Settings (API key, model) | `plugin.settings.registerStringSetting({id,title,defaultValue})` and `getSetting(id)` | Docs: /advanced/settings |
| Storage | `plugin.storage.getSynced/setSynced` and `useSyncedStorageState` | Docs: /advanced/storage |
| Create Rem | `plugin.rem.createRem()` creates a top-level Rem under `All` scope | Docs: /advanced/rem_api, /advanced/permissions |
| Find Rem | `plugin.rem.findByName(richText, parentId \| null)`, `findOne(id)` | Docs: RemNamespace |
| Markdown | `plugin.rem.createSingleRemWithMarkdown(md, parentId?)`, `createTreeWithMarkdown(md, parentId?)` | Docs: RemNamespace |
| Text / parent | `rem.setText(richText)`, `rem.setParent(parent, pos?)` | Docs: /advanced/rem_api, Rem |
| Document | `rem.setIsDocument(true)`, `rem.isDocument()` | Docs: Rem |
| **Folder** | `rem.setIsFolder(true)`, `rem.isFolder()` | **Types only (0.0.46)**. The spike falls back to `setIsDocument` if it's missing at runtime |
| Headers | `rem.setFontSize('H2')` | Docs: Rem |
| Flashcard | `rem.setText(front)` + `rem.setBackText(back)`. Cards are generated automatically | Docs: /advanced/rem_api "Flashcards", tutorial step 5 |
| Card direction | `rem.setPracticeDirection('forward'\|'backward'\|'both'\|'none')` | Docs: Rem. **The rem_api guide names `setEnableForward/BackwardPractice`, which don't exist in the API reference or types** |
| Count cards | `rem.getCards()` | Docs: /advanced/rem_api |
| Tags / metadata | `rem.addTag(tag)`, `rem.setTagPropertyValue(propId, value)`, powerups through `plugin.app.registerPowerup` | Docs: Rem, /advanced/powerups |
| Open a doc | `plugin.window.openRem(rem)` | Docs: WindowNamespace |
| Batch writes | `plugin.app.transaction(fn)` | Docs: AppNamespace (worth trying for build speed) |

Other details from the docs:
- **Rate limit:** creating 1,000 Rem takes about 25 s (/advanced/rem_api). A 30-topic course at roughly 8 Rem per topic is about 240 Rem, or about 6 s. That fits the 30-second promise.
- The docs name the class `Rem`, but the package exports the type as **`PluginRem`** (`import { type PluginRem as Rem }`).
- In the manifest docs, the example uses scope type `"Plugin"`, while the permissions page calls it `"Powerup"`. They're inconsistent.
- Reading a Rem outside the plugin's scope silently returns `undefined`.

## Spike: exam dates (open question)

- **The Exam Scheduler isn't documented anywhere on plugins.remnote.com.** The docs only list `BuiltInPowerupCodes.Deck = "de"`. The SchedulerNamespace has just `registerCustomScheduler`.
- The SDK 0.0.46 types declare slots on the Deck powerup: `ExamSchedulerDate`, `ExamConfig`, `SavedExamInfo`, `ExamSchedulerCollection`, `ExamSchedulerDesiredStability`, `ExamSchedulerMax{New,Total}CardsPerDay`, `RetrievabilityPeriodStartDate`, `ConsolidationPeriodStartDate` and others.
- In principle, `rem.addPowerup(BuiltInPowerupCodes.Deck)` plus `rem.setPowerupProperty(BuiltInPowerupCodes.Deck, 'ExamSchedulerDate', [value])` could set the date. But **the value format is unknown and undocumented**, and `ExamConfig` and `SavedExamInfo` suggest the real feature keeps more state.
- Plan, using the widget's buttons:
  1. Set an exam date by hand on a test folder in the RemNote UI.
  2. Open it, then click **"2. Read exam fields of open Rem"**. This logs every `de.*` slot, so we learn the format.
  3. Click **"3. Try setting exam date"** on the spike's `Midterm 1` folder, then check whether RemNote's Exam Scheduler UI picks it up.
- If step 3 fails or only half works, fall back to a dashboard instruction ("Set exam date: Mar 4") and add an entry to `API_REQUESTS.md`. That entry is the pitch talking point: "a documented `rem.setExamDate()`".

## Spike: network to api.anthropic.com (open question)

- The docs say sandboxed plugins run in an iframe and should "work identically" to native ones. They don't say whether `fetch` to third-party hosts is allowed. The in-depth tutorial's dictionary plugin calls `fetch`, but its manifest sets `requestNative: true`.
- The Anthropic API supports browser CORS when the request carries the `anthropic-dangerous-direct-browser-access: true` header.
- Button **"4. Network to api.anthropic.com"** sends a request with no key. HTTP 401 means the sandbox can reach the API, so we stay sandboxed. A thrown error means we try `requestNative: true`.

## Spike: create folder + doc + card (ran, see Runtime results)

Button **"1. Create folder + doc + card"** builds:
`Courses / Spike Course (delete me) / Midterm 1 / 12.5 Lines and Planes in Space` (a document) with `Summary` (H2) and its text, `My Notes` (H2), and `Flashcards` (H2) with one `setBackText` card and one markdown `>>` card. It logs `getCards()` counts, the practice direction, whether `isFolder` works, and the total time in ms. **"Clean up spike Rem"** moves the spike course to the trash.

## Open questions (the to-do list lives in ../remnote-course-autopilot-spec.md §7)

- **Round trip:** does a fenced `json` Course Pack written by the RemNote connector's `create_doc`/`append_doc` come back intact when the plugin reads the Inbox doc? Is the doc top-level, so `findByName([...], null)` finds it?
- Exam-date spike (buttons 2 and 3), still not run.

- Minimal scope: does `DescendantsOfName "Courses"` + `ReadCreateModify` work, including when the "Courses" Rem doesn't exist yet? If so, it's better than `All / ReadCreateModifyDelete`.
- Do the spike folders show up in "Documents & Folders"? (`isFolder()` is true.)
- Why did the `setBackText` Rem have 0 cards? Check whether it shows a card later or in the queue. The markdown route works either way.

## Product direction (2026-12-15): "Claude project → RemNote in one click"

You clarified the goal: a Claude project already holds the course context (syllabus, notes, memory), and one click should move it into RemNote. A RemNote plugin **can't read a Claude project**: there's no API for project knowledge or memory. So Claude has to push the content, and RemNote has to receive it.

**Finding: RemNote already has an official Claude connector (MCP).** This session can see it. What it offers, read from its tool schemas without writing anything:
- `create_doc(title, markdown)`, `append_doc(id, markdown)`, `edit_rem`, `tag_rems`, tables and columns.
- Full flashcard syntax in markdown: `>>`, `<<`, `<>`, `::`, `;;`, cloze `{{…}}`, multi-line `===`, multiple choice `>>A)`.
- A `set_exam_dates` skill that refers to a `set_exam_date` tool. That tool **isn't exposed in this session**: its instructions say it "walks them through the setup flow", which suggests it lives in RemNote's own UI.
- No parent argument on `create_doc`, so it can't put docs inside a folder. And there's no folder creation.

**What this means:**
- Docs and cards can go from Claude to RemNote **today**, with no plugin. That's the connector RemNote already ships, so it can't be the whole pitch.
- What the connector can't do is what the plugin is for: the **course structure** (Courses/<course>/<exam> folders, which spike 1 proved), **exam dates** for the whole set, and the **dashboard**.
- Proposed flow:
  1. In the Claude project, "Export to RemNote" makes Claude write a *course pack* (the spec's JSON, plus notes from the project) into a RemNote inbox doc through the connector.
  2. The plugin finds that inbox doc and builds the full semester, with one click inside RemNote.
  3. No API key or copy-paste is needed, and the AI work happens in Claude, where the context lives.
- Adopted in spec v2. The plugin no longer calls Claude and needs no API key; the network spike result is kept in case that changes.

## Round-trip results

**The Claude → RemNote → plugin round trip works end to end.**
1. `sample/round-trip-test-pack.json` was written with the RemNote connector's `create_doc("Course Autopilot Inbox", "```json …```")`.
   - It's stored as **one child Rem** (the code block) of a **top-level** doc. The connector reported `created_rem_count: 1`, and the doc's hierarchy is just itself.
   - It came back byte-for-byte through `read_docs_raw`. The `$…$` math, quotes, `\n`, `>> << {{}} ::`, `²` and `…` all survived, and none of them turned into flashcards.
2. In RemNote desktop, the plugin's **Check inbox** (`rem.findByName(["Course Autopilot Inbox"], null)` → `getChildrenRem()` → `richText.toString(child.text)` → zod) listed the pack. **Review** showed 2 topics, 1 exam, 3 cards, the starter flag, the null date as empty, and exam membership ticked.

**Decision:** the inbox format is a fenced `json` code block, one Rem per pack, appended to the top-level `Course Autopilot Inbox` doc. Built packs are tracked by Rem id in synced storage (`built-pack-rem-ids`).

What's in place:
- `src/lib/coursePack.ts`: zod schema. Errors name the field, e.g. `topics.0.date_covered: expected a date like 2027-03-04`.
- `src/lib/inbox.ts`: inbox scan and the built-pack marker.
- `src/widgets/course_autopilot.tsx`: inbox list, paste fallback, review/edit screen. Build is a placeholder for now.

Dev note: new files in `src/widgets/` need a dev-server restart, because the webpack entry glob runs once at startup.

Still open: the exam-date spike. Plan: fold it into the builder, which tries the Deck `ExamSchedulerDate` slot on each exam folder. Then you check once whether RemNote shows the date.

## Risk checks

### Connector setup for students: big constraint
Source: RemNote help, "Connecting AI Agents to RemNote with MCP" (help.remnote.com/en/articles/16424066).
- The connector is an **MCP server built into the RemNote desktop app**. Turn it on in *Settings > Desktop App > MCP Server* → *Enable MCP server*, choose **Read and write** (needed for us), and click *Copy MCP installation instructions for your agent*. Paste that prompt into the AI app, then restart the AI app.
- **Web apps can't connect.** The help page says claude.ai and chatgpt.com can't use it, because the server only runs locally. It also doesn't work in RemNote's web app or on mobile. **The student needs the Claude desktop app and the RemNote desktop app, with RemNote open.**
- The page doesn't mention Pro.
- The setup prompt contains an access token. Students must not share it or commit it to a repo.
- What the connector can't do (from the help page): no flashcard queue, practising, scheduling or seeing what's due. **So exam scheduling through the connector is out.** The plugin is the only route.
- What this means for us:
  - The README needs a "Setup (2 minutes)" section for both desktop apps.
  - The paste fallback matters more now: it's the path for claude.ai web users.
  - The pitch must not say "one click from claude.ai". Say "from the Claude app".

### Publishing
Sources: /advanced/unlisted_plugins, /advanced/submitting_plugins.
- Even an unlisted plugin is **reviewed and approved by a RemNote team member**. It needs a **public GitHub repo** linked in the manifest. They reply through GitHub or Discord.
- Install link once approved: `https://www.remnote.com/plugins/course_autopilot`.
- I found no published review time. Ask in the RemNote Discord and submit as early as possible.
- Their rules reject plugins that duplicate paid features. We feed the Exam Scheduler and don't replace it, so mention that in the submission.
- The README must say if any data goes to a third party. Ours sends nothing: the plugin makes no network calls.

### Pack size: RemNote splits long text across Rem
- A realistic one-exam pack (12 topics, about 20 KB, written as multi-line JSON) appended with `append_doc` was stored as **2 Rem, split mid-word** ("…Classic: li" | "m (x^2…"). So RemNote caps the text of one Rem. The exact cap is unknown; the debug view in Check inbox now prints chunk lengths.
- Newlines in the JSON became spaces, which is harmless for JSON.
- **Fix:** the inbox reader now treats a run of consecutive children, starting at the one that begins with `{"schema"`, as one pack, and joins them with no separator.
- **Claude skill rule:** one pack per exam, written as single-line JSON. That keeps packs small, so a partial export still lands something useful.
- Output cost is another reason for per-exam packs: a full semester (40+ topics with notes) is about 100 KB, or about 30k output tokens for Claude in one go.

## Knowledge Tracker v1
What it is: a **Tracker** tab in the Course Autopilot widget (now the default tab), plus a
`Courses/<course>/Study Progress` doc that Claude reads through the connector.

- **Data source** (all on plugins.remnote.com): `rem.getDescendants()` + `rem.getCards()` on each
  topic doc. Per card: `repetitionHistory` (date, score), `timesWrongInRow`, `nextRepetitionTime`,
  `type`. The connector can't see any of this, which is why the plugin writes it into a doc.
- **Scoring** (`src/lib/analysis.ts`, pure and tested offline):
  - answers are AGAIN 0, HARD 0.5, GOOD 1, EASY 1.5; other scores (too early, reset, manual) are ignored
  - card status: *new* = no answers; *weak* = last Again or wrong in a row; *shaky* = last Hard, or
    right now with ≥2 misses including one in the last 3; *solid* otherwise
  - topic strength = (solid + 0.5·shaky) / cards; exam readiness = mean topic strength. It's an
    estimate, labelled as one in the UI and the report.
- **Exam dates** are saved in synced storage at build time (key `exam-dates`), and can be set in the
  Tracker. Courses built before this change (the a real course course) need the date set once in the Tracker.
- **Auto-update:** `AppEvents.QueueExit` rewrites every course's Study Progress doc after 2 s, and
  `QueueCompleteCard` does it 60 s after the last card. Runs are serialized. Untested in RemNote.
- **Report safety:** the report goes through `sanitize()` so no `>> << <> :: ;; {{ }}` ends up in it
  (they'd make flashcards). It's written with `parseFromMarkdown` + `setText`, not markdown import.
- **Claude side:** `claude/project-instructions.md` tells the project to read Study Progress at the
  start of each chat, teach to the weak spots, and add or fix cards in the topic docs.
- **Open:** check that this doesn't count as "similar to a paid feature" (RemNote has its own
  statistics). Scan speed on a large course is unmeasured. Each card snapshot is per card, so a
  card with both directions shows up twice (the reverse one is labelled).

## UI pass and in-plugin Claude setup
- New shared UI (`src/components/ui.tsx`): buttons with inline icons (Lucide-style paths), tabs,
  cards and step lists, styled with RemNote's theme variables (`--rn-clr-*`, the same ones the
  official plugins use) with fallbacks. Widgets didn't import `style.css` before, which is why the
  old buttons looked unstyled.
- Three tabs: **Tracker**, **Add course** (1 copy prompt, 2 open Claude, 3 paste reply, then review
  and build; the inbox is still an option), **Link Claude** (copy project instructions, MCP setup
  steps, a link to RemNote's guide).
- The prompt texts live in `src/lib/prompts.ts`. Keep `claude/*.md` in sync with them.
- Copying uses `navigator.clipboard`, falls back to `execCommand('copy')`, and if both fail shows
  the text to copy by hand. A real click copied fine in a local preview; inside RemNote's sandboxed
  iframe it's untested. "Open Claude" is a plain `target=_blank` link to claude.ai/projects; whether
  RemNote desktop opens it in the browser is untested.
- Preview harness: the widget bundled with esbuild against a mocked SDK and mock tracker data
  (scratchpad only, not in the repo).

## Hosting on Render
- Static site from `render.yaml` (Blueprint `course-autopilot`, auto-sync on push to `main`):
  (a Render static site)
- Checked after the first deploy: manifest, index and widget files return 200 with
  `Access-Control-Allow-Origin: *` and `Cache-Control: no-cache`.
- Render's CLI is installed and logged in. Blueprint creation through the CLI only worked after
  GitHub access was granted from Render's dashboard (granting it on GitHub alone wasn't enough).
- **Correction:** RemNote's "Develop from localhost" rejects it: "URL must start with http://localhost"
  (checked in RemNote's web app). The plugin had really been loading from the dev server on :8080,
  and it disappeared when that stopped. The Render site stays as a public copy of the build only.

## Dashboard (local website)
- `dashboard/`: a Node server (`server.mjs`, no dependencies) plus a Vite/React page. The server
  listens on 127.0.0.1 and ::1 port 4000, keeps `data/store.json`, and answers `POST /api/sync`,
  `GET /api/courses`, `GET /api/courses/:id`, `DELETE /api/courses/:id`. CORS is open and it answers
  private/local-network preflights, because the plugin's sandboxed iframe has a `null` origin.
- The plugin now syncs: `src/lib/dashboard.ts` posts the course's `CourseStat` (schema
  `course-autopilot/sync-v1`) after each review session (same trigger as the Study Progress doc),
  and when the Dashboard tab opens. The Tracker tab became a slim **Dashboard** tab: sync status,
  Open dashboard, Sync now, exam dates, the Claude buttons, and a paste fallback.
- Trends need no stored history: every card carries its review history, so the dashboard replays
  `analyzeCourse` at the end of each past day (`dashboard/src/lib/derive.ts`). It imports the
  plugin's own `src/lib/analysis.ts`, so the numbers match the Study Progress doc exactly.
- Checked here: server API, CORS preflight from a `null` origin, IPv4 and IPv6, paste import, a course
  with no reviews, light and dark, hover tooltips, the table view. Demo data only.
- **Not yet checked:** a real sync from RemNote. The plugin is served from Render (https) and calls
  http://127.0.0.1:4000. Chrome treats loopback as secure, so mixed content should be fine, but
  Chrome's Local Network Access rules could block a sandboxed iframe in RemNote's Electron. If it
  does, the paste fallback works, and loading the plugin from a localhost URL would avoid the rule.

## Plugin served locally, always on
- `dashboard/server.mjs` also serves the built plugin (`../dist`) on http://localhost:8080 (RemNote's
  suggested address), with the same CORS and private-network headers as the dev server. A macOS login
  item (`~/Library/LaunchAgents/com.courseautopilot.dashboard.plist`) keeps it running.
- So RemNote keeps the plugin as long as the Mac is on, with no terminal. After a plugin change:
  `npm run build` in `course-autopilot/`, then Cmd+R in RemNote. For live development, `npm run dev`
  needs port 8080: stop the login item first (`launchctl bootout gui/$(id -u)/com.courseautopilot.dashboard`).
- Side effect: the plugin iframe and the dashboard are both on localhost, so the sync no longer
  crosses from a public site to a local one.
- **Confirmed:** with the plugin loaded from localhost:8080, the RemNote desktop app synced the real
  course to the dashboard by itself (a real course: 31 topics, 206 cards). No paste needed.
