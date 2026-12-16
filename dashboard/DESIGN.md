# Dashboard design brief

- **Who:** a student a few days from an exam, checking where they stand between review sessions.
- **Job:** answer three questions at a glance: how ready am I, which topics need work, which cards do I keep missing.
- **Feel:** warm and academic, like a well-kept study notebook. Not a SaaS analytics screen.
- **Type:** Source Serif 4 (bundled, no font CDN) for headings, small-caps labels and the headline numbers;
  the system sans for everything you scan: tables, axes, buttons.
- **Color:** paper and ink. Light: page `#f4efe4`, cards `#fcfaf5`, ink `#1f1b16`. Dark: page `#17140f`,
  cards `#1f1c17`, ink `#efe9dd`. One accent, ink blue (`#3a62a8` / `#7392db`), for readiness and
  interactive marks.
- **Card status colors:** solid moss, shaky ochre, weak brick, not reviewed warm gray. Checked with the
  dataviz palette validator against both card surfaces (light `#2f7a4f #d49b1a #c0463a`, dark
  `#2f8a5c #bb9426 #d14d5c`). Ochre is under 3:1 on light paper, so a status never relies on color:
  every status has its own glyph and a text label, and the chart has a table view.
- **Mode:** follows the system setting, each mode designed on its own.
- **Avoid:** gradients as decoration, glass, emoji, shadows on cards, a number on every point.

## Page

1. Top bar: wordmark, course switcher, sync status, Paste data.
2. Head: course name in serif, exam tabs, exam date and days left.
3. Readiness card: the big number, change since the chart starts, meter, cards reviewed / due / to do.
4. Readiness over time: replayed day by day from the answers in each card's history, with reviews
   per day underneath on the same days, and the days left before the exam shaded.
5. Topics: card mix bar, strength, change over 3 days, due; a row opens its cards, worst first.
6. Rhythm: streak, today's reviews and accuracy, a 15-week review calendar.
7. Cards you keep missing.
