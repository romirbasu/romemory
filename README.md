<p align="center">
  <img src="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/brand/banner.png" alt="Romemory: flashcards from Claude, and a memory model that knows what you're about to forget" width="900">
</p>

**Romemory** is a RemNote plugin that turns what you study with Claude into real RemNote flashcards, then
tells you how much of it you'll actually remember, on exam day or months from now, and exactly what to
review today to keep it.

- **Know where you stand.** A memory model replays every answer you've given and estimates the share of
  your cards you'd remember right now. Before an exam it also projects exam day: if you stop now, and if you keep to the plan.
- **Know what to do today.** A daily plan, in cards and minutes, weakest topics first, paced so every card
  is seen before the exam.
- **Fix what keeps failing.** It finds the cards you keep missing and hands them to Claude to explain or rewrite.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/screenshots/dashboard-dark.png">
  <img src="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/screenshots/dashboard-light.png" alt="The Romemory dashboard for a Linear Algebra midterm: 80% readiness now, 71% on exam day if you stop, 95% if you keep to the plan, and today's plan of 40 cards in about 7 minutes">
</picture>

## How it works

1. **Claude writes your course.** Copy one prompt into the Claude project you already use for a class.
   Claude replies with your topics, summaries, your weak spots and 5–10 flashcards per topic. Paste the reply back
   and press **Build**: Romemory creates a doc per topic, organized by exam, with real RemNote cards.
2. **You review in RemNote, as usual.** Nothing changes about how you study.
3. **Romemory does the math.** After every review session it rescans your cards, updates your dashboard,
   and writes a Study Progress doc that Claude reads, so your next chat with Claude starts from your weak spots.

## Features

### Readiness and exam-day projection

Readiness is the share of an exam's cards you'd likely remember right now, estimated from your own answer
history with the FSRS-5 memory model. Romemory also simulates the days until the exam twice: once with no
more reviews, once following the daily plan. It's the difference between "I think I'm fine" and
"I'll remember 71% if I stop now, 95% if I do 7 minutes a day".

### Today's plan

The reviews RemNote has due, plus just enough new cards that every card is seen before the exam, weakest topics
first, with a time estimate. No exam? It switches to a steady pace instead.

### Topics weakest first, and the cards you keep missing

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/screenshots/topics-dark.png">
  <img src="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/screenshots/topics-light.png" alt="Topics sorted by recall, with solid, shaky and weak cards, a 3-day trend, and this week's reviews and study rhythm">
</picture>

Every topic shows how many of its cards are solid, shaky or weak, where it was 3 days ago, and what's due.
Alongside: this week's progress and your study streak.

<img align="right" width="300" src="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/screenshots/missed-light.png" alt="Cards you keep missing: When is A diagonalizable? missed 4 of 5">

**Cards you keep missing** lists the exact flashcards that trip you up. Cards that fail again and again
(4 or more lapses, or 3 wrong in a row) are usually badly written, not hard: **Cards to rewrite** gives each a
one-click prompt so Claude can split or reword it.

**Start a tutor session** copies a ready-made prompt with your most-missed cards and those topics' notes:
Claude explains the idea behind each miss, then quizzes you, harder when you're right and easier when you're not.

**Practice exams.** Claude writes a mock exam aimed at your weakest topics. Each question becomes a card,
and Romemory scores your first try.

<br clear="right">

### General knowledge, with no exam at all

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/screenshots/general-dark.png">
  <img src="https://raw.githubusercontent.com/romirbasu/romemory/main/assets/screenshots/general-light.png" alt="A general-knowledge course, Python data structures and algorithms: 73% retention and a steady daily pace">
</picture>

Not everything is for a test. Learning Python data structures for interviews, or a language for fun? Pick
**General knowledge** when you add a course: no date and no countdown, just **retention** and a steady daily
pace that keeps it in long-term memory. Any exam folder can be switched to general once the exam is over.

### Every kind of flashcard

Claude picks the card type that fits each fact, and Romemory makes real RemNote cards: **basic**,
**two-way**, **concept** (a term and its meaning), **cloze** (a formula with the key part hidden) and
**multi-line** (the steps of a method). Rebuilding is safe: it only adds what's missing and never touches your own notes.

### Claude in the loop

After every review session Romemory rewrites `Courses / <course> / Study Progress`: your readiness,
today's plan, your weakest topics, the cards you keep missing and the ones worth rewriting. With RemNote's
connector, your Claude project reads it at the start of each chat and teaches to your weak spots, and it can add
or fix flashcards straight in your topic docs.

## Under the hood

- **A real memory model.** Recall is estimated with [FSRS-5](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm),
  the model behind modern spaced-repetition schedulers: each answer updates a card's memory stability, and recall
  decays as `R = (1 + 19/81 · t/S)^-0.5`.
