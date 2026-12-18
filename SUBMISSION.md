# Submitting Romemory to RemNote's plugin store

RemNote reviews every plugin, including unlisted ones, and needs a **public GitHub repo** linked in the
manifest (`repoUrl`). They reply on GitHub or Discord. No review time is published, so submit early and
ask in the RemNote Discord if it's slow. Source: plugins.remnote.com, /advanced/submitting_plugins and
/advanced/unlisted_plugins.

The README is the store page: the build copies it into the plugin, and its images load from GitHub, so they
appear once the repo is public and the work is on `main`.

## Checklist

- [ ] Run the open checks in NOTES.md ("Open items") in RemNote desktop, including the Exam Scheduler probe,
      then remove the **Romemory (dev): Probe exam fields** command from `src/widgets/index.tsx`.
- [ ] Merge the work into `main`.
- [ ] Make `romirbasu/romemory` public (GitHub → Settings → Danger Zone → Change visibility), and check that
      the README's images show.
- [ ] `npm install && npm test && npm run build`, and check the build prints `Manifest: OK`.
- [ ] Bump `version` in `public/manifest.json` and `package.json` if anything changed since.
- [ ] Upload `PluginZip.zip` at https://www.remnote.com/plugins (Developer → Submit), as unlisted first if
      you want testers before a public listing.
- [ ] Install link once approved: https://www.remnote.com/plugins/romemory

## Text for the submission

**What it does.** Romemory turns what a student studies with Claude into a RemNote course: one folder per
exam (or a general-knowledge folder with no exam), one document per topic (summary, notes from Claude, the
student's own notes, flashcards of every RemNote type), and exam dates in RemNote's Exam Scheduler. A memory
model (FSRS-5, in C++ compiled to WebAssembly) replays the student's answers to estimate readiness and
project exam day, and builds a daily plan. The sidebar and an optional local dashboard show weak topics and
cards that keep failing. A "Study Progress" document lets Claude, through RemNote's own MCP connector, teach
to the student's weak spots.

**Permissions.**
- `DescendantsOfName "Courses"`, ReadCreateModifyDelete: the plugin builds and maintains the course
  folders, topic docs and the Study Progress doc there. It deletes only Rem it wrote itself: outdated
  lines of Study Progress.
- `DescendantsOfName "Romemory Inbox"`, Read: Course Packs that Claude writes through RemNote's
  MCP connector land in this doc.

**Network and data.** The plugin's only network request is to a server on the student's own computer
(`http://localhost:8080`, started from this repo), which shows the dashboard website. Nothing goes to a
third party, and there are no accounts, API keys or analytics. Without that server the plugin works fully in
the sidebar; only the website is missing. Claude only sees what the student pastes into it, or what they let
it read through RemNote's own connector.

**Paid features.** It complements, and doesn't replace, RemNote's paid features:
- It sets dates *in* RemNote's Exam Scheduler rather than scheduling cards itself.
- Its readiness estimate is per exam and topic, with exam-day projections, built for the hand-off to Claude,
  not a copy of RemNote's statistics.
- Flashcards come from the student's own Claude project, not from RemNote's AI.

Romemory is an independent project, not made by or affiliated with RemNote or Anthropic.
