import type { RNPlugin } from '@remnote/plugin-sdk';
import type { CourseStat } from './analysis';
import type { CourseRef } from './tracker';

/**
 * Sends each course's review snapshot to the Course Autopilot dashboard (dashboard/ in this repo),
 * a small server the student runs on their own computer. Nothing goes anywhere else.
 *
 * SDK calls (plugins.remnote.com): storage.getSynced / storage.setSynced. The request itself is a
 * plain browser fetch, which the sandboxed iframe allows (see the network spike in NOTES.md).
 */

export const SYNC_SCHEMA = 'course-autopilot/sync-v1';
export const DEFAULT_DASHBOARD_URL = 'http://127.0.0.1:4000';
const URL_KEY = 'dashboard-url';
const STATUS_KEY = 'dashboard-sync-status';
const PLUGIN_VERSION = '0.0.1';

export type SyncStatus = { at: number; ok: boolean; error?: string; courses?: string[] };

export async function getDashboardUrl(plugin: RNPlugin) {
  return ((await plugin.storage.getSynced<string>(URL_KEY)) || DEFAULT_DASHBOARD_URL).replace(/\/+$/, '');
}

export async function setDashboardUrl(plugin: RNPlugin, url: string) {
  await plugin.storage.setSynced(URL_KEY, url.trim().replace(/\/+$/, '') || DEFAULT_DASHBOARD_URL);
}

/** The page a person opens; the server answers on both 127.0.0.1 and localhost. */
export const dashboardPageUrl = (apiUrl: string, courseId?: string) =>
  `${apiUrl.replace('://127.0.0.1', '://localhost')}/${courseId ? `#/course/${encodeURIComponent(courseId)}` : ''}`;

export const getSyncStatus = (plugin: RNPlugin) => plugin.storage.getSynced<SyncStatus>(STATUS_KEY);
const setSyncStatus = (plugin: RNPlugin, s: SyncStatus) => plugin.storage.setSynced(STATUS_KEY, s);

export const syncPayload = (course: CourseRef, stat: CourseStat, source: 'plugin' | 'paste' = 'plugin') => ({
  schema: SYNC_SCHEMA,
  courseId: course.remId,
  course: course.name,
  pluginVersion: PLUGIN_VERSION,
  source,
  stat,
});

async function post(url: string, body: unknown) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${url}/api/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.errors?.join('; ') ?? `The dashboard answered HTTP ${res.status}`);
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('The dashboard did not answer in 8 seconds.');
    if (e instanceof TypeError) throw new Error(`Could not reach the dashboard at ${url}. Is it running?`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Send several courses; records one status for the whole run. Throws if any course failed. */
export async function syncCourses(plugin: RNPlugin, items: { course: CourseRef; stat: CourseStat }[]) {
  const url = await getDashboardUrl(plugin);
  try {
    for (const { course, stat } of items) await post(url, syncPayload(course, stat));
    await setSyncStatus(plugin, { at: Date.now(), ok: true, courses: items.map((i) => i.course.name) });
  } catch (e) {
    await setSyncStatus(plugin, { at: Date.now(), ok: false, error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}
