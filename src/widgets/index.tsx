import { AppEvents, declareIndexPlugin, type ReactRNPlugin, WidgetLocation } from '@remnote/plugin-sdk';
import { refreshAllProgress } from '../lib/tracker';
import '../style.css';
import '../index.css';

// Every SDK call here is checked against https://plugins.remnote.com (see NOTES.md).
async function onActivate(plugin: ReactRNPlugin) {
  // AppNamespace.registerWidget — docs: /advanced/widgets, /api/classes/AppNamespace
  await plugin.app.registerWidget('course_autopilot', WidgetLocation.RightSidebar, {
    dimensions: { height: 'auto', width: '100%' },
  });
  await plugin.app.registerWidget('spike_widget', WidgetLocation.RightSidebar, {
    dimensions: { height: 'auto', width: '100%' },
  });

  // AppNamespace.registerCommand + WindowNamespace.openWidgetInRightSidebar — /api/classes/*
  await plugin.app.registerCommand({
    id: 'open-course-autopilot',
    name: 'Course Autopilot: Open',
    action: async () => {
      await plugin.window.openWidgetInRightSidebar('course_autopilot');
    },
  });
  await plugin.app.registerCommand({
    id: 'open-spikes',
    name: 'Course Autopilot: Open spikes',
    action: async () => {
      await plugin.window.openWidgetInRightSidebar('spike_widget');
    },
  });

  // Knowledge Tracker: keep each course's Study Progress doc current after flashcard reviews.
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

  await plugin.app.toast('Course Autopilot (dev) loaded');
  // Dev convenience: open the main widget straight away.
  await plugin.window.openWidgetInRightSidebar('course_autopilot');
}

async function onDeactivate(_: ReactRNPlugin) {}

declareIndexPlugin(onActivate, onDeactivate);
