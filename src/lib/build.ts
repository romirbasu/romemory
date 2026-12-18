import { BuiltInPowerupCodes, SetRemType, type PluginRem, type RNPlugin } from '@remnote/plugin-sdk';
import { cardKey, splitCloze, type CoursePack, type Flashcard, type PracticePack, type Topic } from './coursePack';
import { rememberExamFolder, setExamDates, setGeneralFolder, writeSchedulerDate } from './examDates';

/**
 * Build a Course Pack inside RemNote:
 *   Courses / <course> / <exam> / "<id> <title>" (document)
 *     Summary · From Claude · My Notes · Flashcards
 * Topics on no exam (a general-knowledge course has no exams at all) go in a "Topics" folder,
 * which the tracker treats as general knowledge: retention and a steady pace, no countdown.
 *
 * Safe to re-run and to run several packs for the same course: every folder, doc and section is
 * found by name before it is created; Summary / From Claude are only filled when empty; cards are
 * only added if no card with the same front (or cloze text) exists; My Notes is never touched.
 *
 * SDK calls (checked on plugins.remnote.com unless noted):
 *   rem.findByName, rem.createRem, rem.createTreeWithMarkdown (RemNamespace)
 *   setText, setBackText, setParent, setIsDocument, setFontSize, setType, setPracticeDirection,
 *   setIsCardItem, addPowerup, getChildrenRem (Rem)
 *   richText.text().value, richText.applyTextFormatToRange, richText.parseFromMarkdown, richText.toString
 *   setIsFolder: SDK 0.0.46 types only, verified at runtime (NOTES.md)
 */

export const ROOT_FOLDER = 'Courses';
/** The folder for topics that are on no exam. Older builds called it "Unassigned"; that one is reused. */
export const GENERAL_FOLDER = 'Topics';
const LEGACY_GENERAL_FOLDER = 'Unassigned';

export type BuildReport = {
  courseRemId: string;
  topicsCreated: number;
  topicsUpdated: number;
  cardsAdded: number;
  remCreated: number;
  ms: number;
  examFolders: { name: string; date: string | null; remId: string; inScheduler: boolean; general: boolean }[];
};

type Log = (line: string) => void;

/** Find-or-create helpers shared by the course and practice builders. */
function helpers(plugin: RNPlugin) {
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
  const existingKeys = async (parent: PluginRem) => {
    const keys = new Set<string>();
    for (const c of await parent.getChildrenRem()) {
      if (c.text) keys.add((await plugin.richText.toString(c.text)).trim());
    }
    return keys;
  };
  return { findOrCreate, folder, section, existingKeys, created: () => remCreated, bump: (n = 1) => (remCreated += n) };
}

/** Create one flashcard of any type under `parent`. Returns how many Rem it made. */
export async function createCard(plugin: RNPlugin, card: Flashcard, parent: PluginRem): Promise<number> {
  const rem = await plugin.rem.createRem();
  if (!rem) throw new Error('Could not create a flashcard');
  let made = 1;
  // parseFromMarkdown + setText/setBackText: no clash with RemNote's >> :: {{ }} card syntax.
  const md = (s: string) => plugin.richText.parseFromMarkdown(s);

  switch (card.type) {
    case 'cloze': {
      const { plain, ranges } = splitCloze(card.text ?? '');
      let rt = await plugin.richText.text(plain).value();
      for (const [start, end] of ranges) rt = await plugin.richText.applyTextFormatToRange(rt, start, end, 'cloze');
      await rem.setText(rt);
      break;
    }
    case 'multiline': {
      await rem.setText(await md(card.front ?? ''));
      await rem.addPowerup(BuiltInPowerupCodes.MultiLineCard);
      await rem.setParent(parent._id);
      for (const item of card.items ?? []) {
        const child = await plugin.rem.createRem();
        if (!child) continue;
        await child.setText(await md(item));
        await child.setParent(rem._id);
        await child.setIsCardItem(true);
        made++;
      }
      return made;
    }
    default: {
      await rem.setText(await md(card.front ?? ''));
      await rem.setBackText(await md(card.back ?? ''));
      if (card.type === 'concept') await rem.setType(SetRemType.CONCEPT);
      if (card.type === 'both') await rem.setPracticeDirection('both');
    }
  }
  await rem.setParent(parent._id);
  return made;
}

/** Each topic lives in one exam folder: the earliest exam that lists it (by date, then pack order). */
export function homeExam(pack: CoursePack, t: Topic): string {
  const byDate = [...pack.exams].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  return byDate.find((e) => e.topic_ids.includes(t.id))?.name ?? GENERAL_FOLDER;
}

