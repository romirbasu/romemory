# Course Autopilot

A RemNote plugin that turns the Claude project you already use for a class into a RemNote course,
then tracks how your reviews are going and feeds that back to Claude.

## What it does

- **Add course.** Copy a prompt into your Claude project. Claude writes the course as a "Course Pack"
  (topics, summaries, your weak spots and flashcards). Paste the reply back and press **Build**.
  The plugin creates `Courses / <course> / <exam> / <one doc per topic>`, and each topic doc has:
  - **Summary**
  - **From Claude:** what your project knows about you
  - **My Notes:** left empty for you
  - **Flashcards:** real RemNote cards

  Building again is safe: it only fills in what's missing.
- **Dashboard.** A separate website that runs on your own computer (`dashboard/`). It shows readiness
  per exam and how it changed day by day, topics weakest first, the cards you keep missing, and your
  review rhythm, all from your RemNote review history. The plugin sends it a fresh snapshot after
  every review session; RemNote itself only keeps a small Dashboard tab with the sync status and
  exam dates.
- **Study Progress for Claude.** After each review session the plugin rewrites
  `Courses / <course> / Study Progress`. With RemNote's connector, your Claude project reads it at the
  start of a chat and teaches to your weak spots. Without the connector, **Copy for Claude** gives the
  same report to paste.

## Setup

1. Install the plugin in RemNote. For now, run it in development mode (below).
2. In the plugin, open **Add course** and follow the three steps.
3. Optional: open **Link Claude**. It has two parts:
   - Copy the project instructions into your Claude project on claude.ai.
   - In the RemNote desktop app, turn on **Settings → Desktop App → MCP Server** (Read and write) and
     add it to the Claude desktop app.

   RemNote's connector only works between the two desktop apps.

## Dashboard

```bash
cd course-autopilot/dashboard
npm install
npm start
```

Then open http://localhost:4000. In RemNote, open Course Autopilot's **Dashboard** tab: it syncs
when you open it and after every review session. If your RemNote can't reach the dashboard, use
**Sync not working? → Copy data for the dashboard** in the plugin and **Paste data** on the website.

To keep it running without a terminal, a macOS login item can start it:
`~/Library/LaunchAgents/com.courseautopilot.dashboard.plist` (runs `node dashboard/server.mjs` at login and
restarts it if it stops; logs to `dashboard/data/server.log`). Turn it off with
`launchctl bootout gui/$(id -u)/com.courseautopilot.dashboard`. After changing the website, run
`npm run build` in `dashboard/`; after changing `server.mjs`, run
`launchctl kickstart -k gui/$(id -u)/com.courseautopilot.dashboard`.

`npm run demo` adds a made-up course to try the page; `npm run demo -- --remove` deletes it.
`npm run dev` serves the website with hot reload on :5173 (keep `npm run server` running for the API).

## Privacy

The plugin has no API key and sends data to one place only: the dashboard server on your own
computer (`http://127.0.0.1:4000`), which listens only on this machine and saves to
`dashboard/data/store.json`. Nothing is uploaded anywhere. Your course and review data otherwise
stay in your RemNote. Claude only sees what you paste into it, or what you let it read through
RemNote's own connector.

## Development

```bash
npm install
npm run dev     # serves the plugin on http://localhost:8080
```

In RemNote: **Settings → Plugins → Build → Develop from localhost**. The build notes and the SDK
calls checked against plugins.remnote.com are in [NOTES.md](NOTES.md). The prompts Claude uses are
in [`claude/`](claude) and `src/lib/prompts.ts`.

```bash
npm run build   # creates PluginZip.zip to upload to RemNote
```

Built on RemNote's [React plugin template](https://github.com/remnoteio/remnote-plugin-template-react) (MIT).

## Hosting (no dev server)

RemNote only loads development plugins from an `http://localhost` address. The dashboard server
(`dashboard/server.mjs`) also serves the built plugin on http://localhost:8080, so with its login item
running, RemNote keeps the plugin without a terminal. After changing the plugin, run `npm run build`
here and press Cmd+R in RemNote.

`render.yaml` also publishes the build as a static site ((a Render static site)).
RemNote won't load a plugin from there; it's kept for sharing the build and for a later store submission.
