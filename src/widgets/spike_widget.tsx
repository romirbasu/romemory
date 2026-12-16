import { useState } from 'react';
import {
  BuiltInPowerupCodes,
  renderWidget,
  usePlugin,
  type PluginRem as Rem,
  type RNPlugin,
} from '@remnote/plugin-sdk';

/**
 * SDK spikes. Each button runs one experiment and prints what happened.
 * Results are also console.logged with the prefix [spike] so they can be copied into NOTES.md.
 */

type Log = (line: string) => void;

const SPIKE_ROOT = 'Courses';
const SPIKE_COURSE = 'Spike Course (delete me)';

// Slot codes of the built-in Deck powerup ("de") as listed in the SDK's PowerupSlotCodeMap.
// NOT documented on plugins.remnote.com — the docs only list BuiltInPowerupCodes.Deck = "de".
const DECK_SLOTS = [
  'Topics',
  'Status',
  'MaxNewCardsPerDay',
  'MaxTotalCardsPerDay',
  'ExamSchedulerDate',
  'RetrievabilityPeriodStartDate',
  'ConsolidationPeriodStartDate',
  'ConsolidationPeriodReIntroSectionLength',
  'ExamConfig',
  'SavedExamInfo',
  'ExamSchedulerDesiredStability',
  'ExamSchedulerMaxNewCardsPerDay',
  'ExamSchedulerMaxTotalCardsPerDay',
  'ExamSchedulerCollection',
] as const;

async function findOrCreateChild(
  plugin: RNPlugin,
  name: string,
  parent: Rem | null,
  log: Log
): Promise<Rem> {
  // RemNamespace.findByName(name: RichTextInterface, parentId: string | null) — /api/classes/RemNamespace
  const existing = await plugin.rem.findByName([name], parent ? parent._id : null);
  if (existing) {
    log(`found "${name}" (${existing._id})`);
    return existing;
  }
  // RemNamespace.createRem() — /advanced/rem_api
  const rem = await plugin.rem.createRem();
  if (!rem) throw new Error(`createRem returned undefined for "${name}" (permission scope?)`);
  // Rem.setText(RichTextInterface) — /advanced/rem_api
  await rem.setText([name]);
  // Rem.setParent(parent | null, position?) — /api/classes/Rem
  await rem.setParent(parent ? parent._id : null);
  log(`created "${name}" (${rem._id})`);
  return rem;
}

async function makeFolder(rem: Rem, log: Log) {
  // Rem.setIsFolder exists in SDK 0.0.46 types but is NOT on plugins.remnote.com (docs stop at 0.0.39).
  const anyRem = rem as any;
  if (typeof anyRem.setIsFolder !== 'function') {
    log('setIsFolder: not available at runtime → falling back to setIsDocument(true)');
    await rem.setIsDocument(true);
    return;
  }
  try {
    await anyRem.setIsFolder(true);
    log(`setIsFolder(true) ok → isFolder() = ${await anyRem.isFolder()}`);
  } catch (e) {
    log(`setIsFolder threw: ${String(e)} → falling back to setIsDocument(true)`);
    await rem.setIsDocument(true);
  }
}