- **Written in C++, running in your browser.** Scoring, projections, the daily plan and the readiness replay are a
  C++17 engine compiled to WebAssembly with Emscripten. It scores 600 cards in about 3.4 ms. An identical
  TypeScript engine takes over if WebAssembly can't load.
- **Tested against itself.** The C++ engine is checked against 400 cases computed by the TypeScript engine
  (2,280 checks), and the WebAssembly build against both, plus 50+ unit tests.

## Install

**From RemNote's plugin store** (once it's approved): **Settings → Plugins → Explore**, and search for *Romemory*.

The sidebar works on its own: add courses, your readiness and today's plan, exam dates, and the Claude buttons.
The **full dashboard** opens in your browser and needs a small server on your own computer. One-time setup,
with [Node.js](https://nodejs.org) 18 or later:

```powershell
git clone https://github.com/romirbasu/romemory
cd romemory
npm install
npm run build
npm run serve
```

The dashboard is then at **http://localhost:8080/dashboard/**. To start the server by itself, hidden,
every time you sign in:

- **Windows:** `powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1`
  (undo with `scripts\windows\uninstall-startup.ps1`)
- **macOS:** follow the two lines at the top of `scripts/macos/com.romemory.plugin.plist`

**Before it's in the store,** the same server also serves the plugin: in RemNote, **Settings → Plugins → Build →
Develop from localhost**, and enter `http://localhost:8080`.

## Using it

1. Open the sidebar with **Alt+Shift+C** (Option+Shift+C on a Mac), or the command **Romemory: Open**.
2. **Add course**: choose **For an exam** or **General knowledge**, copy the prompt into Claude, paste the reply back.
   A big course comes in parts of up to 12 topics.
3. Review your cards as usual. Open the dashboard with **Alt+Shift+D** (Option+Shift+D), **Open dashboard** in
   the sidebar, or a bookmark. It updates when RemNote starts, when you open the sidebar, and after every review session.
4. Optional, **Link Claude** (in the sidebar): copy the project instructions into your Claude project. In the
   RemNote desktop app, turn on **Settings → Desktop App → MCP Server** (Read and write) and add it to the Claude
   desktop app. On claude.ai in a browser, use **Copy for Claude** instead.

## Privacy

Romemory only reads and writes inside your `Courses` folder, and only reads the `Romemory Inbox` doc: its
RemNote permissions are limited to those two places. Its only network request goes to the server on your own
computer (`http://localhost:8080`), which keeps your stats in `data/store.json` and listens only on your computer.
Other websites can't read them. Nothing is uploaded anywhere, and there are no accounts or analytics. Claude only
sees what you paste into it, or what you let it read through RemNote's own connector.

## For developers

```powershell
npm install
npm run dev        # the plugin with hot reload on http://localhost:8080
npm test           # unit tests: scoring, memory model, plan, packs, prompts, C++ parity
npm run test:cpp   # the C++ engine's own tests (any C++17 compiler)
npm run build      # PluginZip.zip for RemNote's store, plus the dashboard
```

`npm run dev` and `npm run serve` both use port 8080, so stop one before starting the other.

The compiled engine (`public/engine/autopilot_engine.mjs` and `.wasm`) is committed, so building needs no C++
tools. To change the C++, install [Emscripten](https://emscripten.org/docs/getting_started/downloads.html), then
`npm run build:wasm`. A guided tour of the C++ code is in [cpp/README.md](cpp/README.md).

- `src/widgets/`: the sidebar (`romemory.tsx`) and the plugin entry (`index.tsx`)
- `src/lib/`: the logic, no UI. `engine.ts` (C++ or TypeScript engine), `analysis.ts` (scoring, the Study
  Progress report), `memory.ts`, `plan.ts`, `build.ts` (the builder), `tracker.ts` (reading reviews),
  `coursePack.ts` (the formats Claude writes), `prompts.ts` (everything copied to Claude)
- `cpp/`: the C++ engine
- `src/dashboard/` and `src/web/`: the dashboard website (design brief in `DESIGN.md`)
- `scripts/serve-plugin.mjs`: the local server (plugin, dashboard, sync API), no dependencies
- `claude/`: the prompts, readable on GitHub; a test fails if they drift from `prompts.ts`
- `sample/`: test packs; `test-pack-all-card-types.json` builds a throwaway course with every card type

Build notes are in [NOTES.md](NOTES.md) and store submission notes in [SUBMISSION.md](SUBMISSION.md).

Built on RemNote's [React plugin template](https://github.com/remnoteio/remnote-plugin-template-react) (MIT).
Source Serif 4 is bundled under the SIL Open Font License (`assets/fonts/OFL.txt`). Romemory is an independent
project, not made by or affiliated with RemNote or Anthropic.
