# Submitting Course Autopilot to RemNote's plugin store

RemNote reviews every plugin, including unlisted ones, and needs a **public GitHub repo** linked in the
manifest (`repoUrl`). They reply on GitHub or Discord. No review time is published, so submit early and
ask in the RemNote Discord if it's slow. Source: plugins.remnote.com, /advanced/submitting_plugins and
/advanced/unlisted_plugins.

## Checklist

- [ ] Merge the overhaul PR into `main`.
- [ ] Make `romirbasu/course-autopilot` public (GitHub → Settings → Danger Zone → Change visibility).
- [ ] `npm install && npm test && npm run build` and check the build prints `Manifest: OK`.
- [ ] Load `http://localhost:8080` once more in RemNote desktop and run the checks in NOTES.md, "Live test".
- [ ] Bump `version` in `public/manifest.json` and `package.json` if anything changed since.
- [ ] Upload `PluginZip.zip` at https://www.remnote.com/plugins (Developer → Submit), as unlisted first if
      you want testers before a public listing.
- [ ] Install link once approved: https://www.remnote.com/plugins/course_autopilot

## Text for the submission

**What it does.** Course Autopilot turns the Claude project a student already uses for a class into a
RemNote course: one folder per exam, one document per topic (summary, notes from Claude, the student's
own notes, flashcards), and exam dates in RemNote's Exam Scheduler. A dashboard pane then shows exam
readiness, a daily plan, weak topics and cards that keep failing. A "Study Progress" document lets
Claude, through RemNote's own MCP connector, teach to the student's weak spots.

**Permissions.**
- `DescendantsOfName "Courses"`, ReadCreateModifyDelete: the plugin builds and maintains the course
  folders, topic docs and the Study Progress doc there. It deletes only Rem it wrote itself: outdated
  lines of Study Progress.
- `DescendantsOfName "Course Autopilot Inbox"`, Read: Course Packs that Claude writes through RemNote's
  MCP connector land in this doc.

**Network and data.** The plugin's only network request is to a server on the student's own computer
(`http://localhost:8080`, started from this repo), which shows the dashboard website. Nothing goes to a
third party, and there are no API keys. Without that server the plugin works as before; only the
website is missing. Claude only sees what the student pastes into it, or what they let it read through
RemNote's own connector.

**Paid features.** It complements, and doesn't replace, RemNote's paid features:
- It sets dates *in* RemNote's Exam Scheduler rather than scheduling cards itself.
- Its readiness estimate is per exam and course, built for the hand-off to Claude, not a copy of
  RemNote's statistics.
- Flashcards come from the student's own Claude project, not from RemNote's AI.
