# Course Autopilot

A RemNote plugin that turns the Claude project you already use for a class into a RemNote course,
shows how ready you are for each exam, and feeds your progress back to Claude.

## What it does

- **Add course.** Copy a prompt into your Claude project. Claude writes the course as a "Course Pack"
  (topics, summaries, your weak spots and flashcards). Paste the reply back and press **Build**.
  The plugin creates `Courses / <course> / <exam> / <one doc per topic>`. Each topic doc has
  **Summary**, **From Claude** (what your project knows about you), **My Notes** (left empty for you)
  and **Flashcards**, as real RemNote cards: basic, two-way, concept, cloze and multi-line.
  Exam dates also go into RemNote's Exam Scheduler. Building again is safe: it only fills in what's missing.
- **Dashboard** (a website on your own computer, `http://localhost:8080/dashboard/`). For each exam:
  - **Readiness:** the share of cards you'd likely remember now, from a memory model that replays your answers
  - **Exam-day projection:** if you stop now, and if you keep to the plan
  - **Today's plan:** cards and minutes, weakest topics first, paced so every card is seen before the exam
  - Readiness over time, topics weakest first, the cards you keep missing, this week's progress, your review rhythm
  - **Cards to rewrite:** cards that keep failing, with a one-click prompt for Claude
  - **Practice exams:** Claude writes a mock exam aimed at your weak topics, and the plugin scores your first try
  - **All courses** at a glance
- **Claude in the loop.** After each review session the plugin updates `Courses / <course> / Study Progress`.
  With RemNote's connector your Claude project reads it at the start of a chat and teaches to your weak spots.
  **Start a tutor session** copies a ready-made prompt with your most-missed cards and their notes.

## Install

Once it's approved in RemNote's plugin store: **Settings → Plugins → Explore**, search for
*Course Autopilot*, or open https://www.remnote.com/plugins/course_autopilot. Nothing else is needed.

