import type { RNPlugin } from '@remnote/plugin-sdk';
import type { CourseStat } from './analysis';
import { readTopicNotes } from './notes';
import type { TopicNotes } from './prompts';
import type { CourseRef } from './tracker';

/**
 * Sends each course's stats to the local server (scripts/serve-plugin.mjs), which shows them on the
 * dashboard website at http://localhost:8080/dashboard/. Nothing goes anywhere else.
 * The request is a plain browser fetch from the plugin's sandboxed iframe; the server answers CORS.
 * SDK calls (plugins.remnote.com): storage.getSynced / setSynced.
 */

export const SYNC_SCHEMA = 'course-autopilot/sync-v2';
export const LOCAL_SERVER = 'http://localhost:8080';
export const DASHBOARD_URL = `${LOCAL_SERVER}/dashboard/`;
const STATUS_KEY = 'dashboard-sync-status';

export type SyncStatus = { at: number; ok: boolean; error?: string };
export type SyncPayload = { schema: string; courseId: string; course: string; stat: CourseStat; notes: Record<string, TopicNotes> };

export const getSyncStatus = (plugin: RNPlugin) => plugin.storage.getSynced<SyncStatus>(STATUS_KEY);

export async function syncPayload(plugin: RNPlugin, course: CourseRef, stat: CourseStat): Promise<SyncPayload> {
  // The topic notes travel too, so the dashboard's tutor and rewrite prompts can include them.
  const notes = await readTopicNotes(plugin, stat.topics.filter((t) => t.cards.length).map((t) => t.remId));
  return { schema: SYNC_SCHEMA, courseId: course.remId, course: course.name, stat, notes: Object.fromEntries(notes) };
}

async function post(body: SyncPayload) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${LOCAL_SERVER}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.errors?.join('; ') ?? `The local server answered HTTP ${res.status}`);
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('The local server did not answer in 8 seconds.');
    if (e instanceof TypeError) throw new Error(`Could not reach the local server at ${LOCAL_SERVER}. Is "npm run serve" running?`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Send several courses; records one status for the run. Never throws. */
export async function syncCourses(plugin: RNPlugin, items: { course: CourseRef; stat: CourseStat }[]): Promise<SyncStatus> {
  let status: SyncStatus;
  try {
    for (const { course, stat } of items) await post(await syncPayload(plugin, course, stat));
    status = { at: Date.now(), ok: true };
  } catch (e) {
    status = { at: Date.now(), ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  await plugin.storage.setSynced(STATUS_KEY, status);
  return status;
}
