import type { PluginRem, RNPlugin } from '@remnote/plugin-sdk';
import { analyzeCourse, buildReport, type CardSnapshot, type CourseStat, type TopicSnapshot } from './analysis';
import { ROOT_FOLDER } from './build';
import { syncCourses } from './dashboard';

/**
 * Knowledge Tracker: reads the review history of every card in Courses/<course>/<exam>/<topic>.
 *
 * SDK calls (all on plugins.remnote.com): rem.findByName, getChildrenRem, getDescendants, getCards,
 * richText.toString, Card.{_id, remId, type, repetitionHistory, timesWrongInRow, nextRepetitionTime},
 * rem.createRem, setText, setParent, setIsDocument, setFontSize, remove, richText.parseFromMarkdown,
 * storage.getSynced/setSynced.
 */

export const PROGRESS_DOC = 'Study Progress';
const EXAM_DATES_KEY = 'exam-dates';

export type CourseRef = { remId: string; name: string };
type ExamDates = Record<string, Record<string, string | null>>; // courseRemId -> exam -> YYYY-MM-DD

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

export async function getExamDates(plugin: RNPlugin, courseRemId: string) {
  const all = (await plugin.storage.getSynced<ExamDates>(EXAM_DATES_KEY)) ?? {};
  return all[courseRemId] ?? {};
}

export async function setExamDates(plugin: RNPlugin, courseRemId: string, dates: Record<string, string | null>) {
  const all = (await plugin.storage.getSynced<ExamDates>(EXAM_DATES_KEY)) ?? {};
  all[courseRemId] = { ...(all[courseRemId] ?? {}), ...dates };
  await plugin.storage.setSynced(EXAM_DATES_KEY, all);
}

/** Walk one course and snapshot every card's review history. */
export async function scanCourse(plugin: RNPlugin, course: CourseRef): Promise<CourseStat> {
  const courseRem = await plugin.rem.findOne(course.remId);
  if (!courseRem) throw new Error(`Course "${course.name}" not found`);
  const topics: TopicSnapshot[] = [];

  for (const folder of await courseRem.getChildrenRem()) {
    const folderName = await text(plugin, folder);
    if (!folderName || folderName === PROGRESS_DOC) continue;
    for (const topicRem of await folder.getChildrenRem()) {
      const title = await text(plugin, topicRem);
      if (!title) continue;
      const cards: CardSnapshot[] = [];
      for (const rem of [topicRem, ...(await topicRem.getDescendants())]) {
        const remCards = await rem.getCards();
        if (!remCards.length) continue;
        const front = await text(plugin, rem);
        for (const card of remCards) {
          cards.push({
            cardId: card._id,
            remId: rem._id,
            front,
            reverse: card.type === 'backward',
            history: (card.repetitionHistory ?? []).map((h) => ({ date: h.date, score: h.score })),
            timesWrongInRow: card.timesWrongInRow ?? 0,
            nextDue: card.nextRepetitionTime ?? null,
          });
        }
      }
      topics.push({ remId: topicRem._id, title, folder: folderName, cards });
    }
  }

  return analyzeCourse(course.name, topics, await getExamDates(plugin, course.remId));
}

/** Rewrite Courses/<course>/Study Progress, the doc Claude reads through RemNote's connector. */
export async function writeProgressDoc(plugin: RNPlugin, course: CourseRef, stat: CourseStat): Promise<string> {
  let doc = await plugin.rem.findByName([PROGRESS_DOC], course.remId);
  if (!doc) {
    doc = await plugin.rem.createRem();
    if (!doc) throw new Error('Could not create the Study Progress doc');
    await doc.setText([PROGRESS_DOC]);
    await doc.setParent(course.remId);
    await doc.setIsDocument(true);
  }
  for (const child of await doc.getChildrenRem()) await child.remove();

  for (const section of buildReport(stat)) {
    const head = await plugin.rem.createRem();
    if (!head) continue;
    await head.setText([section.title]);
    await head.setParent(doc._id);
    await head.setFontSize('H2');
    for (const line of section.lines) {
      const rem = await plugin.rem.createRem();
      if (!rem) continue;
      await rem.setText(await plugin.richText.parseFromMarkdown(line));
      await rem.setParent(head._id);
    }
  }
  return doc._id;
}

let running: Promise<void> | null = null;

/**
 * Rescan every course, rewrite its Study Progress doc, and send it to the local dashboard.
 * One run at a time. A dashboard that isn't running only records a failed sync; it never stops the doc update.
 */
export function refreshAllProgress(plugin: RNPlugin, opts: { doc?: boolean; dashboard?: boolean } = {}): Promise<void> {
  const { doc = true, dashboard = true } = opts;
  if (running) return running;
  running = (async () => {
    try {
      const items: { course: CourseRef; stat: CourseStat }[] = [];
      for (const course of await listCourses(plugin)) {
        const stat = await scanCourse(plugin, course);
        items.push({ course, stat });
        if (doc && stat.topics.some((t) => t.cards.length)) await writeProgressDoc(plugin, course, stat);
      }
      if (dashboard && items.length) await syncCourses(plugin, items).catch((e) => console.warn('[course-autopilot] dashboard sync failed', e));
    } finally {
      running = null;
    }
  })();
  return running;
}