async function spikeCreate(plugin: RNPlugin, log: Log) {
  const t0 = performance.now();
  const courses = await findOrCreateChild(plugin, SPIKE_ROOT, null, log);
  await makeFolder(courses, log);

  const course = await findOrCreateChild(plugin, SPIKE_COURSE, courses, log);
  await makeFolder(course, log);

  const exam = await findOrCreateChild(plugin, 'Midterm 1', course, log);
  await makeFolder(exam, log);

  const topic = await findOrCreateChild(plugin, '12.5 Lines and Planes in Space', exam, log);
  // Rem.setIsDocument(boolean) — /api/classes/Rem
  await topic.setIsDocument(true);
  log(`topic isDocument() = ${await topic.isDocument()}`);

  const summary = await findOrCreateChild(plugin, 'Summary', topic, log);
  // Rem.setFontSize('H1'|'H2'|'H3') — /api/classes/Rem
  await summary.setFontSize('H2');
  await findOrCreateChild(
    plugin,
    'A line in R^3 is r(t) = r0 + t·v; a plane is n·(r − r0) = 0.',
    summary,
    log
  );

  const notes = await findOrCreateChild(plugin, 'My Notes', topic, log);
  await notes.setFontSize('H2');

  const cards = await findOrCreateChild(plugin, 'Flashcards', topic, log);
  await cards.setFontSize('H2');
  const card = await findOrCreateChild(plugin, 'Vector equation of a line', cards, log);
  // Rem.setBackText(RichTextInterface) — /advanced/rem_api ("Flashcards" section)
  await card.setBackText(['r(t) = r0 + t·v']);

  // Markdown route — RemNamespace.createSingleRemWithMarkdown(markdown, parentId?) — /api/classes/RemNamespace
  const mdCard = await plugin.rem.createSingleRemWithMarkdown(
    'Normal vector of a plane >> perpendicular to every vector in the plane',
    cards._id
  );
  log(
    `markdown ">>" card: text=${JSON.stringify(mdCard?.text)} backText=${JSON.stringify(
      mdCard?.backText
    )}`
  );

  // Rem.getCards() — /advanced/rem_api
  const c1 = await card.getCards();
  const c2 = mdCard ? await mdCard.getCards() : [];
  log(`getCards(): setBackText card → ${c1.length} card(s); markdown card → ${c2.length} card(s)`);
  log(`practice direction (setBackText card) = ${await card.getPracticeDirection()}`);

  log(`create spike done in ${Math.round(performance.now() - t0)} ms`);
  // WindowNamespace.openRem(rem) — /api/classes/WindowNamespace
  await plugin.window.openRem(topic);
}

async function spikeExamRead(plugin: RNPlugin, log: Log) {
  // WindowNamespace.getFocusedPaneId / getOpenPaneRemId — /api/classes/WindowNamespace
  const paneId = await plugin.window.getFocusedPaneId();
  const remId = await plugin.window.getOpenPaneRemId(paneId);
  // RemNamespace.findOne — /advanced/rem_api
  const rem = await plugin.rem.findOne(remId);
  if (!rem) {
    log('no Rem open in the focused pane');
    return;
  }
  log(`open Rem: ${JSON.stringify(rem.text)} (${rem._id})`);
  // Rem.hasPowerup(code) — /api/classes/Rem
  log(`hasPowerup(Deck "de") = ${await rem.hasPowerup(BuiltInPowerupCodes.Deck)}`);
  for (const slot of DECK_SLOTS) {
    try {
      // Rem.getPowerupProperty(code, slot) — listed on /api/classes/Rem as a property; slots undocumented
      const v = await rem.getPowerupProperty(BuiltInPowerupCodes.Deck, slot as any);
      log(`  de.${slot} = ${JSON.stringify(v)}`);
    } catch (e) {
      log(`  de.${slot} threw: ${String(e)}`);
    }
  }
  const tags = await rem.getTagRems();
  log(`tags: ${JSON.stringify(tags.map((t) => t.text))}`);
}

