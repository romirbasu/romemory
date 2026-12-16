import { renderWidget } from '@remnote/plugin-sdk';
import { App } from '../dashboard/App';
import { loadEngine } from '../lib/engine';
import css from '../dashboard/styles.css?raw';

/** The full-page study dashboard, opened in a RemNote pane (WidgetLocation.Pane). */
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
