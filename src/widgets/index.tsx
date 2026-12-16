import { AppEvents, declareIndexPlugin, type ReactRNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { loadEngine } from '../lib/engine';
import { removeWidgetPanes } from '../lib/panes';
import { refreshAllProgress } from '../lib/tracker';
import '../style.css';
import '../index.css';

// Every SDK call here is checked against https://plugins.remnote.com (see NOTES.md).
async function onActivate(plugin: ReactRNPlugin) {
  // The C++ engine (WebAssembly); the TypeScript one is used until, or unless, it loads.
  loadEngine();

  // The sidebar: add a course, a course summary, the Claude hand-off.
  await plugin.app.registerWidget('course_autopilot', WidgetLocation.RightSidebar, {
    dimensions: { height: 'auto', width: '100%' },
    widgetTabTitle: 'Course Autopilot',
  });
  // The full study dashboard, opened as a popup. Not a pane: RemNote can't read its window layout
  // back once it contains a plugin pane (see lib/panes.ts).
  await plugin.app.registerWidget('dashboard', WidgetLocation.Popup, {
    dimensions: { height: 'auto', width: 1100 },
  });
  // Repair layouts broken by 0.1.0, which opened the dashboard as a pane.
  const removed = await removeWidgetPanes(plugin);
  if (removed) await plugin.app.toast(`Course Autopilot: closed ${removed} broken dashboard pane${removed === 1 ? '' : 's'}.`);

  await plugin.app.registerCommand({
    id: 'open-course-autopilot',
    name: 'Course Autopilot: Open',
    description: 'Open the Course Autopilot sidebar: add a course, exam dates, Claude.',
    keywords: 'course autopilot sidebar claude exam',
    keyboardShortcut: 'opt+shift+c', // Alt+Shift+C on Windows, Option+Shift+C on Mac
    action: async () => {
      await plugin.window.openWidgetInRightSidebar('course_autopilot');
    },
  });
  await plugin.app.registerCommand({
    id: 'open-course-dashboard',
    name: 'Course Autopilot: Open dashboard',
    description: 'Readiness, today’s plan, weak topics and practice exams.',
    keywords: 'course autopilot dashboard readiness study plan',
    keyboardShortcut: 'opt+shift+d', // Alt+Shift+D on Windows, Option+Shift+D on Mac
    action: async () => {
      await plugin.widget.openPopup('dashboard', undefined, true);
    },
  });

  // TEMP (exam-date probe, remove after): log the Deck powerup slots of the Rem open in the focused pane.
  await plugin.app.registerCommand({
    id: 'dev-probe-exam',
    name: 'Course Autopilot (dev): Probe exam fields',
    action: async () => {
      const { readDeckSlots } = await import('../lib/examDates');
      const paneId = await plugin.window.getFocusedPaneId();
      const remId = await plugin.window.getOpenPaneRemId(paneId);
      const rem = remId ? await plugin.rem.findOne(remId) : undefined;
      if (!rem) return plugin.app.toast('No Rem open');
      const slots = await readDeckSlots(rem);
      await plugin.storage.setSession('probe', slots);
      await plugin.app.toast(JSON.stringify(slots).slice(0, 400));
      console.log('[course-autopilot probe]', slots);
    },
  });

  // Keep each course's Study Progress doc current after flashcard reviews.
  // EventNamespace.addListener + AppEvents.QueueCompleteCard / QueueExit (docs: /advanced/events).
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refreshSoon = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      refreshAllProgress(plugin).catch((e) => console.error('[course-autopilot] progress refresh failed', e));
    }, ms);
  };
  plugin.event.addListener(AppEvents.QueueCompleteCard, undefined, () => refreshSoon(60_000));
  plugin.event.addListener(AppEvents.QueueExit, undefined, () => refreshSoon(2_000));
}

async function onDeactivate(_: ReactRNPlugin) {}

declareIndexPlugin(onActivate, onDeactivate);
