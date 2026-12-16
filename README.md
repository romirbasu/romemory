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
- **Tracker.** Readiness per exam, topics sorted weakest first, the cards you keep missing, and your
  activity over the last 7 days, all from your RemNote review history.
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

## Privacy

The plugin makes no network requests and has no API key. Your course and review data stay in your
RemNote. Claude only sees what you paste into it, or what you let it read through RemNote's own
connector.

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

`render.yaml` deploys the built plugin to Render as a static site (free). After it's deployed, point
RemNote's **Develop from localhost** at the site's URL instead of `http://localhost:8080`. Every push
to `main` redeploys, and a RemNote reload picks up the new version.
