import type { RNPlugin } from '@remnote/plugin-sdk';

/**
 * Repairs RemNote's saved window layout after a plugin pane.
 *
 * RemNote can't read its window layout back once it contains a plugin pane (opened with
 * `window.openWidgetInPane`): resizing or navigating then throws
 * "Cannot parse window string: (notes~)_(widget~…)" and can loop with "Too many routing changes".
 * Version 0.1.0 of this plugin opened its dashboard that way. The dashboard is a popup now, and on
 * start-up the plugin removes any plugin pane left in the layout.
 *
 * SDK 0.0.46 has no `closePane`, so the tree is rewritten with `window.setRemWindowTree`
 * (window.getCurrentWindowTree / setRemWindowTree are in the SDK types; the same approach is used
 * by other plugins hit by this bug).
 */

type Split<T> = { direction: 'row' | 'column'; first: Node<T>; second: Node<T>; splitPercentage?: number };
type Node<T> = Split<T> | T;
export type PaneRem = { remId: string; paneId: string };

const isSplit = <T,>(n: Node<T>): n is Split<T> => typeof n === 'object' && n !== null && 'first' in n && 'second' in n;

/** A pane that shows a plugin widget has a synthetic id like "(widget~HwGSqwg28dayTsZvH)". */
export const isWidgetPane = (remId: unknown) => typeof remId === 'string' && remId.startsWith('(widget~');

export function flattenPanes(tree: Node<PaneRem>): PaneRem[] {
  return isSplit(tree) ? [...flattenPanes(tree.first), ...flattenPanes(tree.second)] : [tree];
}

/** The layout as rem ids, keeping only panes `keep` accepts. Null if nothing is left. */
export function pruneTree(tree: Node<PaneRem>, keep: (p: PaneRem) => boolean): Node<string> | null {
  if (!isSplit(tree)) return keep(tree) ? tree.remId : null;
  const first = pruneTree(tree.first, keep);
  const second = pruneTree(tree.second, keep);
  if (first === null) return second;
  if (second === null) return first;
  return { direction: tree.direction, first, second, splitPercentage: tree.splitPercentage };
}

/**
 * The layout without plugin panes, or null when there's nothing to change: no plugin panes, or
 * removing them would leave no pane at all.
 */
export function layoutWithoutWidgetPanes(tree: Node<PaneRem>): Node<string> | null {
  if (!flattenPanes(tree).some((p) => isWidgetPane(p.remId))) return null;
  return pruneTree(tree, (p) => !isWidgetPane(p.remId));
}

/** Remove plugin panes from the current window. Returns how many were removed. Never throws. */
export async function removeWidgetPanes(plugin: RNPlugin): Promise<number> {
  try {
    const tree = (await plugin.window.getCurrentWindowTree()) as Node<PaneRem>;
    const fixed = layoutWithoutWidgetPanes(tree);
    if (fixed === null) return 0;
    await plugin.window.setRemWindowTree(fixed);
    return flattenPanes(tree).filter((p) => isWidgetPane(p.remId)).length;
  } catch (e) {
    console.warn('[course-autopilot] could not repair the window layout', e);
    return 0;
  }
}
