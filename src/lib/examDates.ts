import { BuiltInPowerupCodes, type PluginRem, type RNPlugin } from '@remnote/plugin-sdk';

/**
 * Exam dates. The plugin keeps them in synced storage (its own source of truth, used by the
 * tracker) and also writes them to RemNote's Exam Scheduler on the exam folder, through the Deck
 * powerup's ExamSchedulerDate slot. That slot is in the SDK types but undocumented; see NOTES.md
 * for what the live probe found.
 */

const EXAM_DATES_KEY = 'exam-dates';
const EXAM_FOLDERS_KEY = 'exam-folder-ids';
type ExamDates = Record<string, Record<string, string | null>>; // courseRemId -> exam -> YYYY-MM-DD

export async function getExamDates(plugin: RNPlugin, courseRemId: string) {
  const all = (await plugin.storage.getSynced<ExamDates>(EXAM_DATES_KEY)) ?? {};
  return all[courseRemId] ?? {};
}

export async function setExamDates(plugin: RNPlugin, courseRemId: string, dates: Record<string, string | null>) {
  const all = (await plugin.storage.getSynced<ExamDates>(EXAM_DATES_KEY)) ?? {};
  all[courseRemId] = { ...(all[courseRemId] ?? {}), ...dates };
  await plugin.storage.setSynced(EXAM_DATES_KEY, all);
}

/** Exam folders the builder made, so the tracker never mistakes a student's own doc for an exam. */
export async function getExamFolderIds(plugin: RNPlugin): Promise<Set<string>> {
  return new Set((await plugin.storage.getSynced<string[]>(EXAM_FOLDERS_KEY)) ?? []);
}

export async function rememberExamFolder(plugin: RNPlugin, remId: string) {
  const ids = (await plugin.storage.getSynced<string[]>(EXAM_FOLDERS_KEY)) ?? [];
  if (!ids.includes(remId)) await plugin.storage.setSynced(EXAM_FOLDERS_KEY, [...ids, remId]);
}

/**
 * General-knowledge folders: studied for their own sake, with no exam (say, Python data structures).
 * They get retention and a steady daily pace instead of a countdown. Any folder can be switched.
 */
const GENERAL_FOLDERS_KEY = 'general-folder-ids';

export async function getGeneralFolderIds(plugin: RNPlugin): Promise<Set<string>> {
  return new Set((await plugin.storage.getSynced<string[]>(GENERAL_FOLDERS_KEY)) ?? []);
}

export async function setGeneralFolder(plugin: RNPlugin, remId: string, general: boolean) {
  const ids = (await plugin.storage.getSynced<string[]>(GENERAL_FOLDERS_KEY)) ?? [];
  const next = general ? [...new Set([...ids, remId])] : ids.filter((id) => id !== remId);
  if (next.length !== ids.length) await plugin.storage.setSynced(GENERAL_FOLDERS_KEY, next);
}

const DECK = BuiltInPowerupCodes.Deck;

/** Every Deck slot on a Rem, as RemNote stores it. Used to learn the Exam Scheduler's format. */
export async function readDeckSlots(rem: PluginRem): Promise<Record<string, string>> {
  const slots = [
    'ExamSchedulerDate',
    'ExamConfig',
    'SavedExamInfo',
    'ExamSchedulerDesiredStability',
    'ExamSchedulerMaxNewCardsPerDay',
    'ExamSchedulerMaxTotalCardsPerDay',
    'ExamSchedulerCollection',
    'Status',
  ] as const;
  const out: Record<string, string> = { hasDeck: String(await rem.hasPowerup(DECK)) };
  for (const s of slots) {
    try {
      out[s] = await rem.getPowerupProperty(DECK, s);
    } catch (e) {
      out[s] = `error: ${String(e)}`;
    }
  }
  return out;
}

/**
 * Write the exam date to RemNote's Exam Scheduler on the exam folder. Best effort: returns false if
 * RemNote refused, in which case the date still lives in the plugin's storage.
 */
export async function writeSchedulerDate(plugin: RNPlugin, examFolder: PluginRem, date: string | null): Promise<boolean> {
  try {
    if (!date) {
      if (await examFolder.hasPowerup(DECK)) await examFolder.setPowerupProperty(DECK, 'ExamSchedulerDate', []);
      return true;
    }
    if (!(await examFolder.hasPowerup(DECK))) await examFolder.addPowerup(DECK);
    await examFolder.setPowerupProperty(DECK, 'ExamSchedulerDate', await schedulerDateValue(plugin, date));
    return true;
  } catch (e) {
    console.warn('[course-autopilot] could not set the Exam Scheduler date', e);
    return false;
  }
}

/** The slot value for a date. Format confirmed by the live probe (NOTES.md). */
async function schedulerDateValue(plugin: RNPlugin, date: string) {
  return [String(new Date(`${date}T00:00:00`).getTime())];
}

/** The date in RemNote's Exam Scheduler, as YYYY-MM-DD, or null. */
export async function readSchedulerDate(examFolder: PluginRem): Promise<string | null> {
  try {
    if (!(await examFolder.hasPowerup(DECK))) return null;
    const raw = (await examFolder.getPowerupProperty(DECK, 'ExamSchedulerDate'))?.trim();
    if (!raw) return null;
    const ms = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
    if (!Number.isFinite(ms)) return null;
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  } catch {
    return null;
  }
}