async function spikeExamWrite(plugin: RNPlugin, log: Log, isoDate: string) {
  const courses = await plugin.rem.findByName([SPIKE_ROOT], null);
  const course = courses && (await plugin.rem.findByName([SPIKE_COURSE], courses._id));
  const exam = course && (await plugin.rem.findByName(['Midterm 1'], course._id));
  if (!exam) {
    log('run "Create folder + doc + card" first');
    return;
  }
  try {
    // Rem.addPowerup(code) — /api/classes/Rem
    await exam.addPowerup(BuiltInPowerupCodes.Deck);
    log('addPowerup(Deck) ok');
  } catch (e) {
    log(`addPowerup(Deck) threw: ${String(e)}`);
  }
  try {
    // Rem.setPowerupProperty(code, slot, RichText) — /api/classes/Rem; slot code undocumented
    await exam.setPowerupProperty(BuiltInPowerupCodes.Deck, 'ExamSchedulerDate' as any, [isoDate]);
    log(`setPowerupProperty(de, ExamSchedulerDate, "${isoDate}") ok`);
  } catch (e) {
    log(`setPowerupProperty threw: ${String(e)}`);
  }
  const back = await exam.getPowerupProperty(BuiltInPowerupCodes.Deck, 'ExamSchedulerDate' as any);
  log(`read back de.ExamSchedulerDate = ${JSON.stringify(back)}`);
  await plugin.window.openRem(exam);
}

async function spikeNetwork(log: Log) {
  // No key is sent: we only want to see whether the sandboxed iframe can reach the API (expect 401).
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: 'x', max_tokens: 1, messages: [] }),
    });
    const body = await res.text();
    log(`fetch api.anthropic.com → HTTP ${res.status}: ${body.slice(0, 160)}`);
  } catch (e) {
    log(`fetch api.anthropic.com threw (CORS/CSP/sandbox?): ${String(e)}`);
  }
}

async function spikeCleanup(plugin: RNPlugin, log: Log) {
  const courses = await plugin.rem.findByName([SPIKE_ROOT], null);
  const course = courses && (await plugin.rem.findByName([SPIKE_COURSE], courses._id));
  if (!course) {
    log('nothing to clean up');
    return;
  }
  // Rem.remove() — /advanced/rem_api (moves to trash)
  await course.remove();
  log(`removed "${SPIKE_COURSE}" (left the "${SPIKE_ROOT}" folder in place)`);
}

export const SpikeWidget = () => {
  const plugin = usePlugin();
  const [lines, setLines] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [examDate, setExamDate] = useState('2027-03-04');

  const run = (name: string, fn: (log: Log) => Promise<void>) => async () => {
    setBusy(true);
    const log: Log = (line) => {
      console.log(`[spike] ${name}: ${line}`);
      setLines((prev) => [...prev, `${name}: ${line}`]);
    };
    try {
      await fn(log);
    } catch (e) {
      log(`ERROR ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const btn = 'px-2 py-1 m-1 rounded border text-sm disabled:opacity-50';
  return (
    <div className="p-2 m-2">
      <h1 className="text-xl font-bold">Course Autopilot — SDK spikes</h1>
      <p className="text-sm mb-2">Hello world! The dev plugin is loaded.</p>
      <div className="flex flex-wrap">
        <button className={btn} disabled={busy} onClick={run('create', (l) => spikeCreate(plugin, l))}>
          1. Create folder + doc + card
        </button>
        <button className={btn} disabled={busy} onClick={run('exam-read', (l) => spikeExamRead(plugin, l))}>
          2. Read exam fields of open Rem
        </button>
        <span className="flex items-center m-1">
          <input
            className="border rounded px-1 text-sm w-28"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
          />
          <button
            className={btn}
            disabled={busy}
            onClick={run('exam-write', (l) => spikeExamWrite(plugin, l, examDate))}
          >
            3. Try setting exam date
          </button>
        </span>
        <button className={btn} disabled={busy} onClick={run('network', (l) => spikeNetwork(l))}>
          4. Network to api.anthropic.com
        </button>
        <button className={btn} disabled={busy} onClick={run('cleanup', (l) => spikeCleanup(plugin, l))}>
          Clean up spike Rem
        </button>
        <button className={btn} onClick={() => setLines([])}>
          Clear log
        </button>
      </div>
      <pre id="spike-log" className="text-xs whitespace-pre-wrap mt-2 p-2 rounded border">
        {lines.join('\n') || 'No results yet.'}
      </pre>
    </div>
  );
};

renderWidget(SpikeWidget);
