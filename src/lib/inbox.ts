import type { PluginRem, RNPlugin } from '@remnote/plugin-sdk';
import { parseAnyPack, type AnyParseResult } from './coursePack';

export const INBOX_DOC_NAME = 'Course Autopilot Inbox';
const BUILT_KEY = 'built-pack-rem-ids';

export type InboxItem = {
  /** Id of the first Rem of the pack; used as the pack's identity. */
  remId: string;
  /** All Rem the pack spans. RemNote splits long text across several Rem. */
  remIds: string[];
  /** Character length of each chunk, for finding RemNote's per-Rem limit. */
  chunkLengths: number[];
  result: AnyParseResult;
  built: boolean;
};

export type InboxScan = { found: false } | { found: true; docId: string; items: InboxItem[] };

const startsPack = (t: string) => /^\s*(```(json)?\s*)?\{\s*"schema"/i.test(t);

/**
 * Find the top-level "Course Autopilot Inbox" doc that the Claude skill writes to (via RemNote's
 * Claude connector) and parse its children as Course Packs or Practice Packs.
 *
 * RemNote splits long text across consecutive Rem (seen mid-word on a ~20 KB pack), so a pack is
 * the run of consecutive children starting at one that begins with {"schema"…, joined with no
 * separator.
 * SDK calls (all on plugins.remnote.com): rem.findByName, rem.getChildrenRem, richText.toString,
 * storage.getSynced/setSynced.
 */
export async function scanInbox(plugin: RNPlugin): Promise<InboxScan> {
  const inbox = await plugin.rem.findByName([INBOX_DOC_NAME], null);
  if (!inbox) return { found: false };
  const built = new Set((await plugin.storage.getSynced<string[]>(BUILT_KEY)) ?? []);
  const children: PluginRem[] = await inbox.getChildrenRem();

  const chunks: { id: string; text: string }[] = [];
  for (const child of children) {
    const text = child.text ? await plugin.richText.toString(child.text) : '';
    if (text.trim()) chunks.push({ id: child._id, text });
  }

  const groups: { id: string; text: string }[][] = [];
  for (const c of chunks) {
    if (startsPack(c.text) || groups.length === 0) groups.push([c]);
    else groups[groups.length - 1].push(c);
  }

  const items = groups.map((g) => ({
    remId: g[0].id,
    remIds: g.map((c) => c.id),
    chunkLengths: g.map((c) => c.text.length),
    result: parseAnyPack(g.map((c) => c.text).join('')),
    built: built.has(g[0].id),
  }));
  return { found: true, docId: inbox._id, items };
}

export async function markBuilt(plugin: RNPlugin, remId: string) {
  const built = (await plugin.storage.getSynced<string[]>(BUILT_KEY)) ?? [];
  if (!built.includes(remId)) await plugin.storage.setSynced(BUILT_KEY, [...built, remId]);
}
