import type { PluginRem, RNPlugin } from '@remnote/plugin-sdk';
import { analyzeCourse, buildReport, type CardSnapshot, type CourseStat, type TopicSnapshot } from './analysis';
import { ROOT_FOLDER } from './build';
import { getExamDates, getExamFolderIds, getGeneralFolderIds, readSchedulerDate, setExamDates, setGeneralFolder, writeSchedulerDate } from './examDates';
import { syncCourses } from './sync';

/**
 * Knowledge Tracker: reads the review history of every card in Courses/<course>/<exam>/<topic>.
 *
 * SDK calls (all on plugins.remnote.com): rem.findByName, findOne, getChildrenRem, getDescendants,
 * getCards, isFolder (types only, verified), richText.toString, Card.{_id, type, repetitionHistory,
 * timesWrongInRow, nextRepetitionTime}, createRem, setText, setParent, setIsDocument, setFontSize,
 * remove, richText.parseFromMarkdown, storage.getSynced/setSynced/setSession.
 */

export const PROGRESS_DOC = 'Study Progress';
/** Session-storage key the dashboard pane watches: set after every background refresh. */
export const LAST_SCAN_KEY = 'last-scan-at';

export type CourseRef = { remId: string; name: string };
export { getExamDates, setExamDates };

const text = async (plugin: RNPlugin, rem: PluginRem) => (rem.text ? (await plugin.richText.toString(rem.text)).trim() : '');

export async function listCourses(plugin: RNPlugin): Promise<CourseRef[]> {
  const root = await plugin.rem.findByName([ROOT_FOLDER], null);
  if (!root) return [];
  const out: CourseRef[] = [];
  for (const c of await root.getChildrenRem()) {
    const name = await text(plugin, c);
    if (name) out.push({ remId: c._id, name });
  }
  return out;
}

/** The course's exam folders: folders, or folders the builder recorded. Never Study Progress or a stray doc. */
async function examFolders(plugin: RNPlugin, courseRem: PluginRem): Promise<{ rem: PluginRem; name: string }[]> {
  const known = await getExamFolderIds(plugin);
  const out: { rem: PluginRem; name: string }[] = [];
  for (const child of await courseRem.getChildrenRem()) {
    const name = await text(plugin, child);
    if (!name || name === PROGRESS_DOC) continue;
    const isFolder = known.has(child._id) || (await (child as any).isFolder?.().catch(() => false));
    if (isFolder) out.push({ rem: child, name });
  }
  return out;
}

async function topicSnapshot(plugin: RNPlugin, topicRem: PluginRem, folder: string): Promise<TopicSnapshot | null> {
  const title = await text(plugin, topicRem);
  if (!title) return null;
  const rems = [topicRem, ...(await topicRem.getDescendants())];
  const perRem = await Promise.all(
    rems.map(async (rem) => {
      const remCards = await rem.getCards();
      if (!remCards.length) return [] as CardSnapshot[];
      const [front, back] = await Promise.all([text(plugin, rem), rem.backText ? plugin.richText.toString(rem.backText) : Promise.resolve('')]);
      return remCards.map(
        (card): CardSnapshot => ({
          cardId: card._id,
          remId: rem._id,
          front,
          back: back.trim() || undefined,
          reverse: card.type === 'backward',
          history: (card.repetitionHistory ?? []).map((h) => ({ date: h.date, score: h.score })),
          timesWrongInRow: card.timesWrongInRow ?? 0,
          nextDue: card.nextRepetitionTime ?? null,
        }),
      );
    }),
  );
  return { remId: topicRem._id, title, folder, cards: perRem.flat() };
}

/** Walk one course and snapshot every card's review history. */
export async function scanCourse(plugin: RNPlugin, course: CourseRef): Promise<CourseStat> {
  const courseRem = await plugin.rem.findOne(course.remId);
  if (!courseRem) throw new Error(`Course "${course.name}" not found`);
  const folders = await examFolders(plugin, courseRem);

  const topics: TopicSnapshot[] = [];
  const dates = { ...(await getExamDates(plugin, course.remId)) };
  const generalIds = await getGeneralFolderIds(plugin);
  const general = folders.filter((f) => generalIds.has(f.rem._id)).map((f) => f.name);
  for (const f of folders) {
    // A date set in RemNote's own Exam Scheduler wins over the plugin's copy.
    const inRemNote = generalIds.has(f.rem._id) ? null : await readSchedulerDate(f.rem);
    if (inRemNote) dates[f.name] = inRemNote;
    const snaps = await Promise.all((await f.rem.getChildrenRem()).map((t) => topicSnapshot(plugin, t, f.name)));
    for (const s of snaps) if (s) topics.push(s);
  }
  return analyzeCourse(course.name, topics, dates, Date.now(), { general });
}