export async function buildCourse(plugin: RNPlugin, pack: CoursePack, log: Log): Promise<BuildReport> {
  const t0 = Date.now();
  const h = helpers(plugin);

  const root = await h.folder(ROOT_FOLDER, null);
  const course = await h.folder(pack.course, root);
  log(`Course folder: ${ROOT_FOLDER} / ${pack.course}`);

  const examFolders = new Map<string, PluginRem>();
  let topicsCreated = 0;
  let topicsUpdated = 0;
  let cardsAdded = 0;

  for (const [i, t] of pack.topics.entries()) {
    const home = homeExam(pack, t);
    if (!examFolders.has(home)) {
      const general = home === GENERAL_FOLDER && !pack.exams.some((e) => e.name === GENERAL_FOLDER);
      const legacy = general ? await plugin.rem.findByName([LEGACY_GENERAL_FOLDER], course._id) : undefined;
      const f = legacy ?? (await h.folder(home, course));
      await rememberExamFolder(plugin, f._id);
      if (general) await setGeneralFolder(plugin, f._id, true);
      examFolders.set(home, f);
    }
    const parent = examFolders.get(home)!;

    const [doc, created] = await h.findOrCreate(`${t.id} ${t.title}`, parent);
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
        h.bump();
      }
      topicsCreated++;
    } else topicsUpdated++;

    const fill = async (markdown: string, sec: PluginRem) => {
      if (!markdown.trim()) return;
      if ((await sec.getChildrenRem()).length > 0) return; // already filled on an earlier build
      h.bump((await plugin.rem.createTreeWithMarkdown(markdown, sec._id)).length);
    };
    await fill(t.summary, await h.section('Summary', doc));
    await fill(t.from_claude, await h.section('From Claude', doc));
    await h.section('My Notes', doc);
    const cardsSection = await h.section('Flashcards', doc);

    const existing = await h.existingKeys(cardsSection);
    for (const card of t.flashcards) {
      const key = cardKey(card);
      if (existing.has(key) || (card.type === 'cloze' && existing.has(splitCloze(key).plain))) continue;
      h.bump(await createCard(plugin, card, cardsSection));
      existing.add(key);
      cardsAdded++;
    }
    log(`[${i + 1}/${pack.topics.length}] ${t.id} ${t.title}${created ? '' : ' (updated)'}`);
  }

  // Exam dates: the plugin's storage (for the tracker) and RemNote's Exam Scheduler.
  await setExamDates(plugin, course._id, Object.fromEntries(pack.exams.map((e) => [e.name, e.date])));
  const folders: BuildReport['examFolders'] = [];
  for (const [name, rem] of examFolders) {
    const exam = pack.exams.find((e) => e.name === name);
    const date = exam?.date ?? null;
    const inScheduler = date ? await writeSchedulerDate(plugin, rem, date) : false;
    folders.push({ name, date, remId: rem._id, inScheduler, general: !exam });
  }

  return {
    courseRemId: course._id,
    topicsCreated,
    topicsUpdated,
    cardsAdded,
    remCreated: h.created(),
    ms: Date.now() - t0,
    examFolders: folders,
  };
}

/**
 * Build a Practice Pack as "Courses / <course> / <exam> / Practice exam <n>": one card per question.
 * The tracker picks it up like a topic and reports the first-try score.
 */
export async function buildPractice(plugin: RNPlugin, pack: PracticePack, log: Log): Promise<{ docRemId: string; title: string; questions: number }> {
  const h = helpers(plugin);
  const root = await h.folder(ROOT_FOLDER, null);
  const course = await h.folder(pack.course, root);
  const exam = await h.folder(pack.exam, course);
  await rememberExamFolder(plugin, exam._id);

  let n = 1;
  while (await plugin.rem.findByName([`Practice exam ${n}`], exam._id)) n++;
  const title = `Practice exam ${n}`;
  const [doc] = await h.findOrCreate(title, exam);
  await doc.setIsDocument(true);
  await plugin.rem.createSingleRemWithMarkdown(
    `*${pack.questions.length} questions written by Claude for the ${pack.exam}, weighted to your weak topics. Answer each one on paper first, then flip it.*`,
    doc._id,
  );
  for (const [i, q] of pack.questions.entries()) {
    await createCard(plugin, { type: 'basic', front: `Q${i + 1}. ${q.question}`, back: q.answer }, doc);
    log(`Question ${i + 1}/${pack.questions.length}`);
  }
  return { docRemId: doc._id, title, questions: pack.questions.length };
}
