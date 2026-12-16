import { renderWidget } from '@remnote/plugin-sdk';
import { App } from '../dashboard/App';
import { loadEngine } from '../lib/engine';
import css from '../dashboard/styles.css?raw';

/** The study dashboard, opened as a popup (WidgetLocation.Popup). Not a pane: see lib/panes.ts. */
function Dashboard() {
  return (
    <>
      <style>{css}</style>
      <App />
    </>
  );
}

loadEngine();
renderWidget(Dashboard);
