import type { PluginRem, RNPlugin } from '@remnote/plugin-sdk';
import type { CoursePack, Topic } from './coursePack';

/**
 * Build a Course Pack inside RemNote:
 *   Courses / <course> / <exam> / "<id> <title>" (document)
 *     Summary · From Claude · My Notes · Flashcards
 *
 * Safe to re-run and to run several packs for the same course: every folder, doc and section is
 * found by name before it is created; Summary / From Claude are only filled when empty; cards are
 * only added if no card with the same front exists; My Notes is never touched.
 *
 * SDK calls (checked on plugins.remnote.com unless noted):
 *   rem.findByName, rem.createRem, rem.createTreeWithMarkdown (RemNamespace)
 *   setText, setParent, setIsDocument, setFontSize, setBackText, getChildrenRem (Rem)
 *   richText.parseFromMarkdown, richText.toString (RichTextNamespace)
 *   setIsFolder: SDK 0.0.46 types only, verified at runtime (NOTES.md)
 */

export const ROOT_FOLDER = 'Courses';
const UNASSIGNED = 'Unassigned';

export type BuildReport = {
  courseRemId: string;
  topicsCreated: number;
  topicsUpdated: number;
  cardsAdded: number;
  remCreated: number;
  ms: number;
  examFolders: { name: string; date: string | null; remId: string }[];
};

type Log = (line: string) => void;

export async function buildCourse(plugin: RNPlugin, pack: CoursePack, log: Log): Promise<BuildReport> {
  const t0 = Date.now();
  let remCreated = 0;

  const findOrCreate = async (name: string, parent: PluginRem | null): Promise<[PluginRem, boolean]> => {
    const existing = await plugin.rem.findByName([name], parent ? parent._id : null);
    if (existing) return [existing, false];
    const rem = await plugin.rem.createRem();
    if (!rem) throw new Error(`Could not create "${name}" (check the plugin's permissions)`);
    await rem.setText([name]);
    await rem.setParent(parent ? parent._id : null);
    remCreated++;
    return [rem, true];
  };
  const folder = async (name: string, parent: PluginRem | null) => {
    const [rem, created] = await findOrCreate(name, parent);
    if (created) await (rem as any).setIsFolder(true);
    return rem;
  };
  const section = async (name: string, parent: PluginRem) => {
    const [rem, created] = await findOrCreate(name, parent);
    if (created) await rem.setFontSize('H2');
    return rem;
  };
  const addMarkdown = async (markdown: string, parent: PluginRem) => {
    if (!markdown.trim()) return;
    if ((await parent.getChildrenRem()).length > 0) return; // already filled on an earlier build
    const rems = await plugin.rem.createTreeWithMarkdown(markdown, parent._id);
    remCreated += rems.length;
  };

  const root = await folder(ROOT_FOLDER, null);
  const course = await folder(pack.course, root);
  log(`Course folder: ${ROOT_FOLDER} / ${pack.course}`);

  // Each topic lives in exactly one exam folder: the earliest exam that lists it (by date, then
  // pack order). For a cumulative final, set the exam date on the course folder instead.
  const examsByDate = [...pack.exams].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  const examFolders = new Map<string, PluginRem>();
  const homeOf = (t: Topic) => examsByDate.find((e) => e.topic_ids.includes(t.id))?.name ?? UNASSIGNED;

  let topicsCreated = 0;
  let topicsUpdated = 0;
  let cardsAdded = 0;

  for (const [i, t] of pack.topics.entries()) {
    const home = homeOf(t);
    if (!examFolders.has(home)) examFolders.set(home, await folder(home, course));
    const parent = examFolders.get(home)!;

    const [doc, created] = await findOrCreate(`${t.id} ${t.title}`, parent);
    if (created) {
      await doc.setIsDocument(true);
      const exams = pack.exams.filter((e) => e.topic_ids.includes(t.id)).map((e) => e.name);
      const info = [
        t.week ? `Week ${t.week}` : null,
        t.date_covered ? `covered ${t.date_covered}` : null,
        exams.length ? `on: ${exams.join(', ')}` : null,
        t.starter ? 'starter content (from the topic title only)' : null,
      ].filter(Boolean);
      if (info.length) {
        await plugin.rem.createSingleRemWithMarkdown(`*${info.join(' · ')}*`, doc._id);
        remCreated++;
      }
      topicsCreated++;
    } else topicsUpdated++;

    await addMarkdown(t.summary, await section('Summary', doc));
    await addMarkdown(t.from_claude, await section('From Claude', doc));
    await section('My Notes', doc);
    const cardsSection = await section('Flashcards', doc);

    const existingFronts = new Set<string>();
    for (const c of await cardsSection.getChildrenRem()) {
      if (c.text) existingFronts.add((await plugin.richText.toString(c.text)).trim());
    }
    for (const card of t.flashcards) {
      if (existingFronts.has(card.front.trim())) continue;
      const rem = await plugin.rem.createRem();
      if (!rem) throw new Error('Could not create a flashcard');
      // parseFromMarkdown + setText/setBackText: no clash with RemNote's >> :: {{ }} card syntax.
      await rem.setText(await plugin.richText.parseFromMarkdown(card.front));
      await rem.setBackText(await plugin.richText.parseFromMarkdown(card.back));
      await rem.setParent(cardsSection._id);
      existingFronts.add(card.front.trim());
      remCreated++;
      cardsAdded++;
    }
    log(`[${i + 1}/${pack.topics.length}] ${t.id} ${t.title}${created ? '' : ' (updated)'}`);
  }

  // Remember exam dates for the Knowledge Tracker (key format shared with tracker.ts).
  const datesKey = 'exam-dates';
  const allDates = (await plugin.storage.getSynced<Record<string, Record<string, string | null>>>(datesKey)) ?? {};
  allDates[course._id] = { ...(allDates[course._id] ?? {}), ...Object.fromEntries(pack.exams.map((e) => [e.name, e.date])) };
  await plugin.storage.setSynced(datesKey, allDates);

  return {
    courseRemId: course._id,
    topicsCreated,
    topicsUpdated,
    cardsAdded,
    remCreated,
    ms: Date.now() - t0,
    examFolders: [...examFolders.entries()].map(([name, rem]) => ({
      name,
      date: pack.exams.find((e) => e.name === name)?.date ?? null,
      remId: rem._id,
    })),
  };
}