/**
 * Switch a folder between "for an exam" and "general knowledge". Going general clears its exam date,
 * here and in RemNote's Exam Scheduler, so nothing counts down.
 */
export async function setFolderGeneral(plugin: RNPlugin, course: CourseRef, folderName: string, general: boolean): Promise<void> {
  const folder = await plugin.rem.findByName([folderName], course.remId);
  if (!folder) throw new Error(`Folder "${folderName}" not found in ${course.name}`);
  await setGeneralFolder(plugin, folder._id, general);
  if (general) {
    await setExamDates(plugin, course.remId, { [folderName]: null });
    await writeSchedulerDate(plugin, folder, null);
  }
}

/** Set an exam's date in the plugin and in RemNote's Exam Scheduler. Returns whether RemNote took it. */
export async function saveExamDate(plugin: RNPlugin, course: CourseRef, exam: string, date: string | null): Promise<boolean> {
  await setExamDates(plugin, course.remId, { [exam]: date });
  const folder = await plugin.rem.findByName([exam], course.remId);
  return folder ? writeSchedulerDate(plugin, folder, date) : false;
}

/**
 * Write Courses/<course>/Study Progress, the doc Claude reads through RemNote's connector.
 * Updates in place: headings are matched by title, a line is only rewritten when its text changed,
 * and only extra Rem are removed. So RemNote's history and Claude's reads see small, stable edits.
 */
export async function writeProgressDoc(plugin: RNPlugin, course: CourseRef, stat: CourseStat): Promise<string> {
  let doc = await plugin.rem.findByName([PROGRESS_DOC], course.remId);
  if (!doc) {
    doc = await plugin.rem.createRem();
    if (!doc) throw new Error('Could not create the Study Progress doc');
    await doc.setText([PROGRESS_DOC]);
    await doc.setParent(course.remId);
    await doc.setIsDocument(true);
  }

  const sections = buildReport(stat);
  const heads = await doc.getChildrenRem();
  const headTitles = await Promise.all(heads.map((h) => text(plugin, h)));
  const wanted = new Set(sections.map((s) => s.title));

  for (const [i, h] of heads.entries()) if (!wanted.has(headTitles[i])) await h.remove();

  for (const [pos, section] of sections.entries()) {
    let head = heads.find((_, i) => headTitles[i] === section.title);
    if (!head) {
      head = await plugin.rem.createRem();
      if (!head) continue;
      await head.setText([section.title]);
      await head.setFontSize('H2');
    }
    await head.setParent(doc._id, pos);

    const lines = await head.getChildrenRem();
    for (const [i, line] of section.lines.entries()) {
      const existing = lines[i];
      if (existing) {
        if ((await text(plugin, existing)) !== line.trim()) await existing.setText(await plugin.richText.parseFromMarkdown(line));
      } else {
        const rem = await plugin.rem.createRem();
        if (!rem) continue;
        await rem.setText(await plugin.richText.parseFromMarkdown(line));
        await rem.setParent(head._id);
      }
    }
    for (const extra of lines.slice(section.lines.length)) await extra.remove();
  }
  return doc._id;
}

let running: Promise<void> | null = null;

/** Rescan every course, rewrite its Study Progress doc, and send it to the dashboard. One run at a time. */
export function refreshAllProgress(plugin: RNPlugin): Promise<void> {
  if (running) return running;
  running = (async () => {
    try {
      const items: { course: CourseRef; stat: CourseStat }[] = [];
      for (const course of await listCourses(plugin)) {
        const stat = await scanCourse(plugin, course);
        items.push({ course, stat });
        if (stat.topics.some((t) => t.cards.length)) await writeProgressDoc(plugin, course, stat);
      }
      // The dashboard website; a server that isn't running only records a failed sync.
      if (items.length) await syncCourses(plugin, items);
      await plugin.storage.setSession(LAST_SCAN_KEY, Date.now());
    } finally {
      running = null;
    }
  })();
  return running;
}
