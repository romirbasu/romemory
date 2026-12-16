import type { PluginRem, RNPlugin } from '@remnote/plugin-sdk';
import type { TopicNotes } from './prompts';

/**
 * Reads a topic doc's "Summary" and "From Claude" sections as markdown, for the Claude hand-off prompts.
 * SDK calls (plugins.remnote.com): rem.findByName, getChildrenRem, richText.toMarkdown.
 */

async function sectionText(plugin: RNPlugin, topicRemId: string, name: string): Promise<string> {
  const section = await plugin.rem.findByName([name], topicRemId);
  if (!section) return '';
  const lines: string[] = [];
  const walk = async (rem: PluginRem, depth: number) => {
    for (const child of await rem.getChildrenRem()) {
      const md = child.text ? (await plugin.richText.toMarkdown(child.text)).trim() : '';
      if (md) lines.push(`${'  '.repeat(depth)}- ${md}`);
      if (depth < 2) await walk(child, depth + 1);
    }
  };
  await walk(section, 0);
  return lines.join('\n');
}

export async function readTopicNotes(plugin: RNPlugin, topicRemIds: string[]): Promise<Map<string, TopicNotes>> {
  const out = new Map<string, TopicNotes>();
  await Promise.all(
    [...new Set(topicRemIds)].map(async (id) => {
      const [summary, fromClaude] = await Promise.all([sectionText(plugin, id, 'Summary'), sectionText(plugin, id, 'From Claude')]);
      out.set(id, { summary, fromClaude });
    }),
  );
  return out;
}