The dashboard website always needs the local server below, which also serves the plugin until it's in the store.
Until then, run it from this folder (Windows, macOS or Linux). Install [Node.js](https://nodejs.org) 18 or later first.

```powershell
git clone https://github.com/romirbasu/course-autopilot
cd course-autopilot
npm install
npm run build
npm run serve
```

Then in RemNote: **Settings → Plugins → Build → Develop from localhost**, and enter `http://localhost:8080`.
The dashboard is at **http://localhost:8080/dashboard/**; bookmark it.

`npm run serve` has to keep running for RemNote to load the plugin. To start it automatically, hidden,
every time you sign in:

- **Windows:** `powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1`
  (undo with `scripts\windows\uninstall-startup.ps1`).
- **macOS:** follow the two lines at the top of `scripts/macos/com.courseautopilot.plugin.plist`.

After you change the plugin, run `npm run build` again and reload RemNote (Ctrl+R / Cmd+R).

## Using it

1. Open the sidebar with **Alt+Shift+C** (Option+Shift+C on a Mac), or the command **Course Autopilot: Open**.
2. **Add course**, follow the three steps. A big course comes in parts of up to 12 topics.
3. Review your cards as usual. Open the dashboard in your browser with **Open dashboard** in the
   sidebar, **Alt+Shift+D** (Option+Shift+D on a Mac), or the bookmark. The plugin sends it fresh
   stats when RemNote starts, when you open the sidebar, and after every review session.
4. Optional, **Link Claude** (in the sidebar):
   - Copy the project instructions into your Claude project on claude.ai.
   - In the RemNote desktop app, turn on **Settings → Desktop App → MCP Server** (Read and write) and
     add it to the Claude desktop app. RemNote's connector only works between the two desktop apps;
     on claude.ai in a browser, use **Copy for Claude** instead.

## Privacy

The plugin only reads and writes inside your `Courses` folder and reads the `Course Autopilot Inbox` doc;
its permissions are limited to those two places. Its only network request goes to the local server on
your own computer (`http://localhost:8080/api/sync`), which saves your stats in `data/store.json` and
listens only on this computer. Other websites can't read them: the server only answers reads from its
own dashboard page. Nothing is uploaded anywhere. Claude only sees what you paste into it, or what you let it read
through RemNote's own connector.

## C++ engine

The number-crunching runs in C++ compiled to WebAssembly (`cpp/`): card scoring, the memory model,
exam-day projections, today's plan, and the readiness replay. TypeScript handles everything that talks
to RemNote (reading cards, building docs and cards) and the UI, because WebAssembly can't call the
RemNote SDK. TypeScript also has an identical copy of the engine as a fallback, so the plugin still
works if the WebAssembly fails to load. The dashboard footer says which engine is running.

The compiled files (`public/engine/autopilot_engine.mjs` and `.wasm`) are committed, so `npm run build`
doesn't need any C++ tools. You only need them to change the C++.

**Test the C++ natively** (any C++17 compiler: g++ from MinGW or MSYS2 on Windows, clang on macOS):

```powershell
npm run test:cpp
```

This checks the C++ against 400 cases the TypeScript engine computed (`cpp/tests/golden.txt`, made
by `npm run golden`).

**Compile it to WebAssembly** with Emscripten. Install it once (Windows, PowerShell):

```powershell
git clone https://github.com/emscripten-core/emsdk.git $HOME\emsdk
cd $HOME\emsdk
.\emsdk install latest
.\emsdk activate latest --permanent
```

Open a new terminal (on macOS/Linux, run `./emsdk install latest && ./emsdk activate latest` and
`source ./emsdk_env.sh` instead), then in this folder:

```powershell
npm run build:wasm   # writes public/engine/autopilot_engine.mjs + .wasm
npm test             # now also compares the WebAssembly engine with the TypeScript one
npm run build
```

A tour of the C++ code for learning is in [cpp/README.md](cpp/README.md).

## Development

```powershell
npm install
npm run dev      # serves the plugin with hot reload on http://localhost:8080
npm test         # unit tests (scoring, memory model, plan, Course Pack parsing, prompts, C++ parity)
npm run test:cpp # the C++ engine's own tests
npm run check-types
npm run build    # creates PluginZip.zip for RemNote's plugin store
```

`npm run dev` and `npm run serve` both use port 8080, so stop one before starting the other.
New files in `src/widgets/` need a dev-server restart.

Layout:

- `src/widgets/`: the sidebar (`course_autopilot.tsx`) and the plugin entry (`index.tsx`).
- `cpp/`: the C++ engine (WebAssembly): scoring, the memory model, the plan, the readiness replay.
- `src/lib/`: the logic, with no UI.
  - `engine.ts`: picks the C++ engine or the TypeScript fallback
  - `analysis.ts`: scoring and the Study Progress report
  - `memory.ts`: the recall model (TypeScript copy)
  - `plan.ts`: today's plan
  - `build.ts`: the builder
  - `tracker.ts`: reading reviews
  - `coursePack.ts`: the Course Pack and Practice Pack formats
  - `prompts.ts`: everything copied to Claude
- `src/dashboard/` + `src/web/`: the dashboard website (design brief in `DESIGN.md`), built by
  `webpack.web.config.js` into `dist-web/`.
- `scripts/serve-plugin.mjs`: the local server (plugin files, the dashboard, and the sync API).
- `claude/`: the prompts, readable on GitHub. `npm run prompts` rewrites them from `prompts.ts`, and a test fails if they drift.
- `sample/`: test packs. `test-pack-all-card-types.json` builds a small throwaway course with every card type.

Build notes and the SDK calls checked against plugins.remnote.com are in [NOTES.md](NOTES.md).
Store submission notes are in [SUBMISSION.md](SUBMISSION.md).

Built on RemNote's [React plugin template](https://github.com/remnoteio/remnote-plugin-template-react) (MIT).
Source Serif 4 is bundled under the SIL Open Font License (`assets/fonts/OFL.txt`).
